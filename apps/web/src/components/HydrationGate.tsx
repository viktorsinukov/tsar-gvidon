"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const noSubscribe = () => () => {};

/** true после того, как React подключился к странице (до этого обработчики форм не работают). */
export function useHydrated(): boolean {
  // На сервере и при гидратации — false, после подключения React — true
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

/**
 * Поля и кнопки формы недоступны, пока страница не готова: иначе быстрый ввод и нажатие
 * до подключения React отправляют форму браузером — страница перезагружается и ввод теряется.
 * Отключённый fieldset отключает и кнопку отправки, поэтому Enter тоже ничего не отправит.
 */
export function HydrationGate({ children, disabled = false }: { children: ReactNode; disabled?: boolean }) {
  const hydrated = useHydrated();
  return (
    <fieldset disabled={!hydrated || disabled} data-hydrated={hydrated ? "true" : "false"} className="contents">
      {children}
    </fieldset>
  );
}
