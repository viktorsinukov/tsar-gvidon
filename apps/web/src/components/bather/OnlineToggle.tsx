"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/components/ui";

/** «На линии · принимаю заявки» в колонке кабинета банщика. */
export function OnlineToggle({ onLine, area }: { onLine: boolean; area: string }) {
  const router = useRouter();
  const [on, setOn] = useState(onLine);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "4px", padding: "8px 14px" }}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="На линии · принимаю заявки"
        onClick={async () => {
          const r = await api("/api/bather/profile", "PATCH", { onLine: !on });
          if (r.ok) {
            setOn(!on);
            router.refresh();
          }
        }}
        style={{ display: "flex", alignItems: "center", gap: "8px", border: 0, padding: 0, background: "transparent", color: on ? "#7fd18b" : "#c9b9a3", font: "700 14px var(--font-manrope)", cursor: "pointer", textAlign: "left" }}
      >
        <span style={{ width: "10px", height: "10px", borderRadius: "50%", background: on ? "#3fbf55" : "#6f6a64" }} />
        {on ? "На линии · принимаю заявки" : "Не на линии · заявки не приходят"}
      </button>
      <span style={{ fontSize: "12px", color: "#c9b9a3" }}>{area}</span>
    </div>
  );
}
