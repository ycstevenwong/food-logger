import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { color, font, size, space, text } from '../ui/theme';

const TERMS_URL = 'https://file.go.gov.sg/termsofuse-hpbsgfoodid.pdf';

export default function About() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} onPress={() => router.back()} style={styles.back}>
          <MaterialCommunityIcons name="arrow-left" size={26} color={color.ink} />
        </Pressable>
        <Text accessibilityRole="header" style={text.title}>About</Text>
        <Text style={styles.body}>Nutrition data for local dishes from SG FoodID, Health Promotion Board.</Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="SG FoodID terms of use"
          onPress={() => Linking.openURL(TERMS_URL)}
        >
          <Text style={styles.link}>SG FoodID terms of use</Text>
        </Pressable>
        <Text style={styles.body}>The Health Promotion Board does not endorse this app.</Text>
        <Text style={styles.body}>Privacy: meal photos are sent to Anthropic for analysis.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.porcelain },
  container: { padding: space.lg, gap: space.lg },
  back: { width: 44, height: 44, marginLeft: -space.sm, alignItems: 'center', justifyContent: 'center' },
  body: { ...text.body, fontSize: size.md, lineHeight: 26 },
  link: { fontFamily: font.semibold, fontSize: size.md, color: color.pandan, textDecorationLine: 'underline' },
});
