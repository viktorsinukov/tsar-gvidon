"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Где шапка своя: главная (шапка поверх иллюстрации), кабинеты (каркас по прототипам), открытка-подарок. */
const OWN = ["/account", "/owner", "/driver", "/master", "/admin", "/podarok"];

/** Единая шапка сайта во всех остальных разделах — одна и та же, как на главной. */
export function HeaderGate({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "/";
  if (path === "/" || OWN.some((p) => path === p || path.startsWith(`${p}/`))) return null;
  return <>{children}</>;
}
