/** Tokens for the employee app. Screens use these names, never raw values. */
export const color = {
  bg: "#f3f6f5", card: "#ffffff", ink: "#16202a", inkSoft: "#56616c", line: "#d5ddda",
  lead: "#0f5c4d", leadSoft: "#dcebe6", wrong: "#a62b1f", wrongSoft: "#f9e4e1", note: "#7a4b00", noteSoft: "#f6ead4",
} as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 4, md: 8, pill: 999 } as const;
export const font = { small: 13, body: 16, lead: 18, title: 28, amount: 40 } as const;
export const weight = { regular: "400", semibold: "600", heavy: "800" } as const;
export const motion = { quick: 160, standard: 260, rise: 10 } as const;
