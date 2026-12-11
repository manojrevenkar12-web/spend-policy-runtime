"use client";
import { PolicyReview } from "@/features/policy/PolicyReview";
import { ResultsSection } from "@/features/results/ResultsSection";
import styles from "./page.module.css";

export default function Page() {
  return (
    <main className={styles.page}>
      <header className={styles.intro}>
        <h1 className={styles.title}>A written policy, turned into card rules that were checked before they decide a payment.</h1>
        <p className={styles.lead}>
          Each clause on the left is what the finance team wrote. On the right is what it became: the rules the authoriser enforces, and who
          caught each drafting mistake on the way.
        </p>
      </header>
      <PolicyReview />
      <ResultsSection />
    </main>
  );
}
