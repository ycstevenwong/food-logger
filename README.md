s# Food Logger

Personal Android food-logging app: Expo/React Native (TypeScript) client with a Supabase backend.

## Prerequisites

- Node.js 22+ and npm
- Docker Desktop (running) for the local Supabase stack
- The Supabase CLI and Deno are installed as root devDependencies; run `npm install` at the repo root and use `npx supabase ...`
- Android only; distribution is an EAS `preview` profile APK

## Dev commands

```sh
npm install                  # repo root: supabase CLI, deno
npx supabase start           # local stack; prints API URL and anon key
npx supabase stop
npm run test:scripts         # root script tests (node --test)

cd app
npm install
cp .env.example .env         # fill in EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY
npm test                     # Jest (TZ=Asia/Singapore)
npm run android              # start Expo for Android
```

Never commit `.env` files or `ANTHROPIC_API_KEY`; the latter lives only as a Supabase function secret.

## Google sign-in and allowlist

Google is the only sign-in path (the email provider is disabled) and needs a dev build, not Expo Go.

1. In Google Cloud, create a Web OAuth client and an Android OAuth client (package name + SHA-1 of your build keystore). Then enable the Google provider in Supabase (Auth > Providers) with the Web client ID/secret.
2. Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (the Web client ID) in `app/.env`.

   Local dev builds sign in against the **hosted** project: the local `supabase/config.jsonc` has no Google provider block, so Google sign-in cannot work against the local stack. Point `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` in `app/.env` at the hosted project when testing sign-in on a device. The local stack is for the SQL and function test suites.
3. Build and run the dev client: `cd app && npx expo run:android`.
4. Allow your account (emails must be lowercase), e.g. in the Supabase SQL editor or `psql`:

   ```sql
   insert into allowed_users(email) values ('you@gmail.com');
   ```

Signed-in users not on the list see a "not allowed" screen with a sign-out button.

## Deploy runbook

Run these yourself; they need your Supabase, Google, Anthropic and Expo accounts. Do the local steps in "Google sign-in and allowlist" above for dev builds; this section covers the hosted setup. Run `npx supabase ...` from the repo root.

1. **Create the hosted project** in the Supabase dashboard. Note the project ref, URL and anon key (Settings > API).
2. **Link and push the schema.** `npx supabase link --project-ref <ref>` then `npx supabase db push --remote` (applies `supabase/migrations`; without `--remote` this CLI version pushes to the local stack). Check with `npx supabase migration list --remote`.
3. **Load the SG dish data (run once).** Run `supabase/seed.sql` against the remote database: paste it in the SQL editor, or `psql "<connection string>" -f supabase/seed.sql`. Without it, dish matching finds nothing. Run it only once: it is a plain insert, so running it again duplicates every dish.
4. **Google Cloud OAuth.** Create a Web client (its ID goes in Supabase and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`) and an Android client for package `com.foodlogger.personal`. Register the debug SHA-1 (dev builds) and the release SHA-1 (`npx eas-cli credentials -p android`, shown for the build keystore) on the Android client; a missing SHA-1 makes sign-in fail with a developer error.
5. **Auth providers (dashboard, Authentication > Providers).** Disable Email (local `config.jsonc` does not apply to hosted auth, so email sign-in stays open until you do this). Enable Google with the Web client ID and secret from step 4.
6. **Allow yourself.** In the SQL editor: `insert into allowed_users(email) values ('you@gmail.com');` The email must be lowercase.
7. **Deploy the estimate function.** `npx supabase functions deploy estimate`, then `npx supabase secrets set ANTHROPIC_API_KEY=<key>`. The key lives only as a function secret.
8. **Cap spend.** In the Anthropic Console, set a **$10/month** spend limit for the key's workspace. The per-user daily cap of 30 calls is enforced in the function, but this is the hard backstop.
9. **Verify auth is enforced.** Without a JWT the function must return 401:
   ```sh
   curl -i -X POST https://<ref>.supabase.co/functions/v1/estimate -H 'Content-Type: application/json' -d '{}'
   ```
10. **First real estimate (deferred from Task 6).** Sign in to a dev build, create a draft meal with a chicken-rice photo, then call the function with your own JWT. Get the JWT from a temporary `console.log((await supabase.auth.getSession()).data.session?.access_token)` in the app (remove it afterwards), then:
    ```sh
    curl -i -X POST https://<ref>.supabase.co/functions/v1/estimate \
      -H "Authorization: Bearer $JWT" -H "apikey: <anon key>" -H 'Content-Type: application/json' \
      -d '{"mealId":"<draft meal id>"}'
    ```
    The `mealId` must be a meal with a photo, owned by the JWT's user (its photo is stored at `<user id>/<meal id>.jpg`); anything else returns 404. Expect 200 with dishes and macros; this proves the model call and storage access work end to end.
11. **Build the APK.** `eas.json` holds no `EXPO_PUBLIC_*` values; the `preview` profile reads the EAS `preview` environment (and `development` reads `development`). Create the variables there once:
    ```sh
    cd app
    npx eas-cli login
    npx eas-cli env:create --environment preview --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co
    npx eas-cli env:create --environment preview --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <anon key>
    npx eas-cli env:create --environment preview --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value <web client id>
    npx eas-cli build -p android --profile preview
    ```
    Open the build URL on the phone and install the APK. For a dev client, create the same three variables with `--environment development` and build with `--profile development`.
12. **Phone check list.**
    - Sign in with Google; confirm the profile onboarding appears.
    - Photograph a real meal, confirm it, and see the totals on Today.
    - Log a text-only meal.
    - Turn on airplane mode, take a photo, and check that the retry keeps the meal.
    - Record any failure as an issue.
