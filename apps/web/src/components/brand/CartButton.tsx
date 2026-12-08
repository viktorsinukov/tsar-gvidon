"use client";

import { useEffect, useState, type CSSProperties } from "react";

/** Корзина — последнее незавершённое оформление: ссылка и сколько бань в нём (хранится в браузере клиента). */
export const CART_KEY = "gv-cart";

export interface SavedCart {
  href: string;
  count: number;
}

export function readCart(): SavedCart | null {
  try {
    const v = JSON.parse(localStorage.getItem(CART_KEY) ?? "null") as SavedCart | null;
    return v && typeof v.href === "string" && v.href.startsWith("/checkout?") ? v : null;
  } catch {
    return null;
  }
}

/** Значок корзины в шапке: ведёт к оформлению с выбранными банями, пустая — к поиску. */
export function CartButton({ style }: { style: CSSProperties }) {
  const [cart, setCart] = useState<SavedCart | null>(null);
  useEffect(() => {
    setCart(readCart());
    const on = () => setCart(readCart());
    window.addEventListener("storage", on);
    window.addEventListener("gv-cart", on);
    return () => {
      window.removeEventListener("storage", on);
      window.removeEventListener("gv-cart", on);
    };
  }, []);
  return (
    <a href={cart?.href ?? "/search"} aria-label={cart ? `Корзина: ${cart.count} ${cart.count === 1 ? "баня" : cart.count < 5 ? "бани" : "бань"}` : "Корзина пуста — найти баню"} title="Корзина" data-testid="header-cart" style={style}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6.2" />
        <circle cx="10" cy="20" r="1.4" />
        <circle cx="17" cy="20" r="1.4" />
      </svg>
      {cart && cart.count > 0 && (
        <span data-testid="header-cart-count" style={{ position: "absolute", top: "-4px", right: "-4px", minWidth: "18px", height: "18px", padding: "0 4px", borderRadius: "9px", background: "#15263b", color: "#f3e9d8", border: "1.5px solid #c9962f", font: "800 11px/15px var(--font-manrope)", textAlign: "center" }}>
          {cart.count}
        </span>
      )}
    </a>
  );
}

/** Запоминает текущее оформление как корзину (ставится на странице оформления). */
export function RememberCart({ count }: { count: number }) {
  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify({ href: `${location.pathname}${location.search}`.replace(/&step=\d/, ""), count }));
      window.dispatchEvent(new Event("gv-cart"));
    } catch {
      /* браузер без хранилища — корзина просто не запомнится */
    }
  }, [count]);
  return null;
}

/** Очищает корзину после оформленного заказа. */
export function ClearCart() {
  useEffect(() => {
    try {
      localStorage.removeItem(CART_KEY);
      window.dispatchEvent(new Event("gv-cart"));
    } catch {
      /* нет хранилища */
    }
  }, []);
  return null;
}
