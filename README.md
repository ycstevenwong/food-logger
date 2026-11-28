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
