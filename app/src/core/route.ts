export type Route = '/sign-in' | '/not-allowed' | '/(tabs)/profile' | '/(tabs)/today';

export function decideRoute(s: {
  session: unknown | null;
  allowed: boolean;
  hasProfile: boolean;
  hasWeight: boolean;
}): Route {
  if (!s.session) return '/sign-in';
  if (!s.allowed) return '/not-allowed';
  if (!s.hasProfile || !s.hasWeight) return '/(tabs)/profile';
  return '/(tabs)/today';
}
