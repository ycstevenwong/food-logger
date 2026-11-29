import { Text } from 'react-native';
import { supabase } from '../lib/supabase';
import { Button, Centered } from '../ui/kit';
import { text } from '../ui/theme';

export default function NotAllowed() {
  return (
    <Centered>
      <Text accessibilityRole="header" style={[text.heading, { textAlign: 'center' }]}>
        This account is not on the allowlist for this app.
      </Text>
      <Text style={[text.meta, { textAlign: 'center' }]}>Sign out and use the Google account that was added.</Text>
      <Button label="Sign out" variant="secondary" onPress={() => supabase.auth.signOut()} />
    </Centered>
  );
}
