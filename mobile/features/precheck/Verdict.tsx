import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, StyleSheet, Text, View } from "react-native";
import type { Verdict as V } from "../../../src/policy/evaluate";
import { color, font, motion, radius, space, weight } from "../../shared/theme";

/** The answer, with the policy's own words when the answer is no. Rises in once, because it is the thing that changed. */
export function Verdict({ verdict, clauses }: { verdict: V; clauses: { id: string; text: string }[] }) {
  const appear = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    appear.setValue(0);
    AccessibilityInfo.isReduceMotionEnabled?.().then((reduce) => {
      if (reduce) appear.setValue(1);
      else Animated.timing(appear, { toValue: 1, duration: motion.standard, useNativeDriver: true }).start();
    }).catch(() => appear.setValue(1));
  }, [verdict, appear]);
  const ok = verdict.outcome === "approve";
  return (
    <Animated.View accessibilityLiveRegion="polite" testID="verdict"
      style={[s.card, ok ? s.ok : s.no, { opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [motion.rise, 0] }) }] }]}>
      <Text style={[s.head, { color: ok ? color.lead : color.wrong }]}>{ok ? "Yes, this is within policy" : "No, this would be declined"}</Text>
      {ok && verdict.receipt ? <Text style={s.note}>Keep the receipt: the policy asks for one at this amount.</Text> : null}
      {verdict.reasons.map((r) => (
        <View key={r.ruleId} style={s.reason}>
          <Text style={s.reasonText}>{r.text.replace(/^\w/, (c) => c.toUpperCase())}.</Text>
          <Text style={s.quote}>“{clauses.find((c) => c.id === r.clause)?.text}”</Text>
        </View>
      ))}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: radius.md, padding: space.lg, gap: space.sm, borderWidth: 1 },
  ok: { backgroundColor: color.leadSoft, borderColor: color.leadSoft },
  no: { backgroundColor: color.wrongSoft, borderColor: color.wrongSoft },
  head: { fontSize: font.lead, fontWeight: weight.heavy },
  note: { fontSize: font.small, color: color.note },
  reason: { gap: space.xs },
  reasonText: { fontSize: font.body, color: color.ink },
  quote: { fontSize: font.small, color: color.inkSoft, fontStyle: "italic" },
});
