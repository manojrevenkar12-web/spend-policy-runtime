import { StyleSheet, Text, View } from "react-native";
import { COUNTRY, eur, words } from "../../shared/format";
import { EmptyView } from "../../shared/States";
import { color, font, radius, space, weight } from "../../shared/theme";
import type { PaymentView } from "../../shared/types";

/** Recent card payments. A decline says why, in the words of the policy; a missing receipt says so. */
export function PaymentsScreen({ payments }: { payments: PaymentView[] }) {
  if (!payments.length) return <EmptyView title="No card payments yet" detail="Payments show here a few seconds after you use your card." />;
  return (
    <View style={s.list}>
      {payments.map((p) => (
        <View key={p.id} style={[s.row, p.outcome === "decline" && s.declined]} testID={`payment-${p.id}`}>
          <View style={s.top}>
            <Text style={s.what}>{words(p.category)}, {COUNTRY[p.country] ?? p.country}</Text>
            <Text style={[s.amount, p.outcome === "decline" && s.amountDeclined]}>{eur(p.amountCents)}</Text>
          </View>
          {p.outcome === "decline" ? (
            <View style={s.why}>
              <Text style={s.declinedText}>Declined: {p.reasons[0]?.text}</Text>
              {p.reasons[0]?.clauseText ? <Text style={s.quote}>Policy: “{p.reasons[0].clauseText}”</Text> : null}
            </View>
          ) : p.receipt ? <Text style={s.receipt}>Receipt needed</Text> : null}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  list: { backgroundColor: color.card, borderRadius: radius.md, borderWidth: 1, borderColor: color.line },
  row: { padding: space.lg, gap: space.xs, borderTopWidth: 1, borderTopColor: color.line },
  declined: { borderLeftWidth: space.xs, borderLeftColor: color.wrong },
  top: { flexDirection: "row", justifyContent: "space-between", gap: space.md },
  what: { fontSize: font.body, color: color.ink, flexShrink: 1 },
  amount: { fontSize: font.body, fontWeight: weight.semibold, color: color.ink },
  amountDeclined: { color: color.inkSoft, textDecorationLine: "line-through" },
  why: { gap: space.xs },
  declinedText: { fontSize: font.small, color: color.wrong, fontWeight: weight.semibold },
  quote: { fontSize: font.small, color: color.inkSoft, fontStyle: "italic" },
  receipt: { alignSelf: "flex-start", fontSize: font.small, color: color.note, backgroundColor: color.noteSoft, paddingHorizontal: space.sm, borderRadius: radius.sm },
});
