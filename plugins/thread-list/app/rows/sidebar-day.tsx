import { createContext, useEffect, useState, type ReactNode } from "react";
export const SidebarDay = createContext(new Date());
export const AutomationRows = createContext(false);
export function SidebarDayProvider({ children }: { children: ReactNode }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const current = new Date();
      setNow((previous) =>
        previous.toDateString() === current.toDateString() ? previous : current,
      );
      const midnight = new Date(current);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, midnight.getTime() - current.getTime());
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return <SidebarDay.Provider value={now}>{children}</SidebarDay.Provider>;
}
