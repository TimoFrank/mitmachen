import { expect, test } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/app-test-session.js";

const PROFILE_ID = "demo-profile-notes";
const CONTACT_ID = "demo-contact-notes-01";

function contactNotesBackendFixtureScript(role = "admin") {
  return `
    (() => {
      const now = "2026-07-16T12:00:00.000Z";
      const profile = {
        id: ${JSON.stringify(PROFILE_ID)},
        email: "notizen@tests.example.invalid",
        display_name: "Demo Notizkonto",
        initials: "DN",
        role: ${JSON.stringify(role)},
        active: true,
        avatar_url: "",
        team: "Versorgung",
        created_at: now,
        updated_at: now
      };
      const contact = {
        id: ${JSON.stringify(CONTACT_ID)},
        name: "Demo-Kontakt Notizen 01",
        displayName: "Demo-Kontakt Notizen 01",
        organization: "Demo-Praxis Notizen",
        category: "Praxis",
        sector: "Praxis",
        specialty: "Allgemeinmedizin",
        priority: "Mittel",
        ownerId: profile.id,
        ownerIds: [profile.id],
        owner: profile.display_name,
        city: "Berlin",
        state: "Berlin",
        postalCode: "10115",
        note: "Bisherige datenschutzkonforme Notiz",
        status: "active",
        createdAt: now,
        updatedAt: now
      };
      window.VERSORGUNGS_COMPASS_PROTECTED_TEST_DATA = {
        profiles: [profile],
        contacts: [contact],
        organizations: [],
        formats: [],
        hospitationSlots: [],
        hospitations: [],
        changes: [],
        activityEvents: [],
        savedViews: [],
        userSettings: {
          userId: profile.id,
          defaultViewType: "contacts",
          tableDensity: "comfortable",
          theme: "system",
          fontScale: 1,
          pageSize: 20,
          preferences: { onboarding: { version: 1, profileCompletedAt: now, tourSkippedAt: now } }
        }
      };
    })();
  `;
}

async function openNotesTab(page) {
  const profile = page.locator("#person-profile-body");
  await profile.getByRole("tab", { name: /Notizen/ }).click();
  await expect(profile.locator("#detail-notes")).toBeVisible();
  return profile;
}

test("Kontaktnotizen bieten Texteingabe, Profilsuche und einen direkten Einstieg aus der Suche", async ({ page }) => {
  await gotoAuthenticated(page, `/frontend/app/versorgungs-kompass.html#person/contact/${CONTACT_ID}`, {
    role: "admin",
    backendFixtureScript: contactNotesBackendFixtureScript("admin")
  });

  const profile = await openNotesTab(page);
  const composer = profile.locator("#contact-notes-composer");
  await expect(composer).toBeVisible();
  await expect(composer.locator(".contact-note-writing-area .format-chat-composer-author")).toContainText("Demo Notizkonto");
  expect((await composer.locator("textarea").boundingBox()).height).toBeGreaterThanOrEqual(96);
  await expect(composer.locator("input[name='contentType']")).toHaveCount(0);
  await expect(composer.locator("input[name='emailSubject']")).toHaveCount(0);
  await expect(composer.locator("input[type=file]")).toHaveCount(0);
  await expect(composer.getByRole("button", { name: "Dokument anhängen" })).toHaveCount(0);
  const imported = profile.locator(".contact-note-archive");
  await imported.locator("summary").click();
  await expect(imported.locator("p")).toHaveText("Bisherige datenschutzkonforme Notiz");
  await expect(imported.locator(".format-chat-avatar")).toHaveCount(0);

  await composer.locator("textarea[name='message']").fill("Entwurf bleibt beim Tabwechsel erhalten");
  await profile.getByRole("tab", { name: "Überblick" }).click();
  await profile.getByRole("tab", { name: /Notizen/ }).click();
  await expect(profile.locator("#contact-notes-message")).toHaveValue("Entwurf bleibt beim Tabwechsel erhalten");

  await composer.locator("textarea[name='message']").fill("Suchanker-Epsilon\n<img src=x onerror=window.issue29Xss=true>");
  await profile.locator("#contact-notes-composer").getByRole("button", { name: "Notiz senden" }).click();

  const savedNote = profile.locator("[data-contact-note]").filter({ hasText: "Suchanker-Epsilon" }).first();
  await expect(savedNote).toBeVisible();
  await expect(savedNote).toContainText("Demo Notizkonto");
  const threadWidth = (await profile.locator(".contact-notes-thread .format-chat-list").boundingBox()).width;
  expect((await savedNote.boundingBox()).width).toBeCloseTo(threadWidth, 0);
  await expect(savedNote.locator(".format-chat-meta")).not.toContainText("Admin");
  await expect(savedNote.locator("img[src='x']")).toHaveCount(0);
  await expect(page.evaluate(() => window.issue29Xss)).resolves.toBeUndefined();
  await expect(savedNote.locator("[data-delete-contact-note]")).toBeEnabled();
  const actionPositions = await savedNote.locator(".format-chat-message-actions button").evaluateAll(buttons =>
    buttons.map(button => ({ top: button.getBoundingClientRect().top, bottom: button.getBoundingClientRect().bottom }))
  );
  expect(actionPositions[1].top).toBeGreaterThanOrEqual(actionPositions[0].bottom);

  const longMessage = `${"Lange Chat-Nachricht mit ausreichend Inhalt. ".repeat(18)}Ende-Lambda`;
  await profile.locator("#contact-notes-message").fill(longMessage);
  await profile.locator("#contact-notes-composer").getByRole("button", { name: "Notiz senden" }).click();
  const longNote = profile.locator("[data-contact-note]").filter({ hasText: "Lange Chat-Nachricht" }).first();
  const longText = longNote.locator(".contact-note-long-text");
  await expect(longText).not.toHaveAttribute("open", "");
  await expect(longText.getByText("Mehr anzeigen")).toBeVisible();
  await longText.locator("summary").click();
  await expect(longText).toHaveAttribute("open", "");
  await expect(longText.getByText("Weniger anzeigen")).toBeVisible();
  await expect(longText.locator(".format-chat-text")).toContainText("Ende-Lambda");

  await profile.locator(".contact-notes-search").fill("Suchanker-Epsilon");
  await expect(profile.locator(".contact-notes-tools .contact-notes-count")).toHaveText("1 Treffer");
  await expect(profile.locator("[data-contact-note]")).toHaveCount(1);
  await profile.locator(".contact-notes-search").fill("");

  await profile.locator("[data-person-profile-back]").click();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-active-view", "contacts");
  await page.locator("#search").fill("Suchanker-Epsilon");
  const searchResult = page.locator("#contact-content-search-results [data-contact-content-result]").filter({ hasText: "Suchanker-Epsilon" });
  await expect(searchResult).toBeVisible();
  await searchResult.click();
  await expect(page).toHaveURL(/#person\/contact\/demo-contact-notes-01\?tab=notes&note=/);
  await expect(page.locator("#detail-notes")).toBeVisible();
  await expect(page.locator(".contact-note-message--target")).toContainText("Suchanker-Epsilon");

  await page.setViewportSize({ width: 360, height: 780 });
  const overflow = await page.locator("html").evaluate((node) => Math.max(0, node.scrollWidth - node.clientWidth));
  expect(overflow).toBeLessThanOrEqual(1);
});

test("Issue 29: Viewer sehen Notizen und Suche, aber keine Schreib- oder Löschaktionen", async ({ page }) => {
  await gotoAuthenticated(page, `/frontend/app/versorgungs-kompass.html#person/contact/${CONTACT_ID}?tab=notes`, {
    role: "viewer",
    backendFixtureScript: contactNotesBackendFixtureScript("viewer")
  });

  const profile = page.locator("#person-profile-body");
  await expect(profile.locator("#detail-notes")).toBeVisible();
  await profile.locator(".contact-note-archive > summary").click();
  await expect(profile.locator(".contact-note-archive p")).toBeVisible();
  await expect(profile.locator("#contact-notes-composer")).toHaveCount(0);
  await expect(profile.locator("[data-delete-contact-note]")).toHaveCount(0);
  await expect(profile.locator(".contact-notes-search")).toBeVisible();
  await expect(profile).toContainText(/Leserechte/);
});

test("Eine Notiz klappt im Aktivitätenverlauf als Dokument auf und erhält den Kontext", async ({ page }) => {
  await page.goto("/dist/pages/versorgungs-kompass.html?demoProfile=demo-profile-admin#activities");
  const entry = page.locator('#activities-list [data-activity-event-key="note.created"]').first();
  const toggle = entry.getByRole("button", { name: /Details zu/ });
  const document = entry.getByRole("region", { name: "Notizdokument", includeHidden: true });
  await expect(toggle).toBeVisible();
  await expect(document).toBeHidden();
  const initialUrl = page.url();
  const rowWidth = (await entry.boundingBox()).width;
  await toggle.focus();
  await toggle.press("Enter");
  const contactId = await document.getAttribute("data-note-contact");
  const noteId = await document.getAttribute("data-activity-note-id");
  const note = await page.evaluate(async ([contactId, noteId]) =>
    (await window.dataService.loadContactNotes(contactId)).find(item => item.id === noteId), [contactId, noteId]);
  expect(note.text.length).toBeGreaterThan(0);
  await expect(document.getByRole("cell", { name: note.text, exact: true })).toBeVisible();
  await expect(document.getByRole("columnheader", { name: "Vorher" })).toBeVisible();
  await expect(toggle).toBeFocused();
  await expect(page).toHaveURL(initialUrl);
  expect((await entry.boundingBox()).width).toBeCloseTo(rowWidth, 0);
  await toggle.press("Enter");
  await expect(document).toBeHidden();
  await expect(document.locator("[data-activity-note-content]")).toBeEmpty();

  // A stale event may remain after a deletion or after visibility changes.
  await page.evaluate(() => { window.dataService.loadContactNotes = async () => []; });
  await toggle.press("Enter");
  await expect(document).toContainText("Diese Notiz ist nicht mehr verfügbar.");
  await expect(document).not.toContainText(note.text);
});
