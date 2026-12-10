"use client";
import { createContext, ReactNode, useCallback, useContext, useRef, useState } from "react";
import { sfx } from "@/lib/sfx";

type Show = (msg: string, icon?: ReactNode) => void;
const Ctx = createContext<Show>(() => {});
export const useIsland = () => useContext(Ctx);

/* A Dynamic Island that pops out of the top of the browser for toasts. */
export function IslandProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<{ msg: string; icon: ReactNode; n: number } | null>(null);
  const [open, setOpen] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback<Show>((msg, icon = "✦") => {
    clearTimeout(t.current);
    setS((p) => ({ msg, icon, n: (p?.n || 0) + 1 }));
    setOpen(true);
    sfx.haptic();
    t.current = setTimeout(() => setOpen(false), 2200);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      <div className={"island" + (open ? " open" : "")} role="status" aria-live="polite">
        {s && (
          <span className="isl-in" key={s.n}>
            <span className="isl-ico">{s.icon}</span>
            <span className="isl-txt">{s.msg}</span>
          </span>
        )}
      </div>
    </Ctx.Provider>
  );
}
