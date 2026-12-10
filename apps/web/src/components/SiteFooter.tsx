/** Подвал по прототипу: название, ссылки на документы и контакты, правообладатель. */
export function SiteFooter() {
  const link = { color: "#c9b9a3" } as const;
  return (
    <footer style={{ background: "#15263b", color: "#c9b9a3", fontSize: "14px" }}>
      <div style={{ maxWidth: "1240px", margin: "0 auto", padding: "32px 24px", display: "flex", flexWrap: "wrap", gap: "24px", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontFamily: "var(--font-monomakh), serif", fontSize: "24px", color: "#f3e9d8" }}>Царь Гвидон</span>
        <span>
          <a href="/legal/offer-client" style={link}>
            Оферта
          </a>
          {" · "}
          <a href="/legal/privacy" style={link}>
            Политика персональных данных
          </a>
          {" · "}
          <a href="/legal/consent" style={link}>
            Согласие на обработку данных
          </a>
          {" · "}
          <a href="/kontakty" style={link}>
            Контакты
          </a>
        </span>
        <span>© 2026 ООО «Царь Гвидон»</span>
      </div>
    </footer>
  );
}
