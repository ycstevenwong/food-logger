import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { validateProfileForm } from '../../core/profileForm';
import { calculateTargets } from '../../core/targets';
import type { ActivityLevel, Goal, Profile as P, Sex } from '../../core/types';
import * as api from '../../lib/api';
import { useGate } from '../../lib/gate';
import { Button, Centered, Chip, ErrorText, Field } from '../../ui/kit';
import { color, font, radius, size, space, text as type } from '../../ui/theme';

const SEXES: Sex[] = ['male', 'female'];
const ACTIVITIES: ActivityLevel[] = ['sedentary', 'light', 'moderate', 'active', 'very_active'];
const GOALS: Goal[] = ['lose', 'maintain', 'gain'];

const optionLabel = (o: string) => o.charAt(0).toUpperCase() + o.slice(1).replace('_', ' ');

function Choice<T extends string>({ label, options, value, onChange }: {
  label: string; options: T[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={type.bodyStrong}>{label}</Text>
      <View style={styles.row}>
        {options.map((o) => (
          <Chip key={o} label={optionLabel(o)} selected={o === value} onPress={() => onChange(o)} />
        ))}
      </View>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={type.heading}>{title}</Text>
      {children}
    </View>
  );
}

export default function Profile() {
  const router = useRouter();
  const { markOnboarded } = useGate();
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [height, setHeight] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [rate, setRate] = useState('0.5');
  const [weightInput, setWeightInput] = useState('');
  const [sex, setSex] = useState<Sex>('male');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('light');
  const [goal, setGoal] = useState<Goal>('maintain');
  const [loggedWeight, setLoggedWeight] = useState<number | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getProfile(), api.latestWeight()])
      .then(([p, w]) => {
        if (cancelled) return;
        if (p) {
          setHeight(String(p.heightCm));
          setBirthDate(p.birthDate);
          setRate(String(p.rateKgPerWeek));
          setSex(p.sex);
          setActivityLevel(p.activityLevel);
          setGoal(p.goal);
          setProfileSaved(true);
        }
        if (w !== null) {
          setWeightInput(String(w));
          setLoggedWeight(w);
        }
        setLoaded(true);
      })
      .catch((e) => !cancelled && setLoadError(e instanceof Error ? e.message : 'Failed to load'));
    return () => {
      cancelled = true;
    };
  }, []);

  const onboarding = loaded && !(profileSaved && loggedWeight !== null);
  const today = new Date();
  const errors = validateProfileForm({ height, birthDate, weight: weightInput, rate }, today);
  const profileValid = !errors.height && !errors.birthDate && !errors.rate;
  const profile: P = {
    heightCm: Number(height), birthDate, sex, activityLevel, goal, rateKgPerWeek: Number(rate),
  };
  const targets = useMemo(
    () => (profileValid && loggedWeight !== null ? calculateTargets(profile, loggedWeight, new Date()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profileValid, height, birthDate, rate, sex, activityLevel, goal, loggedWeight],
  );

  function finishIfOnboarded(p: boolean, w: number | null) {
    if (p && w !== null) {
      markOnboarded();
      router.replace('/(tabs)/today');
    }
  }

  async function saveProfile() {
    setStatus(null);
    try {
      await api.saveProfile(profile);
      setProfileSaved(true);
      setStatus('Profile saved');
      if (onboarding) finishIfOnboarded(true, loggedWeight);
    } catch (e) {
      setStatus(`Could not save: ${e instanceof Error ? e.message : 'error'}`);
    }
  }

  async function logWeight() {
    setStatus(null);
    const kg = Number(weightInput);
    try {
      await api.logWeight(kg);
      setLoggedWeight(kg);
      setStatus('Weight logged');
      if (onboarding) finishIfOnboarded(profileSaved, kg);
    } catch (e) {
      setStatus(`Could not log weight: ${e instanceof Error ? e.message : 'error'}`);
    }
  }

  if (loadError) return <Centered><ErrorText>Could not load profile: {loadError}</ErrorText></Centered>;
  if (!loaded) return <Centered><ActivityIndicator accessibilityLabel="Loading" color={color.pandan} /></Centered>;

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={type.title}>{onboarding ? 'Set up your profile' : 'Profile'}</Text>
        {onboarding && (
          <Text style={type.meta}>Save your details and log your weight once to get daily targets.</Text>
        )}

        {targets && (
          <View style={styles.targets}>
            <Text style={[type.meta, { color: color.pandanSoft }]}>Daily target</Text>
            <Text style={styles.targetKcal}>{`${targets.kcal} kcal`}</Text>
            <View style={styles.row}>
              <Text style={styles.targetMacro}>{`${targets.proteinG} g protein`}</Text>
              <Text style={styles.targetMacro}>{`${targets.carbsG} g carbs`}</Text>
              <Text style={styles.targetMacro}>{`${targets.fatG} g fat`}</Text>
            </View>
          </View>
        )}

        <Section title="Weight">
          <Field label="Weight (kg)" value={weightInput} onChangeText={setWeightInput} error={errors.weight}
            keyboardType="decimal-pad" autoCapitalize="none" />
          <Button label="Log weight" variant="secondary" accessibilityLabel="Log weight" disabled={!!errors.weight} onPress={logWeight} />
        </Section>

        <Section title="About you">
          <View style={styles.pair}>
            <View style={{ flex: 1 }}>
              <Field label="Height (cm)" value={height} onChangeText={setHeight} error={errors.height}
                keyboardType="number-pad" autoCapitalize="none" />
            </View>
            <View style={{ flex: 1.4 }}>
              <Field label="Birth date (YYYY-MM-DD)" value={birthDate} onChangeText={setBirthDate} error={errors.birthDate}
                autoCapitalize="none" />
            </View>
          </View>
          <Choice label="Sex" options={SEXES} value={sex} onChange={setSex} />
          <Choice label="Activity level" options={ACTIVITIES} value={activityLevel} onChange={setActivityLevel} />
          <Choice label="Goal" options={GOALS} value={goal} onChange={setGoal} />
          <Field label="Rate (kg/week)" value={rate} onChangeText={setRate} error={errors.rate}
            keyboardType="decimal-pad" autoCapitalize="none" />
          <Button label="Save profile" accessibilityLabel="Save profile" disabled={!profileValid} onPress={saveProfile} />
        </Section>

        {status && <Text style={[type.body, status.startsWith('Could') && { color: color.chilli }]}>{status}</Text>}

        <Button label="About and data sources" variant="quiet" onPress={() => router.push('/about')}
          style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.porcelain },
  container: { padding: space.lg, gap: space.xl, paddingBottom: space.xxl },
  section: { gap: space.lg },
  field: { gap: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pair: { flexDirection: 'row', gap: space.md },
  targets: {
    gap: space.xs, padding: space.lg, borderRadius: radius.md, backgroundColor: color.pandan,
  },
  targetKcal: { fontFamily: font.heavy, fontSize: size.xl, color: color.onPandan },
  targetMacro: { fontFamily: font.medium, fontSize: size.sm, color: color.onPandan, marginRight: space.md },
});
