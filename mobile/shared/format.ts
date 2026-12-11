export const eur = (cents: number) => `€${(cents / 100).toFixed(2)}`;
export const words = (s: string) => s.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
export const COUNTRY: Record<string, string> = { DE: "Germany", GB: "UK", FR: "France", ES: "Spain", BG: "Bulgaria", US: "US" };
export function parseAmount(text: string): number | null {
  const t = text.replace(",", ".").replace(/[^\d.]/g, "");
  if (!t || Number.isNaN(Number(t))) return null;
  const cents = Math.round(Number(t) * 100);
  return cents > 0 ? cents : null;
}
