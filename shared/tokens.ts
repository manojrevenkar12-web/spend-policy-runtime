// Design tokens. Components read them as CSS variables; no colour, size or duration is written anywhere else.
export const color = {
  canvas: "#f3f6f5",
  paper: "#ffffff",
  ink: "#16202a",
  inkSoft: "#56616c",
  line: "#d5ddda",
  lead: "#0f5c4d", // policy that is in force
  leadSoft: "#dcebe6",
  model: "#3d4f9e", // fixed by the model
  modelSoft: "#e3e7f6",
  person: "#7a4b00", // needed a person
  personSoft: "#f6ead4",
  wrong: "#a62b1f", wrongSoft: "#f9e4e1",
  good: "#1d6b45", goodSoft: "#e1f0e8",
} as const;

export const space = { 1: "4px", 2: "8px", 3: "12px", 4: "16px", 5: "24px", 6: "32px", 7: "56px" } as const;
export const radius = { sm: "3px", md: "6px" } as const;
export const type = { small: "13px", body: "15px", lead: "19px", h2: "24px", h1: "46px", measure: "66ch" } as const;
export const motionTokens = { quick: 0.16, standard: 0.26, easeOut: [0.2, 0, 0, 1] as const, easeIn: [0.4, 0, 1, 1] as const, stampStagger: 0.07 };

export function cssVariables(): string {
  const v = [
    ...Object.entries(color).map(([k, x]) => `--c-${k}:${x}`),
    ...Object.entries(space).map(([k, x]) => `--sp-${k}:${x}`),
    ...Object.entries(radius).map(([k, x]) => `--r-${k}:${x}`),
    ...Object.entries(type).map(([k, x]) => `--t-${k}:${x}`),
  ];
  return `:root{${v.join(";")}}`;
}
