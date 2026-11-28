import { Link } from 'expo-router';
import { Text, View } from 'react-native';

// Placeholder; built in a later task.
export default function Today() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Text>Today's log</Text>
      <Link href="/log/capture" accessibilityLabel="Log a meal">
        <Text style={{ fontSize: 32 }}>+</Text>
      </Link>
    </View>
  );
}
