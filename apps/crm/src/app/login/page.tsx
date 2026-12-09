import { env } from "@/server/env";

export const dynamic = "force-dynamic";
export const metadata = { title: "Вход" };

/** Вход в CRM — только через админку: там SMS-код и код из приложения-аутентификатора. */
export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return (
    <div className="center" data-testid="crm-login">
      <h1>CRM «Царь Гвидон»</h1>
      {e === "no_access" ? (
        <p className="muted" role="alert">
          У вашей роли нет доступа к CRM. Обратитесь к администратору.
        </p>
      ) : e === "invalid" ? (
        <p className="muted" role="alert">
          Пропуск устарел или уже использован. Откройте CRM из админки ещё раз.
        </p>
      ) : (
        <p className="muted">Вход — через админку сайта: там подтверждаются телефон и код из приложения-аутентификатора.</p>
      )}
      <p>
        <a className="btn" href={`${env().ADMIN_ORIGIN}/admin`}>
          Перейти в админку
        </a>
      </p>
    </div>
  );
}
