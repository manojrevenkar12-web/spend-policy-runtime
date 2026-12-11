import { useCallback, useState } from "react";
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { PaymentsScreen } from "./features/payments/PaymentsScreen";
import { PrecheckScreen } from "./features/precheck/PrecheckScreen";
import { ErrorView, Skeleton } from "./shared/States";
import { color, font, space, weight } from "./shared/theme";
import type { EmployeeData } from "./shared/types";
import { useData } from "./shared/useData";

/** The employee's view: check a payment before paying, and see why one was declined. */
export async function loadMe(): Promise<EmployeeData> {
  const api = process.env.EXPO_PUBLIC_API_URL;
  if (!api) return (await import("../public/data/employee.json")).default as EmployeeData; // demo data from the study
  const r = await fetch(`${api}/v1/me`);
  if (!r.ok) throw new Error(`The server answered ${r.status}`);
  return r.json();
}

type Tab = "check" | "payments";

export default function App({ load = loadMe }: { load?: () => Promise<EmployeeData> }) {
  const stable = useCallback(load, [load]);
  const me = useData(stable);
  const [tab, setTab] = useState<Tab>("check");
  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={s.content}>
        {me.state === "loading" && <Skeleton rows={5} label="Loading your card rules" />}
        {me.state === "error" && <ErrorView title="Your card rules did not load" detail={`${me.message}. Check your connection.`} onRetry={me.retry} />}
        {me.state === "ready" && (
          <View style={s.stack}>
            <Text style={s.hello}>Hi {me.data.name}</Text>
            <View accessibilityRole="tablist" style={s.tabs}>
              {(["check", "payments"] as Tab[]).map((t) => (
                <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabOn]}>
                  <Text style={[s.tabText, tab === t && s.tabTextOn]}>{t === "check" ? "Check a payment" : "My payments"}</Text>
                </Pressable>
              ))}
            </View>
            {tab === "check" ? <PrecheckScreen me={me.data} /> : <PaymentsScreen payments={me.data.payments} />}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { padding: space.xl, gap: space.xl },
  stack: { gap: space.xl },
  hello: { fontSize: font.body, color: color.inkSoft },
  tabs: { flexDirection: "row", gap: space.sm },
  tab: { paddingVertical: space.sm, paddingHorizontal: space.lg, borderRadius: 999, borderWidth: 1, borderColor: color.line },
  tabOn: { backgroundColor: color.ink, borderColor: color.ink },
  tabText: { fontSize: font.small, color: color.ink, fontWeight: weight.semibold },
  tabTextOn: { color: color.card },
});
