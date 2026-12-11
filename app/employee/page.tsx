"use client";
import App from "@/mobile/App";
import styles from "./employee.module.css";

/** The React Native employee app, previewed in the browser at phone width. */
export default function EmployeePreview() {
  return (
    <main className={styles.stage}>
      <div className={styles.phone}><App /></div>
      <p className={styles.caption}>The employee app (React Native), rendered here through react-native-web. On a phone it runs with Expo from <code>mobile/</code>.</p>
    </main>
  );
}
