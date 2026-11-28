import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { applyMultiplier, itemTotals, manualItem, setGrams, sumTotals } from '../../../core/portions';
import type { MealItem, MealType } from '../../../core/types';
import { confirmMeal, deleteMeal, getMeal, type ApiError } from '../../../lib/api';

const TODAY = '/(tabs)/today' as const;
const MEAL_TYPES: { value: MealType; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
  { value: 'snack', label: 'Snack' },
];
const MULTIPLIERS: { value: 0.5 | 1 | 1.5 | 2; label: string }[] = [
  { value: 0.5, label: '½×' },
  { value: 1, label: '1×' },
  { value: 1.5, label: '1½×' },
  { value: 2, label: '2×' },
];
const BADGES = { sgfoodid: 'HPB', claude: 'Estimate', manual: 'Manual' } as const;

// `base` is the item's grams at load time; it is kept per row (by stable key) so
// removing an item never shifts another item's multiplier base.
interface Row {
  key: number;
  item: MealItem;
  base: number;
}

function parseNum(s: string): number {
  return s.trim() === '' ? NaN : Number(s);
}

export default function ConfirmMeal() {
  const router = useRouter();
  const { mealId } = useLocalSearchParams<{ mealId: string }>();
  const nextKey = useRef(0);
  const inFlight = useRef(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'notFound' | 'error'>('loading');
  const [rows, setRows] = useState<Row[]>([]);
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', grams: '', kcal: '' });

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const res = await getMeal(mealId);
      setRows(res.items.map((item) => ({ key: nextKey.current++, item, base: item.grams })));
      setMealType(res.meal.mealType);
      setPhotoUrl(res.photoUrl);
      setStatus('ready');
    } catch (e) {
      setStatus((e as ApiError).status === 404 ? 'notFound' : 'error');
    }
  }, [mealId]);

  useEffect(() => { void load(); }, [load]);

  const update = (key: number, fn: (r: Row) => MealItem) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, item: fn(r) } : r)));

  const dropDraft = (key: number) =>
    setDrafts((d) => {
      const { [key]: _gone, ...rest } = d;
      return rest;
    });

  const formGrams = parseNum(form.grams);
  const formKcal = parseNum(form.kcal);
  const formValid = form.name.trim() !== '' && Number.isFinite(formGrams) && formGrams > 0 && formGrams <= 5000
    && Number.isFinite(formKcal) && formKcal >= 0;

  const addItem = () => {
    if (!formValid) return;
    const item = manualItem(form.name.trim(), formGrams, formKcal);
    setRows((rs) => [...rs, { key: nextKey.current++, item, base: item.grams }]);
    setForm({ name: '', grams: '', kcal: '' });
    setAdding(false);
  };

  const run = async (fn: () => Promise<void>, failure: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await fn();
      router.replace(TODAY);
    } catch (e) {
      setError(`${failure}${e instanceof Error ? ` (${e.message})` : ''}`);
      inFlight.current = false;
      setBusy(false);
    }
  };

  const save = () => run(() => confirmMeal(mealId, rows.map((r) => r.item), mealType), 'Could not save this meal.');

  const discard = () => {
    if (inFlight.current) return;
    Alert.alert('Discard this meal?', 'It will be deleted.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { void run(() => deleteMeal(mealId), 'Could not discard this meal.'); } },
    ]);
  };

  if (status === 'loading') {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator /></View>;
  }
  if (status === 'notFound') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <Text accessibilityRole="header" style={{ fontSize: 20 }}>Meal not found</Text>
        <Pressable accessibilityRole="button" onPress={() => router.replace(TODAY)}>
          <Text>Back to Today</Text>
        </Pressable>
      </View>
    );
  }
  if (status === 'error') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <Text>Could not load this meal.</Text>
        <Pressable accessibilityRole="button" onPress={() => void load()}><Text>Retry</Text></Pressable>
      </View>
    );
  }

  const total = sumTotals(rows.map((r) => r.item));

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      {photoUrl && (
        <Image
          accessibilityLabel="Meal photo"
          source={{ uri: photoUrl }}
          style={{ width: '100%', height: 200, borderRadius: 8 }}
          resizeMode="cover"
        />
      )}

      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {MEAL_TYPES.map((t) => (
          <Pressable
            key={t.value}
            accessibilityRole="button"
            accessibilityState={{ selected: mealType === t.value }}
            disabled={busy}
            onPress={() => setMealType(t.value)}
            style={{ borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, opacity: mealType === t.value ? 1 : 0.5 }}
          >
            <Text style={{ fontWeight: mealType === t.value ? '700' : '400' }}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {rows.length === 0 && <Text>No items found — add one</Text>}

      {rows.map(({ key, item, base }) => (
        <View key={key} style={{ borderWidth: 1, borderRadius: 8, padding: 10, gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontWeight: '600', flexShrink: 1 }}>{item.name}</Text>
            <Text style={{ fontSize: 12, opacity: 0.7 }}>{BADGES[item.source]}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TextInput
              accessibilityLabel={`Grams for ${item.name}`}
              keyboardType="numeric"
              value={drafts[key] ?? String(item.grams)}
              editable={!busy}
              onChangeText={(t) => {
                setDrafts((d) => ({ ...d, [key]: t }));
                update(key, (r) => setGrams(r.item, parseNum(t)));
              }}
              onBlur={() => dropDraft(key)}
              style={{ borderWidth: 1, borderRadius: 6, padding: 6, minWidth: 70 }}
            />
            <Text>g</Text>
            <Text style={{ marginLeft: 'auto' }}>{`${itemTotals(item).kcal} kcal`}</Text>
          </View>
          {item.confidence === 'low' && <Text style={{ fontSize: 12, opacity: 0.6 }}>check portion</Text>}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            {MULTIPLIERS.map((m) => (
              <Pressable
                key={m.value}
                accessibilityRole="button"
                disabled={busy}
                onPress={() => {
                  dropDraft(key);
                  update(key, (r) => applyMultiplier(r.item, m.value, base));
                }}
                style={{ borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 }}
              >
                <Text>{m.label}</Text>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${item.name}`}
              disabled={busy}
              onPress={() => {
                dropDraft(key);
                setRows((rs) => rs.filter((r) => r.key !== key));
              }}
              style={{ marginLeft: 'auto' }}
            >
              <Text>Remove</Text>
            </Pressable>
          </View>
        </View>
      ))}

      {adding ? (
        <View style={{ gap: 8 }}>
          <TextInput accessibilityLabel="Item name" placeholder="Name" value={form.name}
            onChangeText={(name) => setForm((f) => ({ ...f, name }))} style={{ borderWidth: 1, borderRadius: 6, padding: 6 }} />
          <TextInput accessibilityLabel="Item grams" placeholder="Grams" keyboardType="numeric" value={form.grams}
            onChangeText={(grams) => setForm((f) => ({ ...f, grams }))} style={{ borderWidth: 1, borderRadius: 6, padding: 6 }} />
          <TextInput accessibilityLabel="Item kcal" placeholder="kcal (total)" keyboardType="numeric" value={form.kcal}
            onChangeText={(kcal) => setForm((f) => ({ ...f, kcal }))} style={{ borderWidth: 1, borderRadius: 6, padding: 6 }} />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !formValid }} disabled={!formValid} onPress={addItem}
              style={{ opacity: formValid ? 1 : 0.4 }}>
              <Text>Add</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setAdding(false)}><Text>Cancel</Text></Pressable>
          </View>
        </View>
      ) : (
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setAdding(true)}>
          <Text>Add item</Text>
        </Pressable>
      )}

      <Text style={{ fontSize: 18, fontWeight: '600' }}>{`Total: ${total.kcal} kcal`}</Text>
      {error && <Text accessibilityRole="alert">{error}</Text>}

      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy || rows.length === 0 }}
          disabled={busy || rows.length === 0}
          onPress={() => void save()}
          style={{ opacity: busy || rows.length === 0 ? 0.4 : 1 }}
        >
          <Text style={{ fontWeight: '700' }}>Looks right</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={discard}
          style={{ opacity: busy ? 0.4 : 1 }}>
          <Text>Discard</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
