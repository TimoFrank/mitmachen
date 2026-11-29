import { expect, test } from "@playwright/test";

const PAGES_APP = "/dist/pages/versorgungs-kompass.html";

test("Öffentliche Demo stellt alle Bestandskontakte vollständig grün und einladbar", async ({ page }) => {
  await page.goto(`${PAGES_APP}#contacts`);
  await expect(page.locator('[data-view-panel="contacts"]')).toBeVisible();

  const invitationCheck = await page.evaluate(async () => {
    const snapshot = window.VersorgungsCompassDemoApi?.snapshot();
    const contacts = snapshot?.contacts || [];
    const invalidContacts = contacts.filter((contact) => {
      const effectiveTime = new Date(contact.mitmachenConsentEffectiveAt || "").getTime();
      return contact.mitmachenConsentStatus !== "granted"
        || !["online_form", "email", "written"].includes(contact.mitmachenConsentSource)
        || !Number.isFinite(effectiveTime)
        || effectiveTime > Date.now()
        || !contact.mitmachenConsentTextVersion
        || !contact.mitmachenConsentRecordedBy;
    }).map((contact) => contact.id);
    const archivedContacts = contacts
      .filter((contact) => ["archived", "Archiviert"].includes(contact.status))
      .map((contact) => contact.id);
    const formatId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const createResponse = await window.fetch("/api/formats", {
      method: "POST",
      body: JSON.stringify({
        title: "Einladbarkeitsprüfung der öffentlichen Demo",
        status: "Planung",
        idempotencyKey: formatId
      })
    });
    const invitationResponse = await window.fetch(`/api/formats/${formatId}/participants/batch`, {
      method: "POST",
      body: JSON.stringify({
        items: contacts.map((contact) => ({
          contactId: contact.id,
          invitationStatus: "Eingeladen"
        }))
      })
    });
    return {
      invalidContacts,
      archivedContacts,
      createStatus: createResponse.status,
      invitationStatus: invitationResponse.status,
      invitationPayload: await invitationResponse.json()
    };
  });

  expect(invitationCheck.invalidContacts).toEqual([]);
  expect(invitationCheck.archivedContacts).toEqual([]);
  expect(invitationCheck.createStatus).toBe(201);
  expect(invitationCheck.invitationStatus).toBe(200);
  expect(invitationCheck.invitationPayload.participants).toHaveLength(130);
  await expect(page.locator("#vk-public-demo-notice, #vk-public-demo-trigger")).toHaveCount(0);
});

test("Kontaktverlauf lädt nach Rückkehr aus einem Vollprofil im sichtbaren Drawer", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-desktop", "Der Desktop-Drawer ist für diesen Regressionspfad maßgeblich.");

  await page.goto(`${PAGES_APP}#person/contact/demo-contact-130?tab=activity`);
  const fullProfile = page.locator("#person-profile-body");
  await expect(fullProfile.locator('[data-detail-tab="activity"]')).toHaveAttribute("aria-selected", "true");
  await expect(fullProfile.locator("#history-timeline .history-loading")).toHaveCount(0);

  await fullProfile.locator("[data-person-profile-back]").click();
  await expect(page.locator('[data-view-panel="contacts"]')).toBeVisible();
  await page.locator('#contact-list [data-id="demo-contact-01"]').click();

  const drawer = page.locator("#detail-drawer");
  await expect(drawer).toHaveAttribute("aria-hidden", "false");
  await drawer.locator('[data-detail-tab="activity"]').click();
  await expect(drawer.locator("#history-timeline .history-loading")).toHaveCount(0);
  await expect(drawer.locator("#history-timeline .history-item, #history-timeline .history-empty").first()).toBeVisible();
});

test("Kontaktverlauf verwirft verspätete Antworten eines zuvor geöffneten Kontakts", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-desktop", "Der wiederverwendete Desktop-Drawer ist für diesen Regressionspfad maßgeblich.");

  await page.goto(`${PAGES_APP}#contacts`);
  await page.evaluate(() => {
    const originalGetContactChanges = window.dataService.getContactChanges.bind(window.dataService);
    let releaseContactOne;
    const contactOneGate = new Promise((resolve) => {
      releaseContactOne = resolve;
    });
    const contactOneRequests = [];
    window.__releaseContactOneChanges = async () => {
      releaseContactOne();
      await Promise.all(contactOneRequests);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    };
    window.dataService.getContactChanges = (contactId, options) => {
      const request = originalGetContactChanges(contactId, options);
      if (contactId !== "demo-contact-01") return request;
      const heldRequest = Promise.resolve(request).then(async (changes) => {
        await contactOneGate;
        return changes;
      });
      contactOneRequests.push(heldRequest);
      return heldRequest;
    };
  });

  const drawer = page.locator("#detail-drawer");
  await page.locator('#contact-list [data-id="demo-contact-01"]').click();
  await drawer.locator('[data-detail-tab="activity"]').click();
  await expect(drawer.locator("#history-timeline .history-loading")).toBeVisible();
  await drawer.locator("#detail-close").click();

  await page.locator('#contact-list [data-id="demo-contact-02"]').click();
  await drawer.locator('[data-detail-tab="activity"]').click();
  const timeline = drawer.locator("#history-timeline");
  await expect(timeline.locator('[data-activity-event-key="contact.owner.added"]')).toBeVisible();
  const currentEvents = await timeline.locator("[data-activity-event-key]").allTextContents();
  await page.evaluate(() => window.__releaseContactOneChanges());
  await expect(timeline.locator("[data-activity-event-key]")).toHaveText(currentEvents);
  await expect(timeline.locator('[data-activity-event-key="contact.created"]')).toHaveCount(0);
});

test("Kontakt-Formate zeigen keinen Einladungsstatus und das geöffnete Formatdetail kein Personenbild", async ({ page }) => {
  await page.goto(`${PAGES_APP}#person/contact/demo-contact-01?tab=formats`);
  const profile = page.locator("#person-profile-body");
  const formatSection = profile.locator("[data-format-profile-section]");
  await expect(formatSection).toBeVisible();
  await expect(formatSection.locator("[data-format-profile-status], .format-participation-status")).toHaveCount(0);

  await page.evaluate(() => { window.location.hash = "#formats"; });
  const formatId = "demo-format-krankenhausentlassbrief";
  await page.locator(`#format-detail-panel .format-directory-title[data-open-format-page="${formatId}"]`).click();
  const detail = page.locator(`.format-page[data-format-detail="${formatId}"]`);
  await expect(detail.getByRole("heading", { name: "Versorgungs-Forum Krankenhausentlassbrief" })).toBeVisible();
  await expect(detail.locator(".format-facts-grid")).toBeVisible();
  await expect(detail.locator(".format-page-heading img, .format-facts-grid img, .format-overview-visual, .format-roundtable-illustration")).toHaveCount(0);
});

for (const module of ["hospitations", "formats"]) {
  test(`Nur neue Demoeinträge wechseln mit Bestätigung im aktuellen Tab: ${module}`, async ({ page, context }, testInfo) => {
    const visit = module === "hospitations";
    const key = visit ? "hospitation" : "format";
    const contactId = "demo-contact-01";
    await page.goto(`${PAGES_APP}#person/contact/${contactId}`);
    const profile = page.locator("#person-profile-body");
    await expect(profile.locator('[data-detail-tab="overview"]')).toBeVisible();
    if (!visit) {
      await page.evaluate(async id => {
        const format = await window.dataService.createFormat({
          title: "Planung im Demotab", formatType: "Workshop", status: "Planung",
          startsAt: "2095-01-10T10:00:00Z", idempotencyKey: crypto.randomUUID()
        });
        await window.dataService.addFormatParticipant(format.id, id, { invitationStatus: "Kandidat" });
        await loadFormatData();
      }, contactId);
    }
    await profile.locator(`[data-detail-tab="${module}"]`).click();
    const existing = profile.locator(`a[data-${key}-profile-action="module-entry"]`).first();
    await expect(existing).toHaveAttribute("target", "_blank");
    await expect(existing).toHaveAttribute("rel", "noopener");
    if (visit) {
      await profile.locator('[data-hospitation-profile-action="request"]').click();
      const plan = profile.locator("[data-contact-visit-plan]");
      await plan.locator('[name="scheduledOn"]').fill("2095-01-10");
      await plan.getByRole("button", { name: "Termin speichern" }).click();
    }

    const switcher = profile.locator(`[data-demo-record-module="${module}"]`);
    await expect(switcher).toHaveCount(1);
    const recordId = await switcher.locator("summary").getAttribute(`data-${key}-id`);
    await profile.locator(`[data-${key}-profile-action="open"][data-${key}-id="${recordId}"]`).click();
    await switcher.locator("summary").click();
    await expect(switcher).toContainText("nur in diesem Demotab verfügbar");
    if (visit && testInfo.project.name === "chromium-desktop") {
      await profile.locator("[data-appointment-details]:visible").screenshot({ path: testInfo.outputPath("demotab-modulwechsel.png") });
    }
    await switcher.getByRole("button", { name: "Hier bleiben" }).click();
    await expect(switcher.getByRole("button", { name: "Zum Modul wechseln" })).toBeHidden();
    await expect(switcher.locator("summary")).toBeFocused();
    await switcher.locator("summary").click();
    await switcher.getByRole("button", { name: "Zum Modul wechseln" }).click();
    expect(context.pages()).toHaveLength(1);
    await expect(page.locator(`[data-view-panel="${module}"]`)).toBeVisible();
    if (visit) {
      await expect(page.locator("#hospitation-editor-drawer")).toHaveAttribute("aria-hidden", "false");
      await expect(page.locator("#hospitation-date")).toHaveValue("2095-01-10");
    } else {
      const detail = page.locator(`[data-format-detail="${recordId}"]`);
      await expect(detail).toHaveClass(/is-open/);
      await expect(detail).toContainText("Planung im Demotab");
    }
  });
}
