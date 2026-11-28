import { Linking, Pressable, ScrollView, StyleSheet, Text } from 'react-native';

const TERMS_URL = 'https://file.go.gov.sg/termsofuse-hpbsgfoodid.pdf';

export default function About() {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>About</Text>
      <Text>Nutrition data for local dishes from SG FoodID, Health Promotion Board.</Text>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="SG FoodID terms of use"
        onPress={() => Linking.openURL(TERMS_URL)}
      >
        <Text style={styles.link}>SG FoodID terms of use</Text>
      </Pressable>
      <Text>The Health Promotion Board does not endorse this app.</Text>
      <Text>Privacy: meal photos are sent to Anthropic for analysis.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  title: { fontSize: 22, fontWeight: '600' },
  link: { color: '#208AEF', textDecorationLine: 'underline' },
});
