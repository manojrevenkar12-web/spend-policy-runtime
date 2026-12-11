/** Small SVG charts for the README: one hue, the proposed design in ink, values written next to the bars. */
const INK = "#16202a", SOFT = "#5a6470", LEAD = "#0f5c4d", BASE = "#b7c4c0", BG = "#ffffff", GRID = "#e2e7e5";
const FONT = "font-family='Inter, Helvetica, Arial, sans-serif'";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function hbars(rows: [string, number, boolean][], title: string, fmt: (v: number) => string, width = 760): string {
  const vmax = Math.max(...rows.map((r) => r[1]), 1e-9), lw = 330, top = 46, h = 22, gap = 10, plot = width - lw - 110;
  const height = top + rows.length * (h + gap) + 10;
  const out = [`<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}' ${FONT}>`,
    `<rect width='100%' height='100%' fill='${BG}'/>`, `<text x='16' y='28' font-size='16' font-weight='700' fill='${INK}'>${esc(title)}</text>`];
  rows.forEach(([label, v, lead], i) => {
    const y = top + i * (h + gap), w = Math.max((plot * v) / vmax, 2);
    out.push(`<text x='${lw - 10}' y='${y + 15}' font-size='13' text-anchor='end' fill='${lead ? INK : SOFT}' font-weight='${lead ? 700 : 400}'>${esc(label)}</text>`);
    out.push(`<path d='M${lw},${y} h${Math.max(w - 4, 0)} a4,4 0 0 1 4,4 v${h - 8} a4,4 0 0 1 -4,4 h-${Math.max(w - 4, 0)} z' fill='${lead ? LEAD : BASE}'/>`);
    out.push(`<text x='${lw + w + 8}' y='${y + 15}' font-size='13' fill='${INK}'>${esc(fmt(v))}</text>`);
  });
  return out.join("\n") + "\n</svg>\n";
}

/** Steps of a funnel: how many drafting mistakes are left after each gate. */
export function steps(rows: [string, number][], title: string, width = 760): string {
  const vmax = Math.max(...rows.map((r) => r[1]), 1), left = 60, top = 50, ph = 170, bw = 120, gap = (width - left * 2 - bw * rows.length) / Math.max(rows.length - 1, 1);
  const height = top + ph + 60;
  const out = [`<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}' ${FONT}>`,
    `<rect width='100%' height='100%' fill='${BG}'/>`, `<text x='16' y='28' font-size='16' font-weight='700' fill='${INK}'>${esc(title)}</text>`,
    `<line x1='${left - 10}' x2='${width - left + 10}' y1='${top + ph}' y2='${top + ph}' stroke='${GRID}'/>`];
  rows.forEach(([label, v], i) => {
    const x = left + i * (bw + gap), hh = Math.max((ph * v) / vmax, 2), lead = i === rows.length - 1;
    out.push(`<path d='M${x},${top + ph} v-${hh - 4} a4,4 0 0 1 4,-4 h${bw - 8} a4,4 0 0 1 4,4 v${hh - 4} z' fill='${lead ? LEAD : BASE}'/>`);
    out.push(`<text x='${x + bw / 2}' y='${top + ph - hh - 8}' font-size='14' font-weight='700' text-anchor='middle' fill='${INK}'>${v}</text>`);
    out.push(`<text x='${x + bw / 2}' y='${top + ph + 20}' font-size='12' text-anchor='middle' fill='${SOFT}'>${esc(label)}</text>`);
  });
  return out.join("\n") + "\n</svg>\n";
}
