import { useCallback, useEffect, useState } from "react";

export type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; data: T };

/** Loading, error with retry, and data: every screen goes through this. */
export function useData<T>(load: () => Promise<T>): Load<T> & { retry: () => void } {
  const [s, set] = useState<Load<T>>({ state: "loading" });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    set({ state: "loading" });
    load().then((data) => live && set({ state: "ready", data })).catch((e: Error) => live && set({ state: "error", message: e.message }));
    return () => { live = false; };
  }, [load, n]);
  const retry = useCallback(() => setN((x) => x + 1), []);
  return { ...s, retry };
}
