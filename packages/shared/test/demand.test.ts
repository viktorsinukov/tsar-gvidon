import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDemand, citiesInZone, nearestCity } from "../src/analytics/demand";

test("ближайший город и города в зоне доставки", () => {
  assert.equal(nearestCity({ lat: 55.92, lng: 36.865 })?.name, "Истра");
  assert.equal(nearestCity({ lat: 60, lng: 100 }), null);
  const zone = citiesInZone({ lat: 55.9167, lng: 36.86 }, 30);
  assert.ok(zone.includes("istra"));
  assert.ok(zone.includes("zvenigorod"));
  assert.ok(!zone.includes("kazan"));
});

test("спрос по датам: свои города, пустые поиски, горячие и свободные дни", () => {
  const dates = ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];
  const r = buildDemand(
    [
      { wanted: "2026-12-12", city: "istra", searches: 9, empty: 4 },
      { wanted: "2026-12-12", city: "zvenigorod", searches: 3, empty: 1 },
      { wanted: "2026-12-10", city: "istra", searches: 1, empty: 0 },
      { wanted: "2026-12-12", city: "kazan", searches: 50, empty: 50 },
    ],
    ["istra", "zvenigorod"],
    dates,
    new Set(["2026-12-10"]),
  );
  assert.deepEqual(r.totals, { searches: 13, empty: 5 });
  const d12 = r.days.find((d) => d.date === "2026-12-12")!;
  assert.deepEqual(d12, { date: "2026-12-12", searches: 12, empty: 5, free: true, hot: true });
  assert.equal(r.days[0]!.free, false);
  assert.equal(r.days[0]!.hot, false);
  assert.deepEqual(r.byCity.map((c) => c.city), ["istra", "zvenigorod"]);
});
