import "@fontsource/public-sans/400.css";
import "@fontsource/public-sans/600.css";
import "@fontsource/public-sans/800.css";
import "./globals.css";
import type { Metadata } from "next";
import { cssVariables } from "@/shared/tokens";

export const metadata: Metadata = {
  title: "spend-policy-runtime",
  description: "From a written expense policy to card rules that are tested before they decide a single payment.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head><style>{cssVariables()}</style></head>
      <body>{children}</body>
    </html>
  );
}
