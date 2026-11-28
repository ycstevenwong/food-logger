import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { getProfile, latestWeight, listMealsForDay } from '../../lib/api';
import type { Meal } from '../../lib/api';
import { sumTotals } from '../../core/portions';
import { calculateTargets } from '../../core/targets';
import type { MealItem, MealType, Targets, Totals } from '../../core/types';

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

function Stat({ label, consumed, target, unit }: { label: string; consumed: number; target?: number; unit: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={{ fontSize: 12, color: '#666' }}>{label}</Text>
      <Text style={{ fontWeight: '600' }}>
        {target === undefined ? `${consumed} ${unit}` : `${consumed} / ${Math.round(target)} ${unit}`}
      </Text>
    </View>
  );
}

function Summary({ totals, targets }: { totals: Totals; targets: Targets | null }) {
  return (
    <View style={{ flexDirection: 'row', padding: 12, gap: 8 }}>
      <Stat label="Calories" consumed={totals.kcal} target={targets?.kcal} unit="kcal" />
      <Stat label="Protein" consumed={totals.proteinG} target={targets?.proteinG} unit="g" />
      <Stat label="Carbs" consumed={totals.carbsG} target={targets?.carbsG} unit="g" />
      <Stat label="Fat" consumed={totals.fatG} target={targets?.fatG} unit="g" />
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
    <View style={{ flex: 1 }}>
      <Text style={{ textAlign: 'center', paddingTop: 12, color: '#666' }}>Today's log</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous day" onPress={() => move(-1)}>
          <Text style={{ fontSize: 24 }}>‹</Text>
        </Pressable>
        <Text style={{ fontSize: 18, fontWeight: '600' }}>{dayHeader(day, today)}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next day"
          accessibilityState={{ disabled: isToday }}
          disabled={isToday}
          onPress={() => move(1)}
        >
          <Text style={{ fontSize: 24, opacity: isToday ? 0.3 : 1 }}>›</Text>
        </Pressable>
      </View>

      {error ? (
        <View style={{ padding: 16, gap: 8, alignItems: 'center' }}>
          <Text>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => { setData(null); setAttempt((a) => a + 1); }}>
            <Text style={{ fontWeight: '600' }}>Retry</Text>
          </Pressable>
        </View>
      ) : !data ? (
        <ActivityIndicator style={{ margin: 24 }} />
      ) : (
        <ScrollView>
          <Summary totals={totals} targets={data.targets} />
          {data.rows.length === 0 ? (
            <Text style={{ textAlign: 'center', padding: 24, color: '#666' }}>No meals logged</Text>
          ) : (
            data.rows.map(({ meal, items, thumbUrl }) => (
              <Pressable
                key={meal.id}
                accessibilityRole="button"
                accessibilityLabel={`${capitalise(meal.mealType)} at ${timeLabel(meal.eatenAt)}`}
                onPress={() => router.push(`/log/confirm/${meal.id}`)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}
              >
                {thumbUrl ? (
                  <Image accessibilityLabel="Meal thumbnail" source={{ uri: thumbUrl }} style={{ width: 56, height: 56, borderRadius: 8 }} />
                ) : (
                  <View style={{ width: 56, height: 56, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: '#eee' }}>
                    <Text style={{ fontSize: 28 }}>{MEAL_ICON[meal.mealType]}</Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '600' }}>{capitalise(meal.mealType)}</Text>
                  <Text style={{ color: '#666' }}>{timeLabel(meal.eatenAt)}</Text>
                </View>
                {meal.status === 'draft' ? (
                  <Text style={{ backgroundColor: '#fde68a', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' }}>
                    Needs review
                  </Text>
                ) : (
                  <Text>{`${sumTotals(items).kcal} kcal`}</Text>
                )}
              </Pressable>
            ))
          )}
        </ScrollView>
      )}

      <Link href="/log/capture" accessibilityLabel="Log a meal" style={{ alignSelf: 'center', padding: 12 }}>
        <Text style={{ fontSize: 32 }}>+</Text>
      </Link>
    </View>
  );
}
