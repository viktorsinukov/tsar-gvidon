"use client";

import { useActionState } from "react";
import { revealPhoneAction } from "../../actions";

/** Полный номер — по нажатию; каждый показ записывается в журнал и историю контакта. */
export function RevealPhone({ contactId }: { contactId: string }) {
  const [state, action, pending] = useActionState(revealPhoneAction, {});
  if (state.phone) {
    return (
      <a href={`tel:${state.phone}`} className="mono" data-testid="contact-phone">
        {state.phone}
      </a>
    );
  }
  return (
    <form action={action} className="inline">
      <input type="hidden" name="contactId" value={contactId} />
      <button type="submit" className="btn small" disabled={pending} data-testid="reveal-phone">
        Показать телефон
      </button>
      {state.error && (
        <span className="error" role="alert">
          Нет доступа к номеру
        </span>
      )}
    </form>
  );
}
