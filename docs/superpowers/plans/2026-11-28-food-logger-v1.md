# Food Logger v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Android app where the owner signs in with Google, photographs (or types) a meal, reviews an itemised Claude estimate grounded in SG FoodID data, saves it, and sees daily totals against formula-calculated targets.

**Architecture:** Expo (React Native, TypeScript) client talks directly to Supabase (Postgres with RLS, Storage, Auth). One Supabase Edge Function, `estimate`, holds the Anthropic key: it sends the photo/text to Claude for item identification, then matches each item against an `sg_dishes` table via a trigram RPC and substitutes HPB nutrition values when matched. All nutrition maths (targets, portion scaling, totals) lives in a pure `app/src/core/` module with unit tests.

**Tech Stack:** Expo SDK (latest stable) + expo-router, TypeScript, Jest + @testing-library/react-native, @supabase/supabase-js, @react-native-google-signin/google-signin, expo-image-picker, expo-image-manipulator, Supabase CLI (local stack via Docker), Deno (Edge Functions), pgTAP (`supabase test db`), `@anthropic-ai/sdk` (npm specifier in Deno).

**Spec:** `docs/spec.md`

## Prerequisites (human — before Task 1)

- Docker Desktop running (for `supabase start`).
- Supabase account + a project created (free tier).
- Anthropic Console API key; set a **$10/month** spend limit in the Console.
- Google Cloud OAuth: one **Web** client ID (used by Supabase) and one **Android** client ID (package name + debug/release SHA-1).
- Expo account (`npx eas login`); Android phone with USB debugging or ability to install APKs.

## Global Constraints

- Model: `claude-opus-5-5` for all estimation; effort `medium` set explicitly; server-side fallbacks enabled (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`). Before writing Claude code, load the `claude-api` skill and read `typescript/claude-api/README.md`; do not guess SDK shapes.
- `ANTHROPIC_API_KEY` exists only as a Supabase function secret. Never in the app bundle, `.env` committed to git, or logs.
- Per-user cap: **30** `estimate` calls per calendar day (Asia/Singapore), enforced server-side.
- Access: only emails in `allowed_users` may read/write anything or call `estimate`.
- Units: kcal, grams, kg, cm. "Day" = device local day (Asia/Singapore).
- Photos: resized on device to max 1568 px long edge, JPEG quality 0.8, stored privately at `meal-photos/{user_id}/{meal_id}.jpg`.
- Targets: Mifflin-St Jeor; activity multipliers sedentary 1.2, light 1.375, moderate 1.55, active 1.725, very_active 1.9; 7700 kcal per kg; protein 1.8 g/kg; fat 25% of kcal; carbs = remainder.
- SG FoodID attribution notice (linking https://file.go.gov.sg/termsofuse-hpbsgfoodid.pdf, stating no HPB endorsement) on an About screen.
- The SG dish table is never embedded in the Claude prompt; matching happens in SQL after the model call.
- Android only. Distribution: EAS `preview` profile APK.

## Review Focus

1. **Aggressive goal rate** (e.g. lose 1 kg/week at low TDEE) → kcal target is clamped to never fall below BMR. Test in Task 2.
2. **Estimate fails after the photo is taken** (no signal, 5xx, cap hit) → the uploaded photo and draft meal survive; the user sees a retry, not a lost meal. Test in Task 8.
3. **Late-night meals** — a meal at 23:30 SGT belongs to that local day, not the next UTC day. Test in Task 10.
4. **Non-food or unrecognisable photo** → `estimate` returns `{items: []}` (200), and the confirm screen shows an empty list with "Add item" instead of crashing. Tests in Tasks 6 and 9.
5. **Invalid grams edits** (0, negative, empty, > 5000) → rejected; item keeps its last valid value. Test in Task 3.

---

## File Structure

```
food-logger/
  app/                              Expo app
    app/                            expo-router routes
      _layout.tsx                   session gate (Task 7)
      sign-in.tsx                   (Task 7)
      not-allowed.tsx               (Task 7)
      (tabs)/today.tsx              day view + history (Task 10)
      (tabs)/profile.tsx            profile, weight, targets (Task 7)
      log/capture.tsx               photo/text entry (Task 8)
      log/confirm/[mealId].tsx      confirm screen (Task 9)
      about.tsx                     attribution (Task 11)
    src/core/                       pure logic, no RN imports
      types.ts  targets.ts  portions.ts  mealType.ts  days.ts
    src/lib/supabase.ts             client singleton
    src/lib/api.ts                  typed data access (meals, items, profile, weights, estimate)
    src/hooks/useLogMeal.ts         capture → upload → estimate state machine
    __tests__/...                   mirrors src/ and app/
  supabase/
    migrations/0001_schema.sql      tables, RLS, bucket, is_allowed(), match_dish()
    seed.sql                        generated SG dishes (Task 5)
    tests/rls.test.sql  tests/match_dish.test.sql
    functions/estimate/index.ts     HTTP handler
    functions/estimate/estimate.ts  core logic with injected deps
    functions/estimate/estimate.test.ts
  data/sgfoodid/dishes.csv          curated extract (Task 4)
  scripts/build-sg-seed.ts          CSV → seed.sql
```

---

### Task 1: Repo, app and Supabase scaffold

**Files:**
- Create: `.gitignore`, `app/` (via `create-expo-app`), `supabase/` (via `supabase init`), `README.md`
- Test: `app/__tests__/smoke.test.ts`

**Interfaces:**
- Produces: `npm test` (in `app/`) runs Jest; `supabase start` brings up local stack; `app/src/lib/supabase.ts` exports `supabase: SupabaseClient` reading `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`.

- [ ] **Step 1:** `git init`; `.gitignore` covers `node_modules`, `.env*` (except `.env.example`), `.expo`, `supabase/.temp`, `*.apk`.
- [ ] **Step 2:** `npx create-expo-app@latest app --template default` (TypeScript, expo-router). Add Jest via `jest-expo` preset and `@testing-library/react-native`.
- [ ] **Step 3:** Write `smoke.test.ts` asserting `1 + 1 === 2`; run `cd app && npm test` → PASS.
- [ ] **Step 4:** `supabase init`; `supabase start` → prints local API URL and anon key. Add `app/.env.example` with both variable names.
- [ ] **Step 5:** Create `app/src/lib/supabase.ts` (AsyncStorage session persistence, `autoRefreshToken: true`).
- [ ] **Step 6:** README: prerequisites (copy section above) and dev commands. Commit `chore: scaffold expo app and supabase`.

---

### Task 2: Targets calculation

**Files:**
- Create: `app/src/core/types.ts`, `app/src/core/targets.ts`
- Test: `app/__tests__/core/targets.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  type Sex = 'male' | 'female';
  type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
  type Goal = 'lose' | 'maintain' | 'gain';
  interface Profile { heightCm: number; birthDate: string /* YYYY-MM-DD */; sex: Sex;
    activityLevel: ActivityLevel; goal: Goal; rateKgPerWeek: number }
  interface Targets { bmr: number; tdee: number; kcal: number; proteinG: number; carbsG: number; fatG: number }
  ```
- Produces (`targets.ts`): `calculateTargets(profile: Profile, weightKg: number, today: Date): Targets` — all fields rounded to integers; `ageOn(birthDate: string, today: Date): number`.

- [ ] **Step 1: Write failing tests**
  ```ts
  const p: Profile = { heightCm: 175, birthDate: '1996-01-15', sex: 'male',
    activityLevel: 'moderate', goal: 'maintain', rateKgPerWeek: 0 };
  const today = new Date('2026-11-28');
  test('male maintain', () => expect(calculateTargets(p, 75, today))
    .toEqual({ bmr: 1699, tdee: 2633, kcal: 2633, proteinG: 135, fatG: 73, carbsG: 359 }));
  test('lose 0.5kg/week subtracts 550', () =>
    expect(calculateTargets({ ...p, goal: 'lose', rateKgPerWeek: 0.5 }, 75, today))
      .toMatchObject({ kcal: 2083, proteinG: 135, fatG: 58, carbsG: 256 }));
  test('gain adds', () => expect(calculateTargets({ ...p, goal: 'gain', rateKgPerWeek: 0.25 }, 75, today).kcal).toBe(2908));
  test('female constant -161', () => expect(calculateTargets({ ...p, sex: 'female' }, 75, today).bmr).toBe(1533));
  test('clamps kcal to BMR', () => // Review Focus 1
    expect(calculateTargets({ ...p, activityLevel: 'sedentary', goal: 'lose', rateKgPerWeek: 1 }, 75, today).kcal).toBe(1699));
  test('age before birthday this year', () => expect(ageOn('1996-12-01', today)).toBe(29));
  ```
  (Age 30 on 2026-11-28 for `1996-01-15`. BMR = 10·75 + 6.25·175 − 5·30 + 5.)
- [ ] **Step 2:** Run `npm test -- targets` → FAIL (module not found).
- [ ] **Step 3:** Implement. Daily delta = `rateKgPerWeek * 7700 / 7`, sign by goal, ignored for `maintain`. Compute macros from the clamped kcal: protein first, fat 25% of kcal, carbs = remainder / 4. Round only at the end.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(core): targets calculation`.

---

### Task 3: Portions, totals, meal type

**Files:**
- Create: `app/src/core/portions.ts`, `app/src/core/mealType.ts`
- Modify: `app/src/core/types.ts`
- Test: `app/__tests__/core/portions.test.ts`, `app/__tests__/core/mealType.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
  type ItemSource = 'sgfoodid' | 'claude' | 'manual';
  interface Per100g { kcal: number; proteinG: number; carbsG: number; fatG: number }
  interface MealItem { id?: string; name: string; grams: number; per100g: Per100g;
    source: ItemSource; sgDishId: number | null; confidence: 'low' | 'medium' | 'high' | null }
  interface Totals { kcal: number; proteinG: number; carbsG: number; fatG: number }
  ```
- Produces: `itemTotals(item: MealItem): Totals`; `sumTotals(items: MealItem[]): Totals`; `setGrams(item: MealItem, grams: number): MealItem` (returns the item unchanged when `grams` is not finite, ≤ 0 or > 5000); `applyMultiplier(item: MealItem, m: 0.5 | 1 | 1.5 | 2, baseGrams: number): MealItem`; `manualItem(name: string, grams: number, kcal: number): MealItem` (per100g derived; macros 0; source `manual`); `mealTypeFor(date: Date): MealType`. Totals round to 1 decimal for macros and an integer for kcal.

- [ ] **Step 1: Write failing tests:** `itemTotals` of 350 g at 170 kcal/100 g → kcal 595; `sumTotals([])` → all zeros; `setGrams` with `0`, `-5`, `NaN`, `5001` returns the same object (Review Focus 5) and `200` updates grams; `applyMultiplier(item, 1.5, 300).grams === 450`; `manualItem('kopi', 250, 120).per100g.kcal === 48`; `mealTypeFor` at local 05:00→breakfast, 10:59→breakfast, 11:00→lunch, 14:59→lunch, 15:00→snack, 17:00→dinner, 21:59→dinner, 22:00→snack, 03:00→snack.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement (windows: breakfast 05–11, lunch 11–15, dinner 17–22, else snack; local hours via `getHours()`).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(core): portions, totals, meal type`.

---

### Task 4: SG FoodID extract (spike with a deliverable)

**Files:**
- Create: `data/sgfoodid/dishes.csv`, `data/sgfoodid/README.md`, `scripts/build-sg-seed.ts`
- Test: `scripts/build-sg-seed.test.ts` (run with `npx tsx --test` or Jest from root)

**Interfaces:**
- Produces: `dishes.csv` with header `name,aliases,serving_g,kcal_100g,protein_100g,carbs_100g,fat_100g,source_ref` — `aliases` is `|`-separated, e.g. `Chicken rice, Hainanese|chicken rice|hainanese chicken rice`. `buildSeed(csv: string): string` returns `insert into sg_dishes ...` SQL; the script writes `supabase/seed.sql`.

- [ ] **Step 1:** Investigate https://pphtpc.hpb.gov.sg/web/sgfoodid/tools/food-search — find the download/export path (browser devtools network tab; look for a JSON endpoint or CSV export). Record findings and the terms URL in `data/sgfoodid/README.md`.
- [ ] **Step 2:** Extract **at least 150** common hawker/cooked dishes (chicken rice, nasi lemak, laksa, char kway teow, economy rice components, roti prata, mee goreng, fishball noodles, kaya toast, kopi/teh variants, etc.) into the CSV, converting per-serving values to per-100 g where needed. **Stop rule:** if no export exists and extraction would mean scraping more than ~2 hours of manual work, stop, note it in the README, commit an empty CSV with the header only, and tell the human. v1 then runs Claude-only (spec fallback) and nothing else in this plan changes.
- [ ] **Step 3: Write failing test:** `buildSeed` on a 2-row CSV produces SQL containing both names, aliases as a Postgres `text[]` literal, and escapes a single quote in `Ma'ling`; a row with a non-numeric `kcal_100g` throws with the row number.
- [ ] **Step 4:** Implement `buildSeed`; run test → PASS; run script to generate `supabase/seed.sql`.
- [ ] **Step 5:** Commit `data: SG FoodID dish extract and seed builder`.

---

### Task 5: Database schema, RLS, dish matching

**Files:**
- Create: `supabase/migrations/0001_schema.sql`
- Test: `supabase/tests/rls.test.sql`, `supabase/tests/match_dish.test.sql`

**Interfaces:**
- Consumes: `supabase/seed.sql` (Task 4).
- Produces tables (all `user_id uuid references auth.users default auth.uid()`):
  - `allowed_users(email text primary key)`
  - `profiles(user_id pk, height_cm numeric, birth_date date, sex text, activity_level text, goal text, rate_kg_per_week numeric, updated_at timestamptz)` — check constraints matching the TS unions.
  - `weights(id uuid pk, user_id, logged_at timestamptz, kg numeric check (kg between 20 and 400))`
  - `meals(id uuid pk, user_id, eaten_at timestamptz, meal_type text, photo_path text null, hint text null, input_text text null, status text check (status in ('draft','confirmed')), created_at)`
  - `meal_items(id uuid pk, meal_id uuid references meals on delete cascade, user_id, name text, grams numeric check (grams > 0 and grams <= 5000), kcal_100g, protein_100g, carbs_100g, fat_100g numeric, source text, sg_dish_id bigint null references sg_dishes, confidence text null, position int)`
  - `sg_dishes(id bigint identity pk, name text, aliases text[], serving_g numeric, kcal_100g, protein_100g, carbs_100g, fat_100g numeric)`
  - `estimate_calls(id bigint identity pk, user_id, called_at timestamptz default now())`
- Produces functions: `is_allowed() returns boolean` (security definer; `auth.jwt()->>'email'` in `allowed_users`); `match_dish(q text) returns table(id bigint, name text, score real)` — best match across `name` and `aliases` by `pg_trgm` `similarity`, only rows with score ≥ **0.7** (amended after final review: was 0.45; raised in `0003_match_threshold.sql`), max 1 row.
- Storage: private bucket `meal-photos`; policies allow `is_allowed()` users to read/write objects whose first path segment equals `auth.uid()::text`.
- RLS on every user table: `using (user_id = auth.uid() and is_allowed())`, same `with check`. `sg_dishes`: select for authenticated + `is_allowed()`; no client writes. `estimate_calls`: no client access (service role only).

- [ ] **Step 1: Write failing pgTAP tests:** (rls) allowlisted user A inserts and reads own meal; user B (also allowlisted) sees 0 of A's meals; a non-allowlisted authenticated user's insert into `meals` fails; `grams = 0` insert fails. (match_dish) `match_dish('chicken rice')` returns the Hainanese chicken rice row; `match_dish('cheeseburger with fries')` returns no row; `match_dish('Laksa')` is case-insensitive.
- [ ] **Step 2:** `supabase test db` → FAIL.
- [ ] **Step 3:** Write the migration (enable `pg_trgm`; GIN trigram index on `name`).
- [ ] **Step 4:** `supabase db reset && supabase test db` → PASS. (If Task 4 produced an empty CSV, the match_dish tests insert their own fixture rows instead of relying on the seed.)
- [ ] **Step 5:** Commit `feat(db): schema, RLS, dish matching`.

---

### Task 6: `estimate` Edge Function

**Files:**
- Create: `supabase/functions/estimate/estimate.ts`, `supabase/functions/estimate/index.ts`
- Test: `supabase/functions/estimate/estimate.test.ts`

**Interfaces:**
- Consumes: tables and `match_dish` from Task 5; `MealItem` shape from Task 3 (duplicate the type in the function — Deno cannot import from `app/`).
- Produces HTTP API: `POST /functions/v1/estimate` with user JWT; body `{ mealId: string }` (photo mode: photo at `meals.photo_path`, hint from `meals.hint`) or `{ text: string }`. Responses: `200 { items: MealItem[] }` (no `id`), `401` no/invalid JWT, `403 { error: 'not_allowed' }`, `404 { error: 'meal_or_photo_not_found' }`, `429 { error: 'daily_cap' }`, `502 { error: 'model_failed' }`.
- Produces: `estimate(input: EstimateInput, deps: Deps): Promise<EstimateResult>` where `Deps = { callModel(req: ModelRequest): Promise<ModelItem[]>; matchDish(name: string): Promise<SgDish | null>; loadPhoto(path: string): Promise<Uint8Array>; countCallsToday(userId: string): Promise<number>; recordCall(userId: string): Promise<void> }` — so tests inject fakes and `index.ts` wires real Supabase/Anthropic clients.
- Model output schema (structured output via `output_config.format`, JSON schema): `{ items: [{ name: string /* common Singapore name, e.g. "chicken rice" */, grams: number, kcal_100g, protein_100g, carbs_100g, fat_100g: number, confidence: 'low'|'medium'|'high' }] }`.

- [ ] **Step 1: Write failing Deno tests** (`deno test`):
  - matched item: model returns `{name:'chicken rice', grams:350, kcal_100g:200,...}`; `matchDish` returns HPB row with `kcal_100g:170` → result item has `per100g.kcal === 170`, `source === 'sgfoodid'`, `sgDishId` set, `grams === 350`.
  - unmatched item keeps model values, `source === 'claude'`, `sgDishId === null`.
  - model returns `[]` → `{ items: [] }` with status 200 (Review Focus 4).
  - `countCallsToday` returns 30 → 429 and `callModel` never invoked.
  - `callModel` throws (refusal / `max_tokens` / API error) → 502, but `recordCall` was still invoked (the attempt cost money).
  - text mode passes the text and no image to `callModel`; photo mode passes image bytes plus hint.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `estimate.ts`. Then `index.ts`: verify JWT with an anon-key client, check `is_allowed()` via RPC (403), load the meal with the user's client (RLS gives 404 for others' meals), use a service-role client for `estimate_calls` and `storage.download`. Real `callModel`: `claude-opus-5-5`, effort `medium`, fallbacks as in Global Constraints; check `stop_reason` before reading content. System prompt: identify every distinct food/drink item, use common Singapore hawker names, estimate cooked edible grams, prefer under-confidence over invented items, and return no items for non-food images.
- [ ] **Step 4:** Run → PASS. Then `supabase secrets set ANTHROPIC_API_KEY=...` locally and do one manual `curl` with a real chicken-rice photo to sanity-check the output.
- [ ] **Step 5:** Commit `feat(fn): estimate function`.

---

### Task 7: Auth gate, profile, weight and targets screens

**Files:**
- Create: `app/app/_layout.tsx`, `app/app/sign-in.tsx`, `app/app/not-allowed.tsx`, `app/app/(tabs)/_layout.tsx`, `app/app/(tabs)/profile.tsx`, `app/src/lib/api.ts`
- Test: `app/__tests__/app/layout.test.tsx`, `app/__tests__/app/profile.test.tsx`

**Interfaces:**
- Consumes: `calculateTargets` (Task 2); tables (Task 5).
- Produces (`api.ts`, all throwing `ApiError { status: number; code: string }` on failure): `getProfile(): Promise<Profile | null>`, `saveProfile(p: Profile): Promise<void>`, `latestWeight(): Promise<number | null>`, `logWeight(kg: number): Promise<void>`, `isAllowed(): Promise<boolean>`. Later tasks add meal functions here.
- Routing: no session → `/sign-in`; session but `isAllowed()` false → `/not-allowed` (with a sign-out button); session + no profile or weight → `/(tabs)/profile` in onboarding mode; otherwise `/(tabs)/today`.

- [ ] **Step 1: Write failing tests** (mock `api.ts` and the Supabase session): each routing case above lands on the right screen; profile screen shows computed `kcal`/`proteinG`/`carbsG`/`fatG` from `calculateTargets` for the entered fields; after `logWeight(70)` the displayed targets recompute without reload.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Google sign-in: `GoogleSignin.configure({ webClientId })` then `supabase.auth.signInWithIdToken({ provider: 'google', token })`. This requires a dev build (`npx expo run:android`), not Expo Go. Enable the Google provider in Supabase with the Web client ID. Insert the owner's email into `allowed_users` with a SQL snippet in the README.
- [ ] **Step 4:** Run tests → PASS; manual check on device: sign in, reach the profile, enter data, see targets.
- [ ] **Step 5:** Commit `feat(app): auth gate, profile and targets`.

---

### Task 8: Capture flow (photo and text)

**Files:**
- Create: `app/app/log/capture.tsx`, `app/src/hooks/useLogMeal.ts`
- Modify: `app/src/lib/api.ts`
- Test: `app/__tests__/hooks/useLogMeal.test.ts`

**Interfaces:**
- Consumes: `mealTypeFor` (Task 3); `estimate` HTTP API (Task 6).
- Produces (`api.ts`): `createDraftMeal(input: { eatenAt: Date; mealType: MealType; hint?: string; inputText?: string }): Promise<{ id: string }>`; `uploadMealPhoto(mealId: string, jpeg: Uint8Array): Promise<string /* path */>` (also sets `meals.photo_path`); `requestEstimate(body: { mealId: string } | { text: string }): Promise<MealItem[]>`; `saveDraftItems(mealId: string, items: MealItem[]): Promise<void>`.
- Produces (`useLogMeal`): `{ state: 'idle'|'uploading'|'estimating'|'ready'|'error'; mealId: string | null; error: ApiError | null; startPhoto(uri: string, hint?: string): Promise<void>; startText(text: string): Promise<void>; retry(): Promise<void> }`. On `ready`, items are saved as draft rows and the screen navigates to `/log/confirm/[mealId]`.

- [ ] **Step 1: Write failing tests** (mock `api.ts` and image manipulation): photo happy path goes through `uploading → estimating → ready` and calls `saveDraftItems`; when `requestEstimate` rejects (network error or 502), the state becomes `error`, `mealId` is kept, and `retry()` calls only `requestEstimate` again, with no new draft and no re-upload (Review Focus 2); on 429 the error code is `daily_cap` and `retry` is disabled; text mode creates the draft with `inputText` and calls `requestEstimate({ text })`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. The camera uses `expo-image-picker` (`launchCameraAsync`, plus a gallery option), resizes with `expo-image-manipulator` to the Global Constraints size, and has an optional hint field. Text mode is one multiline input. Text mode sends `{ text }` with the hint appended.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(app): capture flow`.

---

### Task 9: Confirm and edit screen

**Files:**
- Create: `app/app/log/confirm/[mealId].tsx`
- Modify: `app/src/lib/api.ts`
- Test: `app/__tests__/app/confirm.test.tsx`

**Interfaces:**
- Consumes: `setGrams`, `applyMultiplier`, `manualItem`, `itemTotals`, `sumTotals` (Task 3); `saveDraftItems` (Task 8).
- Produces (`api.ts`): `getMeal(mealId: string): Promise<{ meal: Meal; items: MealItem[]; photoUrl: string | null }>` (signed URL valid 1 h); `confirmMeal(mealId: string, items: MealItem[], mealType: MealType): Promise<void>`, which replaces the items and sets status `confirmed`; `deleteMeal(mealId: string): Promise<void>`, which also removes the photo. `Meal = { id; eatenAt: Date; mealType: MealType; photoPath: string | null; hint: string | null; status: 'draft' | 'confirmed' }`.

- [ ] **Step 1: Write failing tests:**
  - Each item shows its name, grams and kcal, plus a badge "HPB" for `sgfoodid` or "Estimate" for `claude`.
  - Tapping 1½× on a 300 g item shows 450 g, and the meal total updates.
  - Typing `0` in grams leaves the previous value.
  - Remove drops the item.
  - "Add item" with name, grams and kcal appends a manual item.
  - An empty item list renders "No items found — add one" with the Add button (Review Focus 4).
  - The meal type defaults to the stored value and can be changed.
  - "Looks right" calls `confirmMeal` and navigates to Today.
  - "Discard" calls `deleteMeal`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. The multiplier base is the item's grams when the screen loaded. The photo is shown at the top. Low-confidence items get a subtle "check portion" hint.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(app): confirm and edit screen`.

---

### Task 10: Today and history

**Files:**
- Create: `app/app/(tabs)/today.tsx`, `app/src/core/days.ts`
- Modify: `app/src/lib/api.ts`
- Test: `app/__tests__/core/days.test.ts`, `app/__tests__/app/today.test.tsx`

**Interfaces:**
- Consumes: `sumTotals` (Task 3); `calculateTargets` (Task 2); `getMeal` (Task 9).
- Produces: `localDayRange(day: Date): { start: Date; end: Date }`, which returns local midnight to the next local midnight; `listMealsForDay(day: Date): Promise<Array<{ meal: Meal; items: MealItem[]; thumbUrl: string | null }>>` in `api.ts`, ordered by `eatenAt` and including drafts.

- [ ] **Step 1: Write failing tests:**
  - `localDayRange` with the TZ set to Asia/Singapore (`process.env.TZ` in jest config): a meal at 2026-11-28 23:30 SGT (15:30Z) falls inside the range for 28 Nov and outside the range for 29 Nov (Review Focus 3).
  - The Today screen shows confirmed totals against targets for kcal and P/C/F, excluding drafts.
  - Drafts appear with a "Needs review" chip that opens the confirm screen.
  - The prev/next day arrows change the date, and next is disabled on today.
  - Tapping a confirmed meal opens it in the confirm screen for editing.
  - A "+" button opens capture.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. The timeline shows a photo thumbnail (or a text icon), the time, the meal type and kcal for each meal. Targets come from the latest profile and weight.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(app): today and history`.

---

### Task 11: About screen, deploy and APK

**Files:**
- Create: `app/app/about.tsx`, `app/eas.json`
- Modify: `README.md`
- Test: `app/__tests__/app/about.test.tsx`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write failing test:** the About screen renders the text "Nutrition data for local dishes from SG FoodID, Health Promotion Board" and a link to `https://file.go.gov.sg/termsofuse-hpbsgfoodid.pdf`. It also states that HPB does not endorse this app and that meal photos are sent to Anthropic for analysis.
- [ ] **Step 2:** Run → FAIL; implement; run → PASS. Link it from the profile tab.
- [ ] **Step 3:** Deploy the backend:
  - `supabase link`, `supabase db push`, run `seed.sql` against the remote database.
  - `supabase functions deploy estimate`, `supabase secrets set ANTHROPIC_API_KEY=...`.
  - Insert the owner into `allowed_users`.
  - Expected: `curl` to the remote function without a JWT returns 401.
- [ ] **Step 4:** Configure the EAS build:
  - `eas.json` has a `preview` profile with `android.buildType: "apk"` and env pointing at the remote Supabase.
  - Register the release SHA-1 with the Android OAuth client.
  - Run `eas build -p android --profile preview`. Expected: a downloadable APK URL.
- [ ] **Step 5:** End-to-end on the phone:
  - Sign in, then photograph a real meal, confirm it, and see the totals on Today.
  - Log a text meal.
  - Go into airplane mode, take a photo, and check the retry keeps the meal.
  - Record any failures as issues.
- [ ] **Step 6:** Commit `feat: about screen and android release build`.
