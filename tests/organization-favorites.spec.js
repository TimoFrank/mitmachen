import { expect, test } from "@playwright/test";
import { gotoAuthenticated, installAppTestSession, writeAppTestStorage } from "./helpers/app-test-session.js";
import { createProtectedBackendFixture } from "./helpers/protected-backend-fixture.js";

const APP = "/frontend/app/versorgungs-kompass.html";
const FAVORITES_FIXTURE_SCRIPT = `
  window.VERSORGUNGS_COMPASS_CONTACTS = [
    { id: "favorite-contact-1", name: "Anna Adler", organizationId: "favorite-org-1", organization: "MVZ Nord", category: "Praxis", city: "Berlin", state: "Berlin", status: "active" },
    { id: "favorite-contact-2", name: "Boris Brandt", organizationId: "favorite-org-2", organization: "Klinik Mitte", category: "Krankenhaus", city: "Berlin", state: "Berlin", status: "active" },
    { id: "favorite-contact-3", name: "Carla Conrad", organizationId: "favorite-org-3", organization: "Apotheke West", category: "Apotheke", city: "Potsdam", state: "Brandenburg", status: "active" }
  ];
  window.VERSORGUNGS_COMPASS_DEMO_DATA = {
    organizations: [
      { id: "favorite-org-1", name: "MVZ Nord", sector: "Praxis", city: "Berlin", state: "Berlin", status: "active" },
      { id: "favorite-org-2", name: "Klinik Mitte", sector: "Krankenhaus", city: "Berlin", state: "Berlin", status: "active" },
      { id: "favorite-org-3", name: "Apotheke West", sector: "Apotheke", city: "Potsdam", state: "Brandenburg", status: "active" }
    ],
    userSettings: {
      defaultViewType: "organizations",
      tableDensity: "comfortable",
      theme: "system",
      fontScale: 1,
      pageSize: 20,
      preferences: {
        favoriteContactIds: ["favorite-contact-1"],
        favoriteOrganizationIds: ["favorite-org-1", "favorite-org-2"],
        onboarding: {
          version: 1,
          profileCompletedAt: "2026-07-19T12:00:00.000Z",
          tourSkippedAt: "2026-07-19T12:00:00.000Z"
        }
      }
    }
  };
`;

function favoriteFixture(role = "viewer") {
  return createProtectedBackendFixture({ role, fixtureScript: FAVORITES_FIXTURE_SCRIPT });
}

function organizationStar(page, id) {
  return page.locator(`#organization-list [data-favorite-organization="${id}"]`);
}

test("Organisationsfavoriten sind auch für Viewer persönlich gespeichert und öffnen kein Profil", async ({ page }) => {
  const backendFixture = favoriteFixture();
  await gotoAuthenticated(page, `${APP}#organizations`, { role: "viewer", backendFixture });

  await expect(page.locator("#organization-list-switcher")).toBeVisible();
  await expect(page.locator("#favorite-organization-count")).toHaveText("2");
  await expect(organizationStar(page, "favorite-org-1")).toHaveAttribute("aria-pressed", "true");
  await expect(organizationStar(page, "favorite-org-3")).toHaveAttribute("aria-pressed", "false");

  await organizationStar(page, "favorite-org-3").click();
  await expect(page.locator('[data-view-panel="organizations"]')).toBeVisible();
  await expect(page.locator("#organization-profile-page")).toBeHidden();
  await expect(page.locator("#detail-drawer")).not.toHaveClass(/is-open/);
  await expect.poll(() => backendFixture.userSettings.preferences.favoriteOrganizationIds).toEqual([
    "favorite-org-1", "favorite-org-2", "favorite-org-3"
  ]);
  expect(backendFixture.userSettings.preferences.favoriteContactIds).toEqual(["favorite-contact-1"]);

  await page.locator('[data-organization-list-mode="favorites"]').click();
  await expect(page.locator("#organization-list [data-organization-id]")).toHaveCount(3);
  await organizationStar(page, "favorite-org-2").click();
  await expect(page.locator('#organization-list [data-organization-id="favorite-org-2"]')).toHaveCount(0);
  await expect.poll(() => backendFixture.userSettings.preferences.favoriteOrganizationIds).toEqual([
    "favorite-org-1", "favorite-org-3"
  ]);

  await page.reload();
  await page.locator('[data-organization-list-mode="favorites"]').click();
  await expect(page.locator("#organization-list [data-organization-id]")).toHaveCount(2);
  await expect(organizationStar(page, "favorite-org-1")).toHaveAttribute("aria-pressed", "true");
  await expect(organizationStar(page, "favorite-org-3")).toHaveAttribute("aria-pressed", "true");
  const browserStorage = await page.evaluate(() => JSON.stringify(Object.entries(window.localStorage)));
  expect(browserStorage).not.toContain("favoriteOrganizationIds");
  expect(browserStorage).not.toContain("favoriteContactIds");
});

test("Gespeicherte Organisationsansichten stellen den Favoritenfilter wieder her", async ({ page }) => {
  const backendFixture = favoriteFixture();
  backendFixture.savedViews = [{
    id: "favorite-organization-view",
    name: "Meine Organisationen",
    scope: "private",
    viewType: "organizations",
    filters: { favoriteOrganizationsOnly: true },
    searchQuery: "",
    sortKey: "updated_at",
    sortDirection: "desc",
    pageSize: 20,
    isDefault: false
  }];
  await gotoAuthenticated(page, `${APP}#organizations`, { role: "viewer", backendFixture });

  await page.locator("#contact-saved-views-button").click();
  await page.locator('#contact-saved-views-menu [data-apply-saved-view="favorite-organization-view"]').click();
  await expect(page.locator('[data-organization-list-mode="favorites"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#organization-list [data-organization-id]")).toHaveCount(2);
  await expect(organizationStar(page, "favorite-org-1")).toBeVisible();
  await expect(organizationStar(page, "favorite-org-2")).toBeVisible();
  expect(backendFixture.savedViews[0].filters).toEqual({ favoriteOrganizationsOnly: true });
});

test("Eine Organisationsansicht aus der Kontaktliste übernimmt Suchbegriff und Owner gemeinsam", async ({ page }) => {
  const backendFixture = favoriteFixture("admin");
  const owner = backendFixture.currentProfileId;
  backendFixture.contacts[0].ownerIds = [owner];
  backendFixture.contacts[0].ownerId = owner;
  backendFixture.savedViews = [{
    id: "organization-owner-view", name: "MVZ im Team", scope: "private",
    viewType: "organizations", filters: { owners: [owner] }, searchQuery: "MVZ Nord"
  }];
  await gotoAuthenticated(page, APP + "#contacts", { role: "admin", backendFixture });
  await page.locator("#contact-saved-views-button").click();
  await page.locator('#contact-saved-views-menu [data-apply-saved-view="organization-owner-view"]').click();
  await expect(page.locator("#organization-list-switcher")).toBeVisible();
  await expect(page.locator("#search")).toHaveValue("MVZ Nord");
  await expect(page.locator("#view-select-label")).toHaveText("Owner 1");
  await expect(page.locator("#organization-list .row")).toHaveCount(1);
});

test("Nach Entfernen des letzten Organisationsfavoriten bleibt Alle erreichbar", async ({ page }) => {
  const backendFixture = favoriteFixture();
  backendFixture.userSettings.preferences.favoriteOrganizationIds = ["favorite-org-1"];
  await gotoAuthenticated(page, `${APP}#organizations`, { role: "viewer", backendFixture });

  await page.locator('[data-organization-list-mode="favorites"]').click();
  await organizationStar(page, "favorite-org-1").click();
  await expect(page.locator("#favorite-organization-count")).toHaveText("0");
  await expect(page.locator("#organization-list [data-organization-id]")).toHaveCount(0);
  await expect(page.locator("#organization-list")).toContainText(/Favoriten/);
  await page.locator('[data-organization-list-mode="all"]').click();
  await expect(page.locator("#organization-list [data-organization-id]")).toHaveCount(3);
});

test("Ein API-Fehler setzt den Organisationsstern zurück und erhält Kontaktfavoriten", async ({ page }) => {
  const backendFixture = favoriteFixture();
  backendFixture.userSettings.preferences.favoriteOrganizationIds = [];
  await gotoAuthenticated(page, `${APP}#organizations`, { role: "viewer", backendFixture });
  await page.route("**/api/user-settings", async (route) => {
    if (route.request().method() === "PUT") {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Synthetischer Speicherfehler" }) });
      return;
    }
    await route.fallback();
  });

  await organizationStar(page, "favorite-org-3").click();
  await expect(organizationStar(page, "favorite-org-3")).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#favorite-organization-count")).toHaveText("0");
  await expect(page.locator("#global-status")).toContainText(/nicht gespeichert/);
  expect(backendFixture.userSettings.preferences.favoriteContactIds).toEqual(["favorite-contact-1"]);
  expect(backendFixture.userSettings.preferences.favoriteOrganizationIds).toEqual([]);
});

test("Kontakt- und Organisationsfavoriten überschreiben sich bei laufender Speicherung nicht", async ({ page }) => {
  const backendFixture = favoriteFixture();
  await gotoAuthenticated(page, `${APP}#organizations`, { role: "viewer", backendFixture });
  let releaseWrite;
  let pendingWrite;
  const writeStarted = new Promise((resolve) => { pendingWrite = resolve; });
  const release = new Promise((resolve) => { releaseWrite = resolve; });
  let writes = 0;
  await page.route("**/api/user-settings", async (route) => {
    if (route.request().method() === "PUT" && writes++ === 0) {
      pendingWrite();
      await release;
    }
    await route.fallback();
  });

  try {
    await organizationStar(page, "favorite-org-3").click();
    await writeStarted;
    await page.goto(`${APP}#contacts`);
    const contactStar = page.locator('[data-id="favorite-contact-3"] [data-favorite-contact]');
    await expect(contactStar).toBeDisabled();
    releaseWrite();
    await expect(contactStar).toBeEnabled();
    await contactStar.click();
    await expect.poll(() => backendFixture.userSettings.preferences.favoriteContactIds).toEqual([
      "favorite-contact-1", "favorite-contact-3"
    ]);
    expect(backendFixture.userSettings.preferences.favoriteOrganizationIds).toEqual([
      "favorite-org-1", "favorite-org-2", "favorite-org-3"
    ]);
  } finally {
    releaseWrite();
  }
});

test("Ein früher Kontaktstern wartet auf persönliche Einstellungen und erhält Organisationsfavoriten", async ({ page }) => {
  const backendFixture = favoriteFixture();
  backendFixture.profiles.find((profile) => profile.id === backendFixture.currentProfileId).created_at = "2026-01-01T12:00:00.000Z";
  await installAppTestSession(page, { role: "viewer", backendFixture });
  let releaseSettings;
  const settingsGate = new Promise((resolve) => { releaseSettings = resolve; });
  await page.route("**/api/user-settings", async (route) => {
    if (route.request().method() === "GET") await settingsGate;
    await route.fallback();
  });
  try {
    await writeAppTestStorage(page);
    await page.goto(`${APP}#contacts`);
    const contactStar = page.locator('[data-id="favorite-contact-3"] [data-favorite-contact]');
    await expect(contactStar).toBeVisible();
    await contactStar.click();
    await expect(contactStar).toBeDisabled();
    await expect(contactStar).toHaveAttribute("aria-pressed", "false");
    releaseSettings();
    await expect(contactStar).toBeEnabled();
    await expect(contactStar).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => backendFixture.userSettings.preferences.favoriteContactIds).toEqual([
      "favorite-contact-1", "favorite-contact-3"
    ]);
    expect(backendFixture.userSettings.preferences.favoriteOrganizationIds).toEqual(["favorite-org-1", "favorite-org-2"]);
  } finally {
    releaseSettings();
  }
});

test("Verschiedene Nutzerkontexte übernehmen keine fremden Organisationsfavoriten", async ({ page, browser }) => {
  const viewerFixture = favoriteFixture("viewer");
  await gotoAuthenticated(page, `${APP}#organizations`, { role: "viewer", backendFixture: viewerFixture });
  await expect(page.locator("#favorite-organization-count")).toHaveText("2");

  const editorFixture = favoriteFixture("editor");
  editorFixture.userSettings.preferences.favoriteOrganizationIds = [];
  const editorContext = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    viewport: page.viewportSize(),
    timezoneId: "Europe/Berlin"
  });
  try {
    const editorPage = await editorContext.newPage();
    await gotoAuthenticated(editorPage, `${APP}#organizations`, { role: "editor", backendFixture: editorFixture });
    await expect(editorPage.locator("#favorite-organization-count")).toHaveText("0");
    await expect(organizationStar(editorPage, "favorite-org-1")).toHaveAttribute("aria-pressed", "false");
    await organizationStar(editorPage, "favorite-org-3").click();
    await expect.poll(() => editorFixture.userSettings.preferences.favoriteOrganizationIds).toEqual(["favorite-org-3"]);
    expect(viewerFixture.userSettings.preferences.favoriteOrganizationIds).toEqual(["favorite-org-1", "favorite-org-2"]);
    await expect(organizationStar(page, "favorite-org-3")).toHaveAttribute("aria-pressed", "false");
  } finally {
    await editorContext.close();
  }
});

test("Organisationsleiste hält die Tabelle bei Auswahl und Vorschau stabil und synchronisiert die Spaltenfilter", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "Die Tabellenansicht wird auf Desktop und Laptop geprüft.");
  const fixture = favoriteFixture("admin");
  fixture.organizations[0].website = "https://mvz-nord.example";
  await gotoAuthenticated(page, APP + "#organizations", { role: "admin", backendFixture: fixture });
  const toolbar = page.locator("#organization-table-toolbar");
  const table = page.locator("#organizations-table-head");
  const rows = page.locator("#organization-list .row");
  for (const width of [1280, 1920]) {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 1080 });
    await expect(toolbar.locator("#results-count")).toHaveText("3 Organisationen");
    const before = await table.boundingBox();
    const geometry = await toolbar.evaluate(element => {
      const ids = ["#organization-list-switcher", "#results-count", "#filter-panel-button", "#view-select-button", "#columns-button"];
      return ids.map(id => {
        const box = element.querySelector(id).getBoundingClientRect();
        return { center: box.top + box.height / 2, left: box.left, right: box.right };
      });
    });
    expect(Math.max(...geometry.map(item => item.center)) - Math.min(...geometry.map(item => item.center))).toBeLessThanOrEqual(2);
    for (let i = 1; i < geometry.length; i++) expect(geometry[i].left).toBeGreaterThan(geometry[i-1].right);
    const stars = await rows.locator(".favorite-star").evaluateAll(elements => elements.map(el => el.getBoundingClientRect().right));
    expect(Math.max(...stars) - Math.min(...stars)).toBeLessThan(2);
    await expect(rows.locator(".organization-list-logo img")).toHaveCount(0);
    await table.getByRole("checkbox").check();
    await expect(toolbar.locator("#contextual-bulk-toolbar")).toContainText("3 Organisationen ausgewählt");
    expect((await table.boundingBox()).y).toBe(before.y);
    await toolbar.getByRole("button", { name: "Auswahl aufheben" }).click();
    await rows.first().locator(".organization-name-button").click();
    await expect(page.locator("#detail-drawer")).toHaveClass(/is-open/);
    expect((await table.boundingBox()).y).toBe(before.y);
    await page.keyboard.press("Escape");
    await expect(page.locator("#detail-drawer")).not.toHaveClass(/is-open/);
  }
  await table.getByRole("button", { name: "Sektor in Spalte filtern" }).click();
  const menu = page.locator("#header-filter-organizations-sector");
  await menu.getByRole("button", { name: "Apotheke", exact: true }).click();
  await menu.getByRole("button", { name: "Praxis", exact: true }).click();
  await expect(rows).toHaveCount(2);
  await toolbar.locator("#filter-panel-button").click();
  const panel = toolbar.locator("#filter-panel");
  await expect(panel.getByRole("checkbox", { name: "Apotheke" })).toBeChecked();
  await expect(panel.getByRole("checkbox", { name: "Praxis" })).toBeChecked();
  await panel.locator('[data-contact-filter-category="organizationCity"]').click();
  await panel.getByRole("checkbox", { name: "Potsdam" }).check();
  await panel.locator(".filter-panel-apply").click();
  await expect(rows).toHaveCount(1);
  await expect(toolbar.locator("#results-count")).toHaveText("1 von 3 Organisationen");
});
