import { expect, test } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/app-test-session.js";
import { createProtectedBackendFixture } from "./helpers/protected-backend-fixture.js";

const contacts = "/frontend/app/versorgungs-kompass.html#contacts";

test("Kontakterfassung verwirft einen Entwurf erst nach Bestätigung und lässt leere Formulare direkt schließen", async ({ page }, testInfo) => {
  const nativePrompts = [];
  page.on("dialog", async dialog => {
    nativePrompts.push(dialog.message());
    await dialog.dismiss();
  });
  await gotoAuthenticated(page, contacts, { role: "editor" });
  const create = page.locator("#new-contact-button");
  const drawer = page.locator("#editor-drawer");
  const prompt = page.locator("#contact-discard-dialog");
  await create.click();
  await expect(page.locator("#field-name")).toBeFocused();
  await page.locator("#editor-close").click();
  await expect(drawer).not.toHaveClass(/is-open/);
  await expect(create).toBeFocused();

  await create.click();
  await page.locator("#field-name").fill("Beispielkontakt");
  await page.keyboard.press("Escape");
  await expect(prompt).toBeVisible();
  await expect(page.locator("#contact-discard-keep")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(prompt).toBeHidden();
  await expect(page.locator("#field-name")).toHaveValue("Beispielkontakt");

  if (!testInfo.project.name.includes("mobile")) {
    await page.locator("#editor-overlay").click({ position: { x: 10, y: 150 } });
    await expect(prompt).toBeVisible();
    await page.locator("#contact-discard-keep").click();
    await expect(prompt).toBeHidden();
    await page.locator("#editor-cancel").click();
  } else {
    await page.locator("#editor-close").click();
  }
  await expect(prompt).toBeVisible();
  await page.locator("#contact-discard-confirm").click();
  await expect(drawer).not.toHaveClass(/is-open/);
  await create.click();
  await expect(page.locator("#field-name")).toHaveValue("");
  expect(nativePrompts).toEqual([]);
});

test("Kontaktfilter scrollt die Werteliste bis zum Ende und hält die Tabellenseite an ihrer Position", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "Das Mausrad wird am Desktop geprüft.");
  const states = [
    "Baden-Württemberg", "Bayern", "Berlin", "Brandenburg", "Bremen", "Hamburg", "Hessen",
    "Mecklenburg-Vorpommern", "Niedersachsen", "Nordrhein-Westfalen", "Rheinland-Pfalz",
    "Saarland", "Sachsen", "Sachsen-Anhalt", "Schleswig-Holstein", "Thüringen"
  ];
  const records = states.map((state, index) => ({
    id: `filter-state-${index}`, name: `Beispielkontakt ${index}`, state, category: "Praxis", status: "active"
  }));
  await gotoAuthenticated(page, contacts, {
    role: "editor", backendFixtureScript: `window.VERSORGUNGS_COMPASS_CONTACTS = ${JSON.stringify(records)};`
  });
  await page.locator("#filter-panel-button").click();
  await page.locator('[data-contact-filter-category="state"]').click();
  const list = page.locator('#filter-panel [data-filter-field="state"]');
  await expect(list.locator(".filter-choice")).toHaveCount(states.length);
  const outerScroll = () => list.evaluate(element => {
    const offsets = [];
    for (let parent = element.parentElement; parent; parent = parent.parentElement) offsets.push(parent.scrollTop);
    return offsets;
  });
  await list.hover();
  const before = await outerScroll();
  await page.mouse.wheel(0, 1000);
  await expect.poll(() => list.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await expect(list.getByText("Thüringen", { exact: true })).toBeInViewport();
  await page.mouse.wheel(0, 650);
  await expect.poll(outerScroll).toEqual(before);
});

test("Gespeicherte Kontaktansicht ohne Owner stellt den älteren Datenstand wieder her", async ({ page }) => {
  const backendFixture = createProtectedBackendFixture({ role: "editor" });
  backendFixture.savedViews = [{
    id: "unassigned-contacts", name: "Kontakte ohne Owner", viewType: "contacts", scope: "private",
    filters: { ownerIds: ["unassigned"] }
  }];
  await gotoAuthenticated(page, contacts, { role: "editor", backendFixture });
  await page.locator("#contact-saved-views-button").click();
  const item = page.locator('#contact-saved-views-menu [data-apply-saved-view="unassigned-contacts"]');
  await expect(item).toContainText("Kontakte, 1 Filter");
  await item.click();
  await page.locator("#view-select-button").click();
  await expect(page.locator('#view-select-menu [data-standard-view="unowned"]')).toHaveAttribute("aria-pressed", "true");
});

test("Persönliche Kontaktansicht speichert Auswahl und Sortierung und lässt sich im Menü löschen", async ({ page }, testInfo) => {
  const backendFixture = createProtectedBackendFixture({ role: "admin" });
  await gotoAuthenticated(page, contacts, { role: "admin", backendFixture });
  const views = page.locator("#contact-saved-views-button");
  const menu = page.locator("#contact-saved-views-menu");
  const query = backendFixture.contacts[0].name;
  const viewName = "Priorisierte Ansprechpartner";
  const sortByName = page.locator('#contacts-table-head [data-contact-sort="name"]');
  const desktop = !testInfo.project.name.includes("mobile");
  if (desktop) await sortByName.click();
  await page.locator("#search").fill(query);
  await views.click();
  await menu.getByRole("button", { name: "Aktuelle Ansicht speichern" }).click();
  await menu.locator("#saved-view-name").fill(viewName);
  await menu.locator("#saved-view-submit").click();
  await expect(menu.locator("#saved-view-feedback")).toContainText("gespeichert");
  await expect.poll(() => backendFixture.savedViews.find(view => view.name === viewName)?.searchQuery).toBe(query);
  await page.reload();
  await views.click();
  await menu.locator("[data-apply-saved-view]").filter({ hasText: viewName }).click();
  await expect(page.locator("#search")).toHaveValue(query);
  if (desktop) await expect(sortByName).toHaveAttribute("aria-sort", "descending");
  await views.click();
  await menu.getByRole("button", { name: viewName + " löschen" }).click();
  await expect(menu.locator("#saved-view-delete-question")).toContainText(viewName);
  await menu.locator("#saved-view-cancel").click();
  await expect(menu.locator("[data-apply-saved-view]").filter({ hasText: viewName })).toHaveCount(1);
  await menu.getByRole("button", { name: viewName + " löschen" }).click();
  await menu.locator("#saved-view-submit").click();
  await expect(menu.locator("#saved-view-feedback")).toContainText("gelöscht");
  expect(backendFixture.savedViews.some(view => view.name === viewName)).toBe(false);
});

test("Kontakttabelle bewahrt eigene Spalten und teilt Mehrfachfilter zwischen Spaltenkopf und Filtermenü", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "Die Tabellenköpfe sind am Desktop sichtbar.");
  await gotoAuthenticated(page, contacts, {
    role: "admin",
    backendFixtureScript: `window.VERSORGUNGS_COMPASS_CONTACTS = [
      { id: "a", name: "Anna Beispiel", city: "Berlin", state: "Berlin", location: "Berlin, Berlin", category: "Praxis", status: "active" },
      { id: "b", name: "Boris Beispiel", city: "Köln", state: "Nordrhein-Westfalen", category: "Krankenhaus", status: "active" },
      { id: "c", name: "Clara Beispiel", city: "Bonn", state: "Nordrhein-Westfalen", category: "Apotheke", status: "active" }
    ];`
  });
  const cols = page.locator("#columns-menu");
  await page.locator("#columns-button").click();
  for (const key of ["specialty", "location"]) {
    await expect(cols.locator(`[data-column-toggle="${key}"]`)).not.toBeChecked();
    await cols.locator(`[data-column-toggle="${key}"]`).check();
  }
  await cols.locator("#contact-columns-close").click();
  await expect(page.locator("#columns-button")).toBeFocused();
  await page.reload();
  await expect(page.locator('#contacts-table-head .cell--specialty')).toBeVisible();
  await expect(page.locator('#contact-list [data-id="a"] .cell--location')).toHaveText("Berlin");
  await page.locator('#contacts-table-head [data-header-filter-key="category"][data-header-filter-button]').click();
  const sector = page.locator("#header-filter-contacts-category");
  for (const value of ["Praxis", "Krankenhaus"]) {
    await sector.locator(`[data-header-filter-value="${value}"]`).click();
  }
  await expect(sector.locator('[aria-pressed="true"]')).toHaveCount(2);
  await expect(page.locator("#contact-list .row")).toHaveCount(2);
  await page.locator("#filter-panel-button").click();
  const selected = page.locator("#category-filter-select input:checked");
  await expect(selected).toHaveCount(2);
  await selected.first().uncheck();
  await page.locator("#filter-panel-apply").click();
  await expect(page.locator("#contact-list .row")).toHaveCount(1);
  await page.locator('#contacts-table-head [data-header-filter-key="category"][data-header-filter-button]').click();
  await expect(sector.locator('[aria-pressed="true"]')).toHaveCount(1);
});
