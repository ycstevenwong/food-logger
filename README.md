# Food Logger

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

1. In Google Cloud, create a Web OAuth client and an Android OAuth client (package name + SHA-1 of your build keystore). Enable the Google provider in Supabase (Auth > Providers) with the Web client ID/secret.
2. Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (the Web client ID) in `app/.env`.
3. Build and run the dev client: `cd app && npx expo run:android`.
4. Allow your account (emails must be lowercase), e.g. in the Supabase SQL editor or `psql`:

   ```sql
   insert into allowed_users(email) values ('you@gmail.com');
   ```

Signed-in users not on the list see a "not allowed" screen with a sign-out button.
