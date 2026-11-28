# SG FoodID dish extract

`dishes.csv` is a snapshot of dishes from SG FoodID (Health Promotion Board, Singapore; successor to FOCOS), used to seed the `sg_dishes` table via `scripts/build-sg-seed.ts` (writes `supabase/seed.sql`).

- Tool: https://pphtpc.hpb.gov.sg/web/sgfoodid/tools/food-search
- Info: https://www.hpb.gov.sg/healthy-living/food-and-beverage/sgfoodid/
- Terms of use: https://file.go.gov.sg/termsofuse-hpbsgfoodid.pdf (section 10: royalty-free, commercial use and redistribution allowed with attribution and no implied endorsement).
- Attribution: "Nutrition data from SG FoodID, Health Promotion Board, Singapore." Not endorsed by HPB.

## How the data was obtained

There is no official public API or bulk download. The site is a React SPA whose backend is a JSON API, found by reading the JS bundles (`/web/sgfoodid/env/__ENV.js` gives `REACT_APP_API_BASE_URL`):

- Base: `https://pphtpc.hpb.gov.sg/bff/v1/food-portal`
- `GET /foods/groups` - category tree
- `GET /foods?foodGroupId=<id>&pageNumber=<n>` (also `searchText`, `foodSubGroupId`) - 25 items per page. A call with no filter returns an empty list.
- `GET /foods/details/<crId>` - details: `defaultWeight` (g), `baseFoodNutrients` (per 100 g edible portion), `calculatedFoodNutrients` (per default serving)

The API is rate limited (`x-ratelimit-limit: 60` per 60 s). The extract used a plain `food-logger-personal/0.1` User-Agent, one request at a time, 1.3 s apart (~1,200 requests total). Re-run it politely and sparingly.

Selection: all items in the dish categories (rice, noodle/pasta, bread, batter and grain based dishes; chicken, pork, beef, mutton, duck, fish, seafood, egg, soy, vegetable, legume based dishes), Local ethnic snacks, Soup desserts, Set meals, plus local coffee/tea/malted/soy/cereal drinks (kopi, teh, milo etc.). 1,051 rows.

## Column semantics and conversions

- `kcal_100g`, `protein_100g`, `carbs_100g`, `fat_100g`: SG FoodID `baseFoodNutrients` (energy, protein, carbohydrate, fat), which are already per 100 g edible portion. No conversion was needed.
- `serving_g`: SG FoodID `defaultWeight` (the default portion, e.g. "1 plate = 346g"). Per-serving kcal = `serving_g * kcal_100g / 100` is slightly above SG FoodID's own per-serving figure for items with edible portion below 100% (bones, herbs), since `defaultWeight` includes the inedible part.
- SG FoodID reports "Trace" (below detection limit) as `-1` in the API. Trace protein, carbs or fat is stored as 0. No row has trace energy.
- `source_ref`: SG FoodID `crId`; record URL pattern `https://pphtpc.hpb.gov.sg/web/sgfoodid/tools/food-search/details/<crId>`.
- `aliases`: `|`-separated. The official name and its lowercase form come from SG FoodID. Common/Singlish variants (e.g. "chicken rice", "ckt", "wanton mee", "economy rice") were added by hand for popular dishes; the parenthesis-free form is added to only one variant per dish so a bare name like "bak chor mee" resolves to a single default row.
