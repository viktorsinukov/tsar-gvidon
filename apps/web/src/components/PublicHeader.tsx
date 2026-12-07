import { SiteMenu } from "./SiteMenu";

/** Шапка публичных страниц. */
export function PublicHeader() {
  return (
    <header className="bg-navy text-paper">
      <div className="mx-auto max-w-6xl px-6 py-3">
        <SiteMenu />
      </div>
    </header>
  );
}
