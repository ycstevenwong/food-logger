import { useCallback, useEffect, useRef, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, AppState, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { getProfile, latestWeight, listMealsForDay } from '../../lib/api';
import type { Meal } from '../../lib/api';
import { sumTotals } from '../../core/portions';
import { calculateTargets } from '../../core/targets';
import type { MealItem, MealType, Targets, Totals } from '../../core/types';
import { Bar, Button, ErrorText, Tag } from '../../ui/kit';
import { color, font, radius, size, space, text } from '../../ui/theme';

interface Row {
  meal: Meal;
  items: MealItem[];
  thumbUrl: string | null;
}

interface DayData {
  rows: Row[];
  targets: Targets | null;
}

const MEAL_ICON: Record<MealType, string> = { breakfast: '🍳', lunch: '🍱', dinner: '🍽️', snack: '🍪' };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a: Date, b: Date) => startOfDay(a).getTime() === startOfDay(b).getTime();
const pad = (n: number) => String(n).padStart(2, '0');
const timeLabel = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function dayHeader(day: Date, today: Date): string {
  if (sameDay(day, today)) return 'Today';
  return `${DAYS[day.getDay()]}, ${day.getDate()} ${MONTHS[day.getMonth()]}`;
}

async function loadDay(day: Date): Promise<DayData> {
  const [rows, profile, weight] = await Promise.all([listMealsForDay(day), getProfile(), latestWeight()]);
  const targets = profile && weight !== null ? calculateTargets(profile, weight, new Date()) : null;
  return { rows, targets };
}

const fmt = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function Hero({ totals, targets }: { totals: Totals; targets: Targets | null }) {
  if (!targets) {
    return (
      <View style={styles.hero}>
        <Text style={styles.heroNumber}>{fmt(totals.kcal)}</Text>
        <Text style={text.meta}>kcal eaten. Add your weight in Profile to see targets.</Text>
      </View>
    );
  }
  const left = targets.kcal - totals.kcal;
  const over = left < 0;
  return (
    <View style={styles.hero}>
      <Text style={[styles.heroNumber, over && { color: color.chilli }]}>{fmt(Math.abs(left))}</Text>
      <Text style={[text.body, { color: over ? color.chilli : color.muted }]}>
        {`kcal ${over ? 'over' : 'left of'} ${fmt(targets.kcal)}`}
      </Text>
      <Bar value={totals.kcal} max={targets.kcal} />
    </View>
  );
}

function Macro({ label, consumed, target }: { label: string; consumed: number; target?: number }) {
  return (
    <View style={styles.macro}>
      <Text style={text.meta}>{label}</Text>
      <Text style={text.bodyStrong}>
        {target === undefined ? `${Math.round(consumed)} g` : `${Math.round(consumed)} / ${Math.round(target)} g`}
      </Text>
      {target !== undefined && <Bar value={consumed} max={target} thin />}
    </View>
  );
}

export default function Today() {
  const router = useRouter();
  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [data, setData] = useState<DayData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // True while the user is on the current day; then the screen follows the clock past midnight.
  const following = useRef(true);
  const rollOver = useCallback(() => {
    const now = new Date();
    if (following.current && !sameDay(day, now)) setDay(startOfDay(now));
  }, [day]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') rollOver(); });
    return () => sub.remove();
  }, [rollOver]);

  useFocusEffect(
    useCallback(() => {
      if (following.current && !sameDay(day, new Date())) {
        setDay(startOfDay(new Date()));
        return;
      }
      let cancelled = false;
      setError(null);
      loadDay(day).then(
        (d) => { if (!cancelled) setData(d); },
        (e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load meals'); },
      );
      return () => { cancelled = true; };
    }, [day, attempt]),
  );

  const today = new Date();
  const isToday = sameDay(day, today);
  const move = (n: number) => {
    const next = addDays(day, n);
    following.current = sameDay(next, today);
    setData(null);
    setDay(next);
  };

  const confirmedItems = (data?.rows ?? []).filter((r) => r.meal.status === 'confirmed').flatMap((r) => r.items);
  const totals = sumTotals(confirmedItems);

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <View style={styles.dayBar}>
        <Text accessibilityRole="header" style={text.title}>{dayHeader(day, today)}</Text>
        <View style={styles.arrows}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous day"
            hitSlop={8}
            onPress={() => move(-1)}
            style={styles.arrow}
          >
            <MaterialCommunityIcons name="chevron-left" size={28} color={color.ink} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next day"
            accessibilityState={{ disabled: isToday }}
            disabled={isToday}
            hitSlop={8}
            onPress={() => move(1)}
            style={[styles.arrow, isToday && { opacity: 0.25 }]}
          >
            <MaterialCommunityIcons name="chevron-right" size={28} color={color.ink} />
          </Pressable>
        </View>
      </View>

      {error ? (
        <View style={styles.message}>
          <ErrorText>{error}</ErrorText>
          <Button label="Retry" variant="secondary" onPress={() => { setData(null); setAttempt((a) => a + 1); }} />
        </View>
      ) : !data ? (
        <ActivityIndicator style={{ margin: space.xl }} color={color.pandan} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Hero totals={totals} targets={data.targets} />
          <View style={styles.macros}>
            <Macro label="Protein" consumed={totals.proteinG} target={data.targets?.proteinG} />
            <Macro label="Carbs" consumed={totals.carbsG} target={data.targets?.carbsG} />
            <Macro label="Fat" consumed={totals.fatG} target={data.targets?.fatG} />
          </View>

          {data.rows.length === 0 ? (
            <View style={styles.empty}>
              <Text style={text.heading}>No meals logged</Text>
              <Text style={text.meta}>Snap your next plate and it shows up here.</Text>
            </View>
          ) : (
            data.rows.map(({ meal, items, thumbUrl }) => (
              <Pressable
                key={meal.id}
                accessibilityRole="button"
                accessibilityLabel={`${capitalise(meal.mealType)} at ${timeLabel(meal.eatenAt)}`}
                onPress={() => router.push(`/log/confirm/${meal.id}`)}
                style={({ pressed }) => [styles.meal, pressed && { opacity: 0.85 }]}
              >
                <View style={styles.photo}>
                  {thumbUrl ? (
                    <Image accessibilityLabel="Meal thumbnail" source={{ uri: thumbUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  ) : (
                    <Text style={styles.icon}>{MEAL_ICON[meal.mealType]}</Text>
                  )}
                  <View style={styles.plate}>
                    <Text style={styles.plateType}>{capitalise(meal.mealType)}</Text>
                    <Text style={styles.plateTime}>{timeLabel(meal.eatenAt)}</Text>
                  </View>
                </View>
                <View style={styles.mealLine}>
                  <Text style={[text.body, { flex: 1, color: color.muted }]} numberOfLines={1}>
                    {items.map((i) => i.name).join(', ')}
                  </Text>
                  {meal.status === 'draft' ? (
                    <Tag label="Needs review" tone="kaya" />
                  ) : (
                    <Text style={text.bodyStrong}>{`${sumTotals(items).kcal} kcal`}</Text>
                  )}
                </View>
              </Pressable>
            ))
          )}
        </ScrollView>
      )}

      <Link href="/log/capture" accessibilityLabel="Log a meal" style={styles.fab}>
        + Log a meal
      </Link>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.porcelain },
  dayBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: space.lg, paddingTop: space.md,
  },
  arrows: { flexDirection: 'row', gap: space.xs },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: space.lg, paddingBottom: 96, gap: space.xl },
  hero: { gap: space.xs, paddingTop: space.sm },
  heroNumber: {
    fontFamily: font.heavy, fontSize: size.hero, lineHeight: size.hero * 1.05, color: color.ink,
    letterSpacing: -2, fontVariant: ['tabular-nums'],
  },
  macros: { flexDirection: 'row', gap: space.lg },
  macro: { flex: 1, gap: space.xs },
  message: { padding: space.lg, gap: space.md, alignItems: 'flex-start' },
  empty: { gap: space.xs, paddingVertical: space.xl },
  meal: { gap: space.sm },
  photo: {
    aspectRatio: 16 / 10, borderRadius: radius.md, overflow: 'hidden', backgroundColor: color.marble,
    alignItems: 'center', justifyContent: 'center',
  },
  icon: { fontSize: 48 },
  plate: {
    position: 'absolute', left: space.md, bottom: space.md, flexDirection: 'row', gap: space.sm,
    backgroundColor: color.kaya, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.xs,
  },
  plateType: { fontFamily: font.heavy, fontSize: size.sm, color: color.ink },
  plateTime: { fontFamily: font.medium, fontSize: size.sm, color: color.ink, fontVariant: ['tabular-nums'] },
  mealLine: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  fab: {
    position: 'absolute', right: space.lg, bottom: space.lg, overflow: 'hidden',
    backgroundColor: color.pandan, color: color.onPandan, borderRadius: radius.pill,
    paddingHorizontal: space.xl, paddingVertical: 14, fontFamily: font.bold, fontSize: size.md,
    elevation: 4,
  },
});
