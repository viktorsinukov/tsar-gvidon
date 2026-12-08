"use client";

import type { SelectHTMLAttributes } from "react";

/** Выпадающий список, который сразу отправляет свою форму (сортировка в выдаче). */
export function AutoSubmitSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
