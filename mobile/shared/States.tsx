import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, font, radius, space, weight } from "./theme";

export function Skeleton({ rows = 4, label }: { rows?: number; label: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={s.box}>
      {Array.from({ length: rows }, (_, i) => <View key={i} style={[s.bar, { width: `${92 - i * 14}%` }]} />)}
    </View>
  );
}

export function ErrorView({ title, detail, onRetry }: { title: string; detail?: string; onRetry: () => void }) {
  return (
    <View accessibilityRole="alert" style={[s.box, s.card, s.errorEdge]}>
      <Text style={s.title}>{title}</Text>
      {detail ? <Text style={s.detail}>{detail}</Text> : null}
      <Pressable accessibilityRole="button" onPress={onRetry} style={s.button}><Text style={s.buttonText}>Try again</Text></Pressable>
    </View>
  );
}

export function EmptyView({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={[s.box, s.card]}>
      <Text style={s.title}>{title}</Text>
      {detail ? <Text style={s.detail}>{detail}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: { gap: space.md, padding: space.lg },
  bar: { height: space.md, borderRadius: radius.sm, backgroundColor: color.line },
  card: { backgroundColor: color.card, borderRadius: radius.md, borderWidth: 1, borderColor: color.line },
  errorEdge: { borderLeftWidth: space.xs, borderLeftColor: color.wrong },
  title: { fontSize: font.body, fontWeight: weight.semibold, color: color.ink },
  detail: { fontSize: font.small, color: color.inkSoft },
  button: { alignSelf: "flex-start", backgroundColor: color.ink, paddingVertical: space.sm, paddingHorizontal: space.lg, borderRadius: radius.sm },
  buttonText: { color: color.card, fontWeight: weight.semibold },
});
