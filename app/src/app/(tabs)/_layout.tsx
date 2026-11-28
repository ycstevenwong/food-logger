import { Tabs } from 'expo-router';
import { useGate } from '../../lib/gate';

export default function TabsLayout() {
  const { onboarded } = useGate();
  return (
    <Tabs>
      <Tabs.Protected guard={onboarded}>
        <Tabs.Screen name="today" options={{ title: 'Today' }} />
      </Tabs.Protected>
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
