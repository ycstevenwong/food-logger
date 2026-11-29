import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useGate } from '../../lib/gate';
import { color, font } from '../../ui/theme';

export default function TabsLayout() {
  const { onboarded } = useGate();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: color.porcelain },
        tabBarActiveTintColor: color.pandan,
        tabBarInactiveTintColor: color.muted,
        tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 12 },
        tabBarStyle: { backgroundColor: color.surface, borderTopColor: color.marble },
      }}
    >
      <Tabs.Protected guard={onboarded}>
        <Tabs.Screen
          name="today"
          options={{
            title: 'Today',
            tabBarIcon: ({ color: c, size }) => <MaterialCommunityIcons name="silverware-fork-knife" color={c as string} size={size} />,
          }}
        />
      </Tabs.Protected>
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color: c, size }) => <MaterialCommunityIcons name="account-circle-outline" color={c as string} size={size} />,
        }}
      />
    </Tabs>
  );
}
