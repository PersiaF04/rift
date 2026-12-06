import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';

export default function App() {
  const dark = useColorScheme() === 'dark';
  return (
    <View style={[styles.root, { backgroundColor: dark ? '#121212' : '#f5f5f5' }]}>
      <Text accessibilityRole="header" style={{ color: dark ? '#f0f0f0' : '#141414' }}>
        RIFT
      </Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
