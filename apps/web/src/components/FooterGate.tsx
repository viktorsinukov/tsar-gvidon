"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const CABINETS = ["/account", "/owner", "/driver", "/master", "/admin", "/checkout"];

/** Подвал сайта не показываем в кабинетах и при оформлении — там свой каркас по прототипам. */
export function FooterGate({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "/";
  return CABINETS.some((p) => path === p || path.startsWith(`${p}/`)) ? null : <>{children}</>;
}
