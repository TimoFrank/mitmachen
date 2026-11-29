import { test, expect } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/app-test-session.js";
import { createProtectedBackendFixture } from "./helpers/protected-backend-fixture.js";

test("Organisation im Drawer und Profil abschnittsweise bearbeiten", async ({ page }, testInfo) => {
  const fixture = createProtectedBackendFixture({ role: "admin" });
  const org = fixture.organizations[0];
  const other = fixture.contacts.find(contact => contact.organizationId !== org.id && contact.status !== "archived");
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#organizations", { backendFixture: fixture });
  await page.locator("#search").fill(org.name);
  await page.locator(`#organization-list [data-organization-id="${org.id}"]`).click();
  const profile = page.locator(testInfo.project.name.includes("mobile") ? "#organization-profile-body" : "#detail-drawer");
  await expect(profile.getByRole("tab")).toHaveCount(8);
  await expect(profile.getByRole("heading", { name: org.name, exact: true })).toBeVisible();

  await profile.getByRole("button", { name: "Stammdaten bearbeiten" }).click();
  await profile.locator('[data-detail-field="city"]').fill("Stadt im Entwurf");
  await profile.getByRole("button", { name: "Abbrechen" }).click();
  await expect(profile.locator("#organization-overview")).not.toContainText("Stadt im Entwurf");
  await expect(profile.locator("#organization-overview .contact-location-map")).toContainText(org.city);
  await expect(profile.locator("#organization-overview [data-basic-rows]")).not.toContainText("Bundesland");
  await expect(profile.locator("#organization-overview")).not.toContainText("Quelle öffnen");
  await expect(profile.getByRole("button", { name: "Primärsysteme bearbeiten" })).toHaveCount(0);
  await profile.getByRole("tab", { name: "Kontaktwege", exact: true }).click();
  await profile.getByRole("button", { name: "Kontaktwege bearbeiten" }).click();
  await profile.locator('[data-detail-field="phone"]').fill("+49 000 7777");
  await profile.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(profile.locator('#organization-contact a[href="tel:+49 000 7777"]')).toBeVisible();

  await profile.getByRole("tab", { name: "Überblick" }).click();
  await profile.getByRole("button", { name: "Stammdaten bearbeiten" }).click();
  await profile.locator('[data-primary-system-field="productName"]').first().fill("Geprüftes Primärsystem");
  await profile.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(profile.locator('[data-org-section="master"]')).toContainText("Geprüftes Primärsystem");

  await profile.locator('[data-participation-summary-target="hospitations"]').click();
  await expect(profile.getByRole("tab", { name: /^Hospitation/ })).toHaveAttribute("aria-selected", "true");
  await expect(profile.locator('[data-org-part-section="hospitation"]')).toBeVisible();
  await profile.getByRole("tab", { name: "Themen" }).click();
  await expect(profile.locator("#organization-themes")).toBeVisible();
  const topic = profile.locator("#organization-themes details").first();
  await topic.locator("summary").click();
  await expect(topic.locator("li").first()).toBeVisible();
  await profile.getByRole("tab", { name: "Notizen" }).click();
  await profile.getByRole("textbox", { name: "Gemeinsame Organisationsnotiz" }).fill("Gemeinsamer Testtermin im Januar");
  await profile.getByRole("button", { name: "Notiz speichern" }).click();
  await expect(profile.locator(".care-org-note-feedback")).toHaveText("Notiz gespeichert.");

  await expect(profile.getByRole("tab").nth(1)).toContainText("Ansprechpersonen");
  await profile.getByRole("tab", { name: /^Ansprechpersonen/ }).click();
  await expect(profile.locator("[data-open-org-contact]").first()).toHaveAttribute("target", "_blank");
  const firstOwnerRow = profile.locator(`[data-open-org-contact="${fixture.contacts[0].id}"] .care-org-contact-meta`);
  for (const owner of fixture.contacts[0].ownerIds) {
    const name = fixture.profiles.find(item => item.id === owner).display_name;
    expect((await firstOwnerRow.innerText()).split(name)).toHaveLength(2);
  }
  await profile.getByRole("button", { name: "Person zuordnen" }).click();
  await expect(profile.getByRole("button", { name: "Zuordnung speichern" })).toBeDisabled();
  await profile.getByLabel("Person suchen").fill(other.name);
  await profile.locator(`input[name="person"][value="${other.id}"]`).check();
  await profile.getByRole("button", { name: "Zuordnung speichern" }).click();
  await expect(profile.locator(`[data-open-org-contact="${other.id}"]`)).toBeVisible();
  await profile.getByRole("tab", { name: "Aktivitäten" }).click();
  await expect(profile.locator("[data-org-activities]")).not.toContainText("werden geladen");
  await expect(profile.locator("[data-org-activities] [role=alert]")).toHaveCount(0);
});

test("Organisationsprofil für Lesende bleibt ohne Schreibaktionen", async ({ page }) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#organization/care/demo-org-nordstadt", { role: "viewer" });
  const profile = page.locator("#organization-profile-body");
  await expect(profile.locator("#organization-overview")).toBeVisible();
  await expect(profile.getByRole("heading", { name: "Demo-MVZ Nordstadt", exact: true })).toBeVisible();
  await expect(profile.locator("[data-org-edit]")).toHaveCount(0);
  await profile.getByRole("tab", { name: /^Ansprechpersonen/ }).click();
  await expect(profile.getByRole("button", { name: "Person zuordnen" })).toHaveCount(0);
  await profile.getByRole("tab", { name: "Notizen" }).click();
  await expect(profile.locator("[data-org-note-composer]")).toHaveCount(0);
});

test("Stammdaten und Primärsystem nach Teilfehler gezielt erneut speichern", async ({ page }, testInfo) => {
  const fixture = createProtectedBackendFixture({ role: "admin" });
  const org = fixture.organizations[0];
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#organizations", { backendFixture: fixture });
  await page.locator("#search").fill(org.name);
  await page.locator(`#organization-list [data-organization-id="${org.id}"]`).click();
  const profile = page.locator(testInfo.project.name.includes("mobile") ? "#organization-profile-body" : "#detail-drawer");
  await profile.getByRole("button", { name: "Stammdaten bearbeiten" }).click();
  let masterUpdates = 0;
  page.on("request", request => {
    if (request.method() === "PATCH" && request.url().endsWith(`/api/organizations/${org.id}`)) masterUpdates++;
  });
  let failOnce = true;
  await page.route("**/api/organization-primary-systems/*", async route => {
    if (failOnce && route.request().method() === "PATCH") {
      failOnce = false;
      await route.fulfill({ status: 503, json: { error: "Vorübergehend nicht verfügbar" } });
    } else await route.fallback();
  });
  await profile.locator('[data-detail-field="city"]').fill("Teststadt");
  await profile.getByRole("textbox", { name: "Produkt", exact: true }).first().fill("Neues Praxissystem");
  const save = profile.getByRole("button", { name: "Speichern", exact: true });
  await save.click();
  await expect(profile.getByRole("alert")).toContainText("Ein Teil der Änderungen ist gespeichert");
  await save.click();
  await expect(profile.locator("#organization-overview .profile-map-facts")).toContainText("Teststadt");
  await expect(profile.locator("[data-basic-rows]")).toContainText("Neues Praxissystem");
  expect(masterUpdates).toBe(1);
});

test("Organisationsnotiz übersteht Reiterwechsel auch während des Speicherns", async ({ page }) => {
  const fixture = createProtectedBackendFixture({ role: "admin" });
  const org = fixture.organizations[0];
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#organization/care/" + org.id, { backendFixture: fixture });
  const profile = page.locator("#organization-profile-body");
  const notes = profile.getByRole("tab", { name: "Notizen" });
  const people = profile.getByRole("tab", { name: /^Ansprechpersonen/ });
  await notes.click();
  const input = profile.getByRole("textbox", { name: "Gemeinsame Organisationsnotiz" });
  await input.fill("Abstimmung zur Teilnahme");
  await people.click();
  await profile.getByRole("button", { name: "Person zuordnen" }).click();
  await notes.click();
  await expect(input).toHaveValue("Abstimmung zur Teilnahme");

  let resume;
  const pending = new Promise(resolve => { resume = resolve; });
  await page.route("**/api/organizations/" + org.id, async route => {
    if (route.request().method() === "PATCH") await pending;
    await route.fallback();
  });
  try {
    const request = page.waitForRequest(request => request.method() === "PATCH" && request.url().endsWith("/" + org.id));
    await profile.getByRole("button", { name: "Notiz speichern" }).click();
    await request;
    await people.click();
    await notes.click();
    await expect(input).not.toBeEditable();
  } finally {
    resume();
  }
  await expect(input).toBeEditable();
  await expect(input).toHaveValue("Abstimmung zur Teilnahme");
  await expect(profile.locator(".care-org-note-feedback")).toHaveText("Notiz gespeichert.");
});
