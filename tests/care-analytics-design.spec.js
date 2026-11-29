import { expect, test } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/app-test-session.js";
import { createProtectedBackendFixture } from "./helpers/protected-backend-fixture.js";

test("Auswertung zählt Sektoren und zeigt Stadtmotive sowie dokumentierte Bundesländer", async ({ page }) => {
  const fixture = createProtectedBackendFixture({ role: "admin" });
  const samples = fixture.contacts.slice(0, 3);
  fixture.contacts = samples.map((item, index) => ({
    ...item, category: index ? "Pflege" : "Praxis", state: index ? "" : "Berlin",
    location: index ? "14467 Potsdam" : "10115 Berlin", city: index ? "Potsdam" : "Berlin", status: "active"
  }));
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#analytics", { backendFixture: fixture });
  await expect(page.locator("#view-analytics .care-analytics-kpis")).toHaveCount(0);
  await expect(page.locator("#view-analytics #analytics-mode-actions")).toBeVisible();
  await expect(page.locator("#state-chart .chart-total-count")).toHaveText("3");
  await expect(page.getByRole("heading", { name: "Netzwerk im Überblick" })).toHaveCount(0);
  const ring = page.locator("#category-chart .category-donut");
  await expect(ring).toBeVisible();
  await expect(ring.locator("circle[stroke-dasharray]")).toHaveCount(2);
  await expect(ring.locator("text")).toHaveText(["2", "Sektoren"]);
  await expect(ring).toHaveAccessibleName("2 Sektoren mit 3 Kontakten");
  const cityRows = page.locator("#top-regions .city-rank-row");
  await expect(cityRows.locator(".city-rank-name")).toHaveText(["Potsdam", "Berlin"]);
  await expect(cityRows.last().locator(".city-icon-landmark")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(cityRows.last().locator("svg")).toHaveCSS("animation-name", "none");
  const topSector = page.locator("#category-chart .care-analytics-sector-row").first();
  await expect(topSector.locator(".metric-label")).toHaveText("Pflege");
  await expect(topSector.locator(".value-count-cell")).toHaveText("2");
  await expect(page.locator("#state-chart .state-name")).toHaveText(["Unbekannt", "Berlin"]);
  await expect(page.getByRole("tab", { name: "Auswertung" })).toHaveAttribute("aria-selected", "true");
});

test("Lesekonten erhalten auch bei direkter Navigation keine Auswertungsansicht", async ({ page }) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#analytics", { role: "viewer" });
  await expect(page.locator('[data-view-panel="contacts"]')).toBeVisible();
  await expect(page.locator('[data-view-panel="analytics"]')).toBeHidden();
  await expect(page.getByRole("tab", { name: "Datenqualität" })).toBeHidden();
});

test("Arbeitslisten laden Kontakte schrittweise und speichern die gewählte Organisation als Verknüpfung", async ({ page }) => {
  const fixture = createProtectedBackendFixture({ role: "admin" });
  fixture.contacts = fixture.contacts.slice(0, 13).map(item => ({ ...item, organization: "", organizationId: "", organization_id: "", status: "active" }));
  const target = fixture.organizations[0];
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#quality", { backendFixture: fixture });
  const card = page.locator('[data-care-card="missing-organization"]');
  await card.locator("[data-care-open]").click();
  const rows = card.locator(".care-queue-edit-row");
  await expect(rows).toHaveCount(10);
  const selector = rows.first().locator("[data-care-inline-field='organizationId']");
  const id = await selector.getAttribute("data-care-inline-contact");
  await selector.selectOption(target.id);
  await card.getByRole("button", { name: "Weitere 3 Kontakte anzeigen" }).click();
  await expect(rows).toHaveCount(13);
  await expect(selector).toHaveValue(target.id);
  await rows.first().locator("[data-care-inline-save]").click();
  await expect.poll(() => fixture.contacts.find(contact => contact.id === id)?.organizationId).toBe(target.id);
  expect(fixture.contacts.find(contact => contact.id === id)?.organization).toBe(target.name);
  await expect(card.locator(".care-queue-count")).toHaveText("12");
  await rows.first().locator("[data-care-contact]").click();
  await page.locator("[data-person-profile-back]:visible").click();
  await expect(card.locator("[data-care-open]")).toHaveAttribute("aria-expanded", "true");
});
