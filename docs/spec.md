# Food Logger — Spec

_Agreed 2026-11-28._

## Purpose

Personal replacement for MyFitnessPal. Reasons: stop paying, and MFP doesn't keep meal photos or make past meals easy to revisit.

Two jobs:
1. **Calorie/macro counting** for weight loss or gain.
2. **Food diary** for habit and awareness.

Audience: single user (Singapore, Android) at first. Widen to friends later if it proves useful — design choices shouldn't block that.

## Stack

| Concern | Choice |
|---|---|
| App | TypeScript, React Native / Expo, Android only |
| Distribution | EAS-built APK, sideloaded. Later: Play Store internal testing ($25 dev account) when friends join |
| Backend | Supabase — Postgres, Storage (photos), Auth, Edge Functions |
| Auth | Google sign-in via Supabase; allowlist of permitted accounts (just the owner for now) |
| AI | Claude Haiku 5.5 (`claude-haiku-5-5`) for all estimation (photos, labels, free text); switched from Opus 5.5 on 2026-11-29 for cost (~$0.001 vs ~$0.04 per photo). Called only from a Supabase Edge Function — API key never on the phone |
| Cost guard | $10/month spend limit in Anthropic Console. Expected well under $1/month at 3 photos/day on Haiku 5.5 |

## Logging

### Input methods
- **Photo** (primary) + optional text hint, e.g. "less rice, no gravy".
- **Barcode** → Open Food Facts lookup. If missing or incomplete → prompt to photograph the nutrition label → Claude reads it. Result saved to a personal product table so the next scan is instant. Optional: contribute back to OFF.
- **Free text** — fallback when photo/barcode don't help.

### Estimation pipeline
1. Claude identifies each item on the plate (multi-dish: e.g. economy rice → rice, sweet & sour pork, cabbage, egg) with a portion estimate.
2. App code (not the prompt) matches each item name against the **SG FoodID dish table**. Match → use HPB nutrition values scaled by portion. No match → use Claude's own macro estimate.
   - The table is *not* embedded in the prompt (would multiply cost).
   - A match requires a `pg_trgm` similarity of at least **0.7** against the dish name or an alias (amended after final review; was 0.45, which matched unrelated dishes).
3. Result goes to the confirm screen.

### Confirm screen
- Itemised list; each item editable/removable; items can be added.
- Portion via quick multiplier (½×, 1×, 1½×, 2×) or exact grams.
- Meal type auto-set from time of day (breakfast / lunch / dinner / snack), editable.
- One-tap "looks right" to save.

### Offline
Photo is queued locally; estimated when back online; notification prompts confirmation.

## Targets
- TDEE: Mifflin-St Jeor × activity multiplier, from height, weight, age, sex, activity level.
- Goal: lose / maintain / gain + rate (e.g. 0.5 kg/week).
- Protein ~1.8 g/kg body weight; remainder split carbs/fat.
- Weight logged (~weekly); targets auto-recalculate on each new weight.

## Diary
- Photo timeline / browsable history per day with totals.
- One-tap re-log from recent/frequent meals.
- Text search over history ("when did I last eat laksa?").
- Reminders only when a meal window passes with nothing logged; logging streak.
- Per-meal notes: optional quick taps (hunger before/after 1–5, mood, location) + free text.
- Weekly trends: weight over time, average intake vs target.

## Phasing

| Phase | Scope |
|---|---|
| **v1** | Google sign-in, photo + free-text logging, confirm/edit screen, history with saved photos, SG FoodID dish table, calculated targets, weight log, daily totals |
| **v2** | Barcode + label-photo fallback, personal product table, one-tap re-log, reminders + streak, notes |
| **v3** | Search, weekly trends, offline queue |

Out of scope: importing MyFitnessPal history.

## Data sources & licences

- **SG FoodID** (Health Promotion Board) — https://www.hpb.gov.sg/healthy-living/food-and-beverage/sgfoodid/. Free, perpetual, commercial use allowed; requires a conspicuous attribution notice linking the terms and no implied HPB endorsement. **No API; download format unverified** — verify first. If extraction is impractical, the dish table slips to v1.5 and Claude-only estimates cover v1.
- **Open Food Facts** — ~12.7k SG products, ~57% with complete nutrition. Free, no key; ODbL (attribution + share-alike on the database); send a custom User-Agent.
- Rejected: FatSecret (SG data only on paid Premier tier), Nutritionix (no free tier), Edamam (paid, SG coverage unknown).

## Privacy note
Meal and label photos are sent to Anthropic's API for analysis. Attribution for HPB and OFF lives on an About screen.
