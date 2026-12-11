import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { evaluate } from "../../../src/policy/evaluate";
import type { Category, Country } from "../../../src/policy/dsl";
import { COUNTRY, parseAmount, words } from "../../shared/format";
import { color, font, radius, space, weight } from "../../shared/theme";
import type { EmployeeData } from "../../shared/types";
import { Verdict } from "./Verdict";

const CATS: Category[] = ["meals", "hotel", "ground_transport", "air", "software", "training", "client_entertainment", "office_supplies", "fuel"];
const COUNTRIES: Country[] = ["DE", "GB", "FR", "ES", "BG", "US"];

/** "Can I spend this?" answered on the phone with the same rules the card authoriser enforces. */
export function PrecheckScreen({ me, weekday = new Date().getDay() === 0 ? 6 : new Date().getDay() - 1 }: { me: EmployeeData; weekday?: number }) {
  const [category, setCategory] = useState<Category>("meals");
  const [country, setCountry] = useState<Country>("DE");
  const [amount, setAmount] = useState("");
  const [approved, setApproved] = useState(false);
  const cents = parseAmount(amount);
  const verdict = useMemo(() => (cents ? evaluate(me.rules, { amountCents: cents, category, country, role: me.role, weekday, preApproved: approved }) : null),
    [cents, category, country, me, weekday, approved]);
  return (
    <View style={s.wrap}>
      <Text style={s.title}>Can I spend this?</Text>
      <View style={s.amountRow}>
        <Text style={s.currency}>€</Text>
        <TextInput accessibilityLabel="Amount in euros" placeholder="0.00" placeholderTextColor={color.line} keyboardType="decimal-pad"
          value={amount} onChangeText={setAmount} style={s.amount} />
      </View>
      {amount !== "" && !cents ? <Text style={s.hint}>Enter an amount, for example 42.50.</Text> : null}
      <Chips label="What for" values={CATS} value={category} onChange={setCategory} show={words} />
      <Chips label="Where" values={COUNTRIES} value={country} onChange={setCountry} show={(c) => COUNTRY[c] ?? c} />
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: approved }} onPress={() => setApproved((x) => !x)} style={s.toggle}>
        <View style={[s.box, approved && s.boxOn]} />
        <Text style={s.toggleText}>I have an approved request for this</Text>
      </Pressable>
      {verdict ? <Verdict verdict={verdict} clauses={me.clauses} /> : <Text style={s.hint}>Type an amount to see the answer before you pay.</Text>}
    </View>
  );
}

function Chips<T extends string>({ label, values, value, onChange, show }: { label: string; values: T[]; value: T; onChange: (v: T) => void; show: (v: T) => string }) {
  return (
    <View style={s.group} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={s.label}>{label}</Text>
      <View style={s.chips}>
        {values.map((v) => (
          <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: v === value }} onPress={() => onChange(v)} style={[s.chip, v === value && s.chipOn]}>
            <Text style={[s.chipText, v === value && s.chipTextOn]}>{show(v)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: space.lg },
  title: { fontSize: font.title, fontWeight: weight.heavy, color: color.ink },
  amountRow: { flexDirection: "row", alignItems: "baseline", gap: space.sm, borderBottomWidth: 2, borderBottomColor: color.ink, paddingBottom: space.xs },
  currency: { fontSize: font.amount, color: color.inkSoft, fontWeight: weight.semibold },
  amount: { flex: 1, minWidth: 0, fontSize: font.amount, fontWeight: weight.heavy, color: color.ink },
  hint: { fontSize: font.small, color: color.inkSoft },
  group: { gap: space.sm },
  label: { fontSize: font.small, color: color.inkSoft },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  chip: { paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: color.line, backgroundColor: color.card },
  chipOn: { backgroundColor: color.ink, borderColor: color.ink },
  chipText: { fontSize: font.small, color: color.ink },
  chipTextOn: { color: color.card, fontWeight: weight.semibold },
  toggle: { flexDirection: "row", alignItems: "center", gap: space.sm },
  box: { width: space.lg + space.xs, height: space.lg + space.xs, borderRadius: radius.sm, borderWidth: 2, borderColor: color.ink },
  boxOn: { backgroundColor: color.lead, borderColor: color.lead },
  toggleText: { fontSize: font.body, color: color.ink },
});
