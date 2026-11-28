import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { validateProfileForm } from '../../core/profileForm';
import { calculateTargets } from '../../core/targets';
import type { ActivityLevel, Goal, Profile as P, Sex } from '../../core/types';
import * as api from '../../lib/api';
import { useGate } from '../../lib/gate';

const SEXES: Sex[] = ['male', 'female'];
const ACTIVITIES: ActivityLevel[] = ['sedentary', 'light', 'moderate', 'active', 'very_active'];
const GOALS: Goal[] = ['lose', 'maintain', 'gain'];

function Choice<T extends string>({ label, options, value, onChange }: {
  label: string; options: T[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        {options.map((o) => (
          <Pressable
            key={o}
            accessibilityRole="button"
            accessibilityState={{ selected: o === value }}
            onPress={() => onChange(o)}
            style={[styles.chip, o === value && styles.chipOn]}
          >
            <Text style={o === value ? styles.chipTextOn : undefined}>{o.replace('_', ' ')}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Field({ label, value, onChange, error }: {
  label: string; value: string; onChange: (v: string) => void; error?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        style={[styles.input, error && styles.inputError]}
        autoCapitalize="none"
      />
      {error && <Text style={styles.error}>{error}</Text>}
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

  if (loadError) return <Text style={styles.error}>Could not load profile: {loadError}</Text>;
  if (!loaded) return <Text style={styles.label}>Loading...</Text>;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {onboarding && <Text style={styles.title}>Set up your profile</Text>}
      <Field label="Height (cm)" value={height} onChange={setHeight} error={errors.height} />
      <Field label="Birth date (YYYY-MM-DD)" value={birthDate} onChange={setBirthDate} error={errors.birthDate} />
      <Choice label="Sex" options={SEXES} value={sex} onChange={setSex} />
      <Choice label="Activity level" options={ACTIVITIES} value={activityLevel} onChange={setActivityLevel} />
      <Choice label="Goal" options={GOALS} value={goal} onChange={setGoal} />
      <Field label="Rate (kg/week)" value={rate} onChange={setRate} error={errors.rate} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Save profile"
        accessibilityState={{ disabled: !profileValid }}
        disabled={!profileValid}
        onPress={saveProfile}
        style={[styles.button, !profileValid && styles.buttonOff]}
      >
        <Text style={styles.buttonText}>Save profile</Text>
      </Pressable>

      <Field label="Weight (kg)" value={weightInput} onChange={setWeightInput} error={errors.weight} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Log weight"
        accessibilityState={{ disabled: !!errors.weight }}
        disabled={!!errors.weight}
        onPress={logWeight}
        style={[styles.button, !!errors.weight && styles.buttonOff]}
      >
        <Text style={styles.buttonText}>Log weight</Text>
      </Pressable>

      {status && <Text>{status}</Text>}

      <Pressable accessibilityRole="link" onPress={() => router.push('/about')}>
        <Text style={styles.linkText}>About and data sources</Text>
      </Pressable>

      {targets && (
        <View style={styles.targets}>
          <Text style={styles.title}>{targets.kcal} kcal</Text>
          <Text>{targets.proteinG} g protein</Text>
          <Text>{targets.carbsG} g carbs</Text>
          <Text>{targets.fatG} g fat</Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  title: { fontSize: 22, fontWeight: '600' },
  field: { gap: 4 },
  label: { fontWeight: '500' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: '#999', borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12 },
  chipOn: { backgroundColor: '#208AEF', borderColor: '#208AEF' },
  chipTextOn: { color: 'white' },
  input: { borderWidth: 1, borderColor: '#999', borderRadius: 8, padding: 8 },
  inputError: { borderColor: '#B00020' },
  error: { color: '#B00020' },
  button: { backgroundColor: '#208AEF', padding: 12, borderRadius: 8, alignItems: 'center' },
  buttonOff: { opacity: 0.4 },
  buttonText: { color: 'white', fontWeight: '600' },
  linkText: { color: '#208AEF', textDecorationLine: 'underline' },
  targets: { gap: 4, paddingTop: 8 },
});
