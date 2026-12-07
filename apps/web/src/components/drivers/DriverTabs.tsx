/** Вкладки раздела «Профиль и транспорт» (прототипы 8.1 и 8.2). */
export function DriverTabs({ on }: { on: "profile" | "vehicles" }) {
  const tabs = [
    { id: "profile", href: "/driver/profile", label: "Документы, база, реквизиты" },
    { id: "vehicles", href: "/driver/vehicles", label: "Транспорт: авто и прицеп" },
  ];
  return (
    <nav style={{ display: "flex", flexWrap: "wrap", gap: "8px" }} aria-label="Профиль и транспорт">
      {tabs.map((t) => (
        <a key={t.id} href={t.href} className={t.id === on ? "pill navy" : "pill"} style={{ textDecoration: "none", color: t.id === on ? "#f3e9d8" : "#15263b" }} aria-current={t.id === on ? "page" : undefined}>
          {t.label}
        </a>
      ))}
    </nav>
  );
}
