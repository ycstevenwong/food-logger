import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { applyMultiplier, itemTotals, manualItem, setGrams, sumTotals } from '../../../core/portions';
import type { MealItem, MealType } from '../../../core/types';
import { Button, Centered, Chip, ErrorText, Input, Tag } from '../../../ui/kit';
import { color, font, radius, size, space, text as type } from '../../../ui/theme';
import { confirmMeal, deleteMeal, getMeal, requestEstimate, saveDraftItems, type ApiError, type Meal } from '../../../lib/api';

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
const CAP_MESSAGE = "You've reached today's limit of 30 estimates. Try again tomorrow.";
const ESTIMATE_ERRORS: Record<string, string> = {
  model_failed: 'The estimator could not read this meal. Please try again.',
  meal_or_photo_not_found: 'The photo was not found. Please try again.',
  network: 'No connection. Check your network and retry.',
};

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
  const [meal, setMeal] = useState<Meal | null>(null);
  const [estimating, setEstimating] = useState(false);
  // Once an estimate came back empty or hit the daily cap, stop offering it on this visit.
  const [estimateOff, setEstimateOff] = useState(false);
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
      setMeal(res.meal);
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

  // A draft with no items may be one whose estimate never ran or never finished
  // (e.g. the user left the capture screen). Offer to run it from here.
  const canEstimate = !estimateOff && meal?.status === 'draft' && rows.length === 0
    && (!!meal.photoPath || !!meal.inputText);

  const estimateNow = async () => {
    if (inFlight.current || !meal) return;
    inFlight.current = true;
    setBusy(true);
    setEstimating(true);
    setError(null);
    let reload = false;
    try {
      const body = meal.photoPath
        ? { mealId }
        : { text: meal.hint ? `${meal.inputText}\n${meal.hint}` : (meal.inputText as string) };
      const items = await requestEstimate(body);
      if (items.length === 0) {
        setEstimateOff(true);
      } else {
        await saveDraftItems(mealId, items);
        reload = true;
      }
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 429 && err.code === 'daily_cap') {
        setEstimateOff(true);
        setError(CAP_MESSAGE);
      } else {
        setError(ESTIMATE_ERRORS[err.code] ?? `Could not estimate this meal.${e instanceof Error ? ` (${e.message})` : ''}`);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
      setEstimating(false);
    }
    if (reload) await load();
  };

  const discard = () => {
    if (inFlight.current) return;
    Alert.alert('Discard this meal?', 'It will be deleted.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { void run(() => deleteMeal(mealId), 'Could not discard this meal.'); } },
    ]);
  };

  if (status === 'loading') {
    return <Centered><ActivityIndicator color={color.pandan} /></Centered>;
  }
  if (status === 'notFound') {
    return (
      <Centered>
        <Text accessibilityRole="header" style={type.heading}>Meal not found</Text>
        <Button label="Back to Today" variant="secondary" onPress={() => router.replace(TODAY)} />
      </Centered>
    );
  }
  if (status === 'error') {
    return (
      <Centered>
        <Text style={type.body}>Could not load this meal.</Text>
        <Button label="Retry" variant="secondary" onPress={() => void load()} />
      </Centered>
    );
  }

  const total = sumTotals(rows.map((r) => r.item));

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => router.back()} style={styles.close}>
          <MaterialCommunityIcons name="close" size={26} color={color.ink} />
        </Pressable>
        {photoUrl && (
          <Image accessibilityLabel="Meal photo" source={{ uri: photoUrl }} style={styles.photo} resizeMode="cover" />
        )}

        <View style={styles.chips}>
          {MEAL_TYPES.map((t) => (
            <Chip key={t.value} label={t.label} selected={mealType === t.value} disabled={busy} onPress={() => setMealType(t.value)} style={styles.chip} />
          ))}
        </View>

        {rows.length === 0 && <Text style={[type.body, { color: color.muted }]}>No items found — add one</Text>}

        {canEstimate && (
          <View style={styles.inline}>
            <Button label="Estimate" variant="secondary" disabled={busy} onPress={() => void estimateNow()} />
            {estimating && (
              <>
                <ActivityIndicator accessibilityLabel="Estimating" color={color.pandan} />
                <Text style={type.body}>Estimating…</Text>
              </>
            )}
          </View>
        )}

        <View>
          {rows.map(({ key, item, base }) => (
            <View key={key} style={styles.item}>
              <View style={styles.itemHead}>
                <Text style={[type.bodyStrong, styles.itemName]}>{item.name.charAt(0).toUpperCase() + item.name.slice(1)}</Text>
                <Tag label={BADGES[item.source]} tone={item.source === 'sgfoodid' ? 'pandan' : 'outline'} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${item.name}`}
                  disabled={busy}
                  hitSlop={8}
                  onPress={() => {
                    dropDraft(key);
                    setRows((rs) => rs.filter((r) => r.key !== key));
                  }}
                  style={styles.remove}
                >
                  <MaterialCommunityIcons name="trash-can-outline" size={22} color={color.chilli} />
                </Pressable>
              </View>
              {item.confidence === 'low' && <Text style={[type.meta, { color: color.chilli }]}>Check this portion</Text>}
              <View style={styles.inline}>
                <Input
                  accessibilityLabel={`Grams for ${item.name}`}
                  keyboardType="numeric"
                  value={drafts[key] ?? String(item.grams)}
                  editable={!busy}
                  onChangeText={(t) => {
                    setDrafts((d) => ({ ...d, [key]: t }));
                    update(key, (r) => setGrams(r.item, parseNum(t)));
                  }}
                  onBlur={() => dropDraft(key)}
                  style={styles.grams}
                />
                <Text style={type.meta}>g</Text>
                <View style={styles.segments}>
                  {MULTIPLIERS.map((m, i) => (
                    <Pressable
                      key={m.value}
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => {
                        dropDraft(key);
                        update(key, (r) => applyMultiplier(r.item, m.value, base));
                      }}
                      style={({ pressed }) => [styles.segment, i === MULTIPLIERS.length - 1 && { borderRightWidth: 0 }, pressed && { backgroundColor: color.kayaSoft }]}
                    >
                      <Text style={styles.segmentText}>{m.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={[type.bodyStrong, styles.kcal]}>{`${itemTotals(item).kcal} kcal`}</Text>
              </View>
            </View>
          ))}
        </View>

        {adding ? (
          <View style={styles.addForm}>
            <Input accessibilityLabel="Item name" placeholder="Name" value={form.name}
              onChangeText={(name) => setForm((f) => ({ ...f, name }))} />
            <View style={styles.inline}>
              <Input accessibilityLabel="Item grams" placeholder="Grams" keyboardType="numeric" value={form.grams}
                onChangeText={(grams) => setForm((f) => ({ ...f, grams }))} style={{ flex: 1 }} />
              <Input accessibilityLabel="Item kcal" placeholder="kcal (total)" keyboardType="numeric" value={form.kcal}
                onChangeText={(kcal) => setForm((f) => ({ ...f, kcal }))} style={{ flex: 1 }} />
            </View>
            <View style={styles.inline}>
              <Button label="Add" variant="secondary" disabled={!formValid} onPress={addItem} />
              <Button label="Cancel" variant="quiet" onPress={() => setAdding(false)} />
            </View>
          </View>
        ) : (
          <Button
            label="Add item"
            variant="quiet"
            disabled={busy}
            onPress={() => setAdding(true)}
            icon={<MaterialCommunityIcons name="plus" size={20} color={color.pandan} />}
            style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
          />
        )}
        {error && <ErrorText>{error}</ErrorText>}
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.total}>{`Total: ${total.kcal} kcal`}</Text>
        <View style={styles.inline}>
          <Button label="Discard" variant="danger" disabled={busy} onPress={discard} />
          <Button label="Looks right" disabled={busy || rows.length === 0} onPress={() => void save()} style={{ flex: 1 }} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.porcelain },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
  close: { width: 44, height: 44, marginLeft: -space.sm, alignItems: 'center', justifyContent: 'center' },
  photo: { width: '100%', aspectRatio: 2, borderRadius: radius.md, backgroundColor: color.marble },
  chips: { flexDirection: 'row', gap: space.xs },
  chip: { flex: 1, paddingHorizontal: space.xs },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  item: { gap: space.sm, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.muted },
  itemHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  itemName: { flex: 1, fontSize: size.md },
  grams: { width: 64, minHeight: 40, paddingHorizontal: space.sm, textAlign: 'right', fontVariant: ['tabular-nums'] },
  kcal: { marginLeft: 'auto', fontVariant: ['tabular-nums'] },
  remove: { width: 32, height: 28, alignItems: 'center', justifyContent: 'center' },
  segments: {
    flexDirection: 'row', borderRadius: radius.sm, borderWidth: 1, borderColor: color.marble,
    backgroundColor: color.surface, overflow: 'hidden',
  },
  segment: { minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: color.marble },
  segmentText: { fontFamily: font.semibold, fontSize: size.sm, color: color.ink },
  addForm: { gap: space.sm },
  footer: {
    gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md,
    backgroundColor: color.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.muted,
  },
  total: { fontFamily: font.heavy, fontSize: size.lg, color: color.ink, fontVariant: ['tabular-nums'] },
});
