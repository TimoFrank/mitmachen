import { expect, test } from "@playwright/test";
import { gotoAuthenticated, installAppTestSession } from "./helpers/app-test-session.js";

function formatParticipationBackendFixtureScript(role = "admin", secondParticipant = false, variedOwners = false) {
  return `
    (() => {
      const now = "2026-07-16T12:00:00.000Z";
      const profile = {
        id: "11111111-1111-4111-8111-111111111111",
        email: "editor@example.test",
        display_name: "Erika Editor",
        initials: "EE",
        role: ${JSON.stringify(role)},
        active: true,
        avatar_url: "",
        team: "Versorgung",
        created_at: now,
        updated_at: now
      };
      const contact = {
        id: "format-contact-ada",
        name: "Ada Versorgung",
        displayName: "Ada Versorgung",
        organization: "Praxis Mitte",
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
        relationshipBasis: "active_collaboration",
        mitmachenConsentStatus: "granted",
        mitmachenConsentEffectiveAt: now,
        mitmachenConsentSource: "written",
        mitmachenConsentTextVersion: "mitmachen-kontakt-v2",
        mitmachenConsentRecordedBy: profile.id,
        mitmachenConsentNote: "Synthetische Einwilligung für den Beteiligungstest.",
        status: "active",
        createdAt: now,
        updatedAt: now
      };
      const participant = (id, formatId, status, timestamps = {}) => ({
        id,
        formatId,
        contactId: contact.id,
        invitationStatus: status,
        participantRole: status === "Teilgenommen" ? "Praxisperspektive" : "",
        notes: "",
        createdAt: now,
        createdBy: profile.id,
        updatedAt: now,
        updatedBy: profile.id,
        ...timestamps
      });
      const formats = [
        {
          id: "format-future",
          title: "Zukunftswerkstatt Versorgung",
          formatType: "Workshop",
          startsAt: "2099-09-18T09:00:00.000Z",
          endsAt: "2099-09-18T12:00:00.000Z",
          location: "Online",
          ownerId: profile.id,
          status: "Planung",
          notes: "",
          createdAt: now,
          updatedAt: now,
          participants: [participant("participant-future", "format-future", "Eingeladen", { invitedAt: now, statusChangedAt: now })]
        },
        {
          id: "format-past",
          title: "Fachgespräch ePA",
          formatType: "Fachgespräch",
          startsAt: "2020-03-12T13:00:00.000Z",
          endsAt: "2020-03-12T15:00:00.000Z",
          location: "Berlin",
          ownerId: profile.id,
          status: "Abgeschlossen",
          notes: "",
          createdAt: now,
          updatedAt: now,
          participants: [participant("participant-past", "format-past", "Teilgenommen", { invitedAt: now, respondedAt: now, participatedAt: now, statusChangedAt: now })]
        },
        {
          id: "format-unlinked",
          title: "Unverknüpftes Forum",
          formatType: "Roundtable",
          startsAt: "2099-10-01T09:00:00.000Z",
          endsAt: "2099-10-01T10:00:00.000Z",
          location: "Hamburg",
          ownerId: profile.id,
          status: "Planung",
          notes: "",
          createdAt: now,
          updatedAt: now,
          participants: []
        }
      ];
      const visibleContacts = [contact];
      if (${JSON.stringify(secondParticipant)}) {
        visibleContacts.push({ ...contact, id: "bert", name: "Bert Beispiel", displayName: "Bert Beispiel", organization: "Apotheke Nord" });
        formats[0].participants.push(participant("participant-bert", "format-future", "Kandidat", { contactId: "bert" }));
      }
      const profiles = [profile];
      if (${JSON.stringify(variedOwners)}) {
        const second = { ...profile, id: "22222222-2222-4222-8222-222222222222", display_name: "Nora Test", email: "nora@example.test", initials: "NT" };
        profiles.push(second);
        formats[1].ownerId = second.id;
        formats[2].ownerId = "";
      }
      window.VERSORGUNGS_COMPASS_PROTECTED_TEST_DATA = {
        profiles,
        contacts: visibleContacts,
        organizations: [],
        formats,
        hospitationSlots: [],
        hospitations: [],
        hospitationRoadmapAssessments: [],
        hospitationUnmetNeeds: [],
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
          preferences: { onboarding: { version: 1, profileCompletedAt: now, tourSkippedAt: now } },
          createdAt: now,
          updatedAt: now
        }
      };
    })();
  `;
}

async function expectNoHorizontalOverflow(page, selector = "html") {
  const overflow = await page.locator(selector).evaluate((node) => Math.max(0, node.scrollWidth - node.clientWidth));
  expect(overflow).toBeLessThanOrEqual(1);
}

test("Kontaktprofil listet Formate ohne Einladungsstatus; Pflege erfolgt im Format", async ({ page }, testInfo) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#person/contact/format-contact-ada", {
    role: "admin",
    backendFixtureScript: formatParticipationBackendFixtureScript()
  });

  const profile = page.locator("#person-profile-body");
  const formatSummary = profile.locator("[data-participation-summary-item='formats']");
  await expect(formatSummary).toContainText("1 vergangenes Format");
  await expect(formatSummary).not.toContainText("Zukunftswerkstatt Versorgung");
  await expect(formatSummary.locator("time, .format-participation-status")).toHaveCount(0);
  await formatSummary.click();
  await expect(profile.locator('[data-detail-tab="formats"]')).toHaveAttribute("aria-selected", "true");
  await expect(profile.locator('[data-detail-tab="formats"]')).toBeFocused();
  const formatSection = profile.locator("[data-format-profile-section]");
  await expect(formatSection).toBeVisible();
  await expect(formatSection.locator("[data-format-profile-group='upcoming']")).toContainText("Zukunftswerkstatt Versorgung");
  const pastGroup = formatSection.locator("[data-format-profile-group='past']");
  await expect(pastGroup.getByText("Vergangene Termine", { exact: true })).toBeVisible();
  await expect(formatSection.locator("[data-format-profile-status]")).toHaveCount(0);
  await expect(formatSection.locator(".format-participation-status")).toHaveCount(0);
  await expect(formatSection.locator("[data-format-profile-status-form]")).toHaveCount(0);
  await expect(formatSection.locator("[data-format-profile-action='edit-status']")).toHaveCount(0);
  await expect(formatSection.locator("[data-format-profile-link-form]")).toHaveCount(0);
  await expect(formatSection.locator("[data-format-profile-action='list']")).toHaveText("Zum Modul Formate");
  const futureItem = formatSection.locator("[data-format-profile-item='format-future']");
  await expect(futureItem.locator(".contact-appointment-date")).toHaveText("18. September 2099");
  await expect(futureItem.locator(".contact-appointment-hours")).toHaveText("11:00 bis 14:00 Uhr");
  await expect(futureItem.locator(".contact-appointment-owner")).toHaveText("Erika Editor");
  await expect(futureItem.locator(".format-profile__type-badge")).toHaveCount(0);
  await expect(futureItem).not.toContainText("Eingeladen");
  await page.locator("#global-status").evaluate((status) => { status.hidden = true; });
  await page.screenshot({ path: testInfo.outputPath("kontaktprofil-beteiligung-formate.png"), fullPage: false });
  await formatSection.getByRole("button", { name: "Zu Format hinzufügen" }).click();
  await expect(formatSection.locator("[data-format-profile-link-form] option[value='format-unlinked']")).toHaveCount(1);
  await expect(formatSection.getByRole("button", { name: "Zu Format hinzufügen" })).toHaveAttribute("aria-expanded", "true");
  await expect(formatSection.locator("[data-format-profile-link-form] option[value='format-unlinked']")).not.toContainText(/\d{1,2}:\d{2}|\d{4}/);
  await expect(formatSection.locator("[data-format-profile-link-form] [name='invitationStatus']")).toHaveCount(0);
  await expect(formatSection.locator("[data-format-profile-link-form]")).not.toContainText("Beteiligungsstatus");
  await expect(formatSection.locator("[data-format-profile-link-form]").getByRole("button", { name: "Hinzufügen", exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("kontaktprofil-beteiligung-format-verknuepfen.png"), fullPage: false });
  await formatSection.locator("[data-format-profile-action='cancel-link']").click();

  const pastItem = pastGroup.locator("[data-format-profile-item='format-past']");
  await expect(pastItem).toBeVisible();
  await expect(pastItem.locator(".contact-appointment-date")).toHaveText("12. März 2020");
  await expect(pastItem.locator(".contact-appointment-hours")).toHaveText("14:00 bis 16:00 Uhr");
  await expect(pastItem.locator(".contact-appointment-status")).toHaveCount(0);
  await expect(pastItem.locator(".contact-appointment-owner")).toHaveText("Erika Editor");
  await expect(pastItem).not.toContainText("Teilgenommen");

  await profile.locator("[data-format-profile-item='format-future'] [data-format-profile-action='open']").click();
  await expect(futureItem.locator("[data-appointment-details]")).toBeVisible();
  // New tabs need the authenticated fixture before their first request starts.
  await installAppTestSession(page.context(), { role: "admin", backendFixtureScript: formatParticipationBackendFixtureScript() });
  const openFromDrawer = async (link) => {
    await expect(link).toHaveAttribute("target", "_blank");
    const target = await link.evaluate(anchor => anchor.href);
    const opened = page.waitForEvent("popup");
    await link.click();
    const tab = await opened;
    await expect(profile.locator('[data-detail-tab="formats"]')).toHaveAttribute("aria-selected", "true");
    await expect(tab).toHaveURL(target);
    return tab;
  };
  const modulePage = await openFromDrawer(futureItem.getByRole("link", { name: /Im Modul Formate öffnen/ }));
  await expect(modulePage.locator(".app-shell")).toHaveAttribute("data-active-view", "formats");
  await expect(modulePage.locator("[data-format-detail='format-future']")).toHaveClass(/is-open/);
  const formatStatus = modulePage.locator("[data-format-detail='format-future'] [data-participant-field='invitationStatus']");
  await expect(formatStatus).toHaveValue("Eingeladen");
  await formatStatus.selectOption("Teilgenommen");
  await expect(modulePage.locator("[data-format-detail='format-future'] [data-participant-field='invitationStatus']")).toHaveValue("Teilgenommen");
  const participantRole = modulePage.locator("[data-format-detail='format-future'] [data-participant-field='participantRole']");
  await participantRole.fill("Impulsgeberin");
  await participantRole.press("Tab");
  await expect(modulePage.locator("[data-format-detail='format-future'] [data-participant-field='participantRole']")).toHaveValue("Impulsgeberin");

  await modulePage.locator("[data-format-detail='format-future'] [data-open-format-contact='format-contact-ada']").click();
  await expect(modulePage.locator(".app-shell")).toHaveAttribute("data-active-view", "personProfile");
  await modulePage.close();
  await profile.locator('[data-detail-tab="formats"]').click();
  await expect(profile.locator("[data-format-profile-status='format-future']")).toHaveCount(0);
  await expect(profile.locator("[data-format-profile-item='format-future']")).not.toContainText("Teilgenommen");
  await expect(profile.locator("[data-format-profile-item='format-future']")).not.toContainText("Rolle / Beitrag: Impulsgeberin");

  const listPage = await openFromDrawer(profile.locator("[data-format-profile-action='list']"));
  await expect(listPage.locator("#format-contact-filter")).toBeVisible();
  await expect(listPage.locator("#format-contact-filter-name")).toHaveText("Ada Versorgung");
  await expect(listPage.locator("[data-format-detail]")).toHaveCount(2);
  await listPage.locator("#format-contact-filter-clear").click();
  await expect(listPage.locator("#format-contact-filter")).toBeHidden();
  await expect(listPage.locator("[data-format-detail]")).toHaveCount(3);
  await listPage.close();

  if (testInfo.project.name.includes("mobile")) {
    await expectNoHorizontalOverflow(page);
  }
});

test("Viewer sehen verknüpfte Formate ohne Einladungsstatus", async ({ page }) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#person/contact/format-contact-ada", {
    role: "viewer",
    backendFixtureScript: formatParticipationBackendFixtureScript("viewer")
  });

  const profile = page.locator("#person-profile-body");
  await profile.locator('[data-detail-tab="formats"]').click();
  const formatSection = profile.locator("[data-format-profile-section]");
  await expect(formatSection.locator("[data-format-profile-item]")).toHaveCount(2);
  await expect(formatSection.locator("[data-format-profile-status]")).toHaveCount(0);
  await expect(formatSection.locator("[data-format-profile-link-form]")).toHaveCount(0);
  await expect(formatSection.locator("[data-format-profile-action='edit-status']")).toHaveCount(0);
  await expect(formatSection.locator("[data-format-profile-action='link']")).toHaveCount(0);
  await expect(formatSection.locator("[data-format-profile-action='list']")).toHaveText("Zum Modul Formate");
  await expect(formatSection).not.toContainText("Eingeladen");
  await expect(formatSection).not.toContainText("Teilgenommen");
});

test("Formate: Einladungen, Verzeichnis und Archiv sind eigene erreichbare Ansichten", async ({ page }, testInfo) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#formats:invitations", {
    role: "admin",
    backendFixtureScript: formatParticipationBackendFixtureScript()
  });
  const picker = page.locator("[data-invitation-format]");
  await picker.selectOption("format-future");
  const invitations = page.getByRole("table", { name: "Einladungen für Zukunftswerkstatt Versorgung" });
  await expect(invitations).toBeVisible();
  const status = invitations.locator('[data-invitation-status-select="format-contact-ada"]');
  await expect(status).toHaveValue("Eingeladen");
  await status.selectOption("Zugesagt");
  await expect(status).toHaveValue("Zugesagt");
  await expect(page).toHaveURL(/#formats:invitations$/);
  await invitations.getByRole("button", { name: "Beteiligungsstatus in Spalte filtern" }).click();
  const menu = invitations.locator("[data-invitation-menu=status]");
  await menu.getByRole("button", { name: "Eingeladen" }).click();
  await expect(invitations.getByRole("row", { name: /Ada Versorgung/ })).toHaveCount(0);
  await menu.getByRole("button", { name: "Zugesagt" }).click();
  await menu.getByRole("button", { name: "Filter schließen" }).click();
  await expect(invitations.getByRole("row", { name: /Ada Versorgung/ })).toBeVisible();
  await picker.selectOption("format-unlinked");
  await expect(page.getByText("Für dieses Format wurden noch keine Personen ausgewählt.")).toBeVisible();
  await page.getByRole("button", { name: "Personen hinzufügen" }).click();
  await expect(page.locator("#format-participant-drawer.is-open")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#format-participant-drawer.is-open")).toHaveCount(0);
  await expect(page).toHaveURL(/#formats:invitations$/);
  await expectNoHorizontalOverflow(page);
  if (testInfo.project.name.includes("mobile")) return;
  await page.locator('[data-format-section="archive"]').click();
  await expect(page).toHaveURL(/#formats:archive$/);
  await expect(page.locator("#format-detail-panel")).toHaveText("Keine archivierten Formate");
  await page.locator('[data-quick-module="stakeholders"]').click();
  await expect(page.locator(".stakeholder-directory")).toBeVisible();
  await expect(page.locator('[data-quick-module="stakeholders"]')).toHaveAttribute("aria-current", "true");
  await page.goBack();
  await expect(page.locator("#format-detail-panel")).toHaveText("Keine archivierten Formate");
});

test("Formatverzeichnis verwaltet persönliche Favoriten einzeln und per Mehrfachauswahl", async ({ page }) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#formats", {
    role: "admin",
    backendFixtureScript: formatParticipationBackendFixtureScript()
  });
  const directory = page.getByRole("table", { name: "Formatverzeichnis" });
  const future = directory.locator('[data-format-detail="format-future"]');
  const past = directory.locator('[data-format-detail="format-past"]');
  await future.locator("[data-format-select]").check();
  await past.locator("[data-format-select]").check();
  const bulk = page.getByRole("group", { name: "Ausgewählte Formate" });
  await expect(bulk).toContainText("2 ausgewählt");
  await bulk.getByRole("button", { name: "Favorisieren", exact: true }).click();
  await expect(future.locator("[data-favorite-format]")).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-format-list-mode="favorites"]').click();
  await expect(directory.locator("tbody")).toHaveCount(2);
  await past.locator("[data-favorite-format]").click();
  await expect(directory.locator("tbody")).toHaveCount(1);
  await page.locator('[data-format-list-mode="all"]').click();
  await expect(directory.locator("tbody")).toHaveCount(3);
  await future.locator("[data-toggle-format-detail]").click();
  await expect(future.locator(".format-preview")).toContainText("Uhr");
  await expect(future.getByRole("tab")).toHaveCount(0);
  await future.getByRole("link", { name: "Format öffnen" }).click();
  await expect(page.getByRole("heading", { name: "Zukunftswerkstatt Versorgung" })).toBeVisible();
  await expect(directory).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Beteiligungsstatus" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("Einladungsmanagement zeigt Lesenden den Status ohne Schreibaktionen", async ({ page }) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#formats:invitations", {
    role: "viewer",
    backendFixtureScript: formatParticipationBackendFixtureScript("viewer")
  });
  await page.locator("[data-invitation-format]").selectOption("format-future");
  await expect(page.getByRole("table").getByRole("cell", { name: "Eingeladen", exact: true })).toBeVisible();
  await expect(page.locator("[data-invitation-status-select], #open-participant-planner")).toHaveCount(0);
});

test("Formate: Lesender Direktaufruf des Archivs führt zum Verzeichnis", async ({ page }) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#formats:archive", {
    role: "viewer",
    backendFixtureScript: formatParticipationBackendFixtureScript("viewer")
  });
  await expect(page).toHaveURL(/#formats$/);
  await expect(page.locator('[data-format-section="archive"]')).toBeHidden();
  await expect(page.locator('[data-format-detail="format-future"]')).toBeVisible();
  await expect(page.locator('[data-restore-format]')).toHaveCount(0);
});

test("Formatarchiv lässt sich als Admin direkt öffnen und der Modulwechsel gehört zum Modul", async ({ page }, testInfo) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#formats:archive", {
    role: "admin",
    backendFixtureScript: formatParticipationBackendFixtureScript()
  });
  await expect(page.locator("#format-detail-panel")).toHaveText("Keine archivierten Formate");
  await expect(page.locator("#workspace-view-title")).toHaveText("Formatarchiv");
  await expect(page.locator("#workspace-view-title")).toBeVisible();
  if (testInfo.project.name.includes("mobile")) return;
  const shortcuts = page.getByRole("group", { name: "Direkter Modulwechsel" });
  await expect(shortcuts).toBeVisible();
  await shortcuts.getByRole("link", { name: /Format/ }).click();
  await expect(page.locator('[data-format-detail="format-future"] .format-owner .contact-owner-choice-avatar')).toHaveText("EE");
  await page.locator("#sidebar-profile-button").click();
  await expect(shortcuts).toBeHidden();
  await expect(page.locator("#sidebar-modules-toggle")).toBeVisible();
});

test("Einladungen sortieren und kombinieren Personen, Organisationen und Beteiligungsstatus in den Spalten", async ({ page }) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#formats:invitations", {
    role: "admin", backendFixtureScript: formatParticipationBackendFixtureScript("admin", true)
  });
  await page.locator("[data-invitation-format]").selectOption("format-future");
  const table = page.getByRole("table", { name: /Einladungen für/ });
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Ada Versorgung");
  await table.getByRole("button", { name: "Person sortieren" }).click();
  await expect(rows.first()).toContainText("Bert Beispiel");
  await table.getByRole("button", { name: "Organisation sortieren" }).click();
  await expect(table.getByRole("columnheader", { name: /Organisation/ })).toHaveAttribute("aria-sort", "ascending");
  await table.getByRole("button", { name: "Organisation in Spalte filtern" }).click();
  const menu = table.locator("[data-invitation-menu=organization]");
  await menu.getByRole("searchbox").fill("nord");
  await menu.getByRole("button", { name: "Apotheke Nord" }).click();
  await menu.getByRole("button", { name: "Filter schließen" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Bert Beispiel");
  await table.getByRole("button", { name: "Person in Spalte filtern" }).click();
  await table.locator("[data-invitation-value='Ada Versorgung']").click();
  await expect(rows).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Person in Spalte filtern" })).toBeFocused();
  await expectNoHorizontalOverflow(page);
});

test("Formatverzeichnis teilt Ownerfilter mit dem Tabellenkopf und merkt sich sichtbare Spalten", async ({ page }, testInfo) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#formats", {
    role: "admin", backendFixtureScript: formatParticipationBackendFixtureScript("admin", false, true)
  });
  const table = page.getByRole("table", {name: "Formatverzeichnis"});
  const toolbar = page.getByRole("group", {name: "Formatleiste"});
  const owners = toolbar.locator("#formats-owner-panel");
  await toolbar.getByRole("button", { name: /Owner filtern/ }).click();
  await owners.getByRole("button", { name: "Erika Editor" }).click();
  await expect(table.locator("tbody")).toHaveCount(1);
  await owners.getByRole("button", { name: "Nora Test" }).click();
  await expect(table.locator("tbody")).toHaveCount(2);
  await page.keyboard.press("Escape");
  if (!testInfo.project.name.includes("mobile")) {
    await table.getByRole("button", { name: "Owner in Spalte filtern" }).click();
    await expect(owners.getByRole("button", { name: "Nora Test" })).toHaveAttribute("aria-pressed", "true");
    await owners.getByRole("button", { name: "Alle Owner" }).click();
    await page.keyboard.press("Escape");
    await table.getByRole("button", { name: "Termin sortieren" }).click();
    await expect(table.locator("tbody").first()).toHaveAttribute("data-format-detail", "format-past");
    await expect(table.locator("tbody [data-label=Termin]").filter({hasText: /Uhr|\d{1,2}:\d{2}/})).toHaveCount(0);
    await table.getByRole("button", { name: "Typ in Spalte filtern" }).click();
    await toolbar.getByLabel("Veranstaltung", {exact: true}).check();
    await toolbar.getByRole("button", {name: "Anwenden"}).click();
    await expect(page.getByText("Keine Formate gefunden", {exact: true})).toBeVisible();
    await toolbar.getByRole("button", {name: /Formate filtern/}).click();
    await toolbar.getByRole("button", {name: "Alle Filter zurücksetzen"}).click();
    await toolbar.getByRole("button", {name: "Formate-Filter schließen"}).click();
  }
  await toolbar.getByRole("button", { name: "Spalten", exact: true }).click();
  const columns = toolbar.locator("#formats-columns-panel");
  await columns.getByLabel("Typ", { exact: true }).uncheck();
  await expect(table.locator("[data-label=Typ]")).toHaveCount(0);
  await expect(columns.getByLabel("Format", { exact: true })).toBeDisabled();
  await page.reload();
  await expect(table).toBeVisible();
  await expect(table.locator("[data-label=Typ]")).toHaveCount(0);
  if (!testInfo.project.name.includes("mobile")) {
    await page.setViewportSize({ width: 1024, height: 800 });
    const menu = table.locator(".format-more-menu").first();
    await expect(menu).toBeVisible();
    await expect.poll(() => menu.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(1024);
    await menu.locator("summary").click();
    await expect(menu.getByRole("button", { name: "Bearbeiten" })).toBeInViewport();
  }
  await expectNoHorizontalOverflow(page);
});

test("Formatleiste kombiniert Typen und Status und erhält die Höhe bei Mehrfachauswahl", async ({ page }, testInfo) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#formats", {
    role: "admin", backendFixtureScript: formatParticipationBackendFixtureScript()
  });
  const toolbar = page.getByRole("group", { name: "Formatleiste" });
  const table = page.getByRole("table", { name: "Formatverzeichnis" });
  await expect(table.locator("tbody")).toHaveCount(3);
  const open = toolbar.getByRole("button", { name: /Formate filtern/ });
  await open.click();
  const filters = toolbar.locator("#formats-filter-panel");
  await filters.getByRole("searchbox").fill("kein solcher Typ");
  await expect(filters.getByText("Keine passenden Werte.")).toBeVisible();
  await filters.getByRole("searchbox").fill("");
  await filters.getByLabel("Workshop", { exact: true }).check();
  await filters.getByLabel("Fachgespräch", { exact: true }).check();
  await filters.getByRole("button", { name: "Anwenden" }).click();
  await expect(table.locator("tbody")).toHaveCount(2);
  await open.click();
  await filters.getByRole("button", { name: "Status", exact: true }).click();
  await filters.getByLabel("Planung", { exact: true }).check();
  await filters.getByRole("button", { name: "Anwenden" }).click();
  await expect(table.locator("tbody")).toHaveCount(1);
  await expect(toolbar.locator("#results-count")).toHaveText("1 von 3 Formaten");
  await open.click();
  await filters.getByRole("button", { name: "Alle Filter zurücksetzen" }).click();
  await expect(table.locator("tbody")).toHaveCount(3);
  await filters.getByRole("button", { name: "Formate-Filter schließen" }).click();
  const height = (await toolbar.boundingBox()).height;
  const row = table.locator(".format-directory-row").first();
  if (!testInfo.project.name.includes("mobile")) expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(70);
  await row.getByRole("checkbox").check();
  if (!testInfo.project.name.includes("mobile")) expect((await toolbar.boundingBox()).height).toBe(height);
  await expectNoHorizontalOverflow(page);
});

test("Formatunterseite hält persönlichen Favoriten, Listenfilter und Reiter beim Navigieren", async ({ page }, testInfo) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#formats", {
    backendFixtureScript: formatParticipationBackendFixtureScript()
  });
  const directory = page.getByRole("table", { name: "Formatverzeichnis" });
  const row = directory.locator('[data-format-detail="format-future"]');
  await row.locator("[data-favorite-format]").click();
  await page.locator('[data-format-list-mode="favorites"]').click();
  await expect(directory.locator("tbody")).toHaveCount(1);
  const favoriteLink = page.locator('#sidebar-format-favorites [data-open-format-page="format-future"]');
  await expect(favoriteLink).toHaveCount(1);
  const titleLink = row.getByRole("link", { name: "Zukunftswerkstatt Versorgung" });
  await expect(favoriteLink).toHaveAttribute("href", await titleLink.getAttribute("href"));
  await titleLink.click();
  const article = page.locator('article[data-format-detail="format-future"]');
  await expect(article).toBeVisible();
  await expect(page.locator("#formats-table-toolbar")).toBeHidden();
  await article.getByRole("tab", { name: "Teilnehmer", exact: true }).click();
  await expect(page).toHaveURL(/formatId=format-future&tab=participants/);
  await expect(article.locator(".participant-card")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.goBack();
  await expect(directory.locator("tbody")).toHaveCount(1);
  await expect(page.locator('[data-format-list-mode="favorites"]')).toHaveAttribute("aria-pressed", "true");
  if (testInfo.project.name.includes("desktop")) await favoriteLink.click();
  else await titleLink.click();
  await article.getByRole("tab", { name: "Beteiligungsstatus" }).click();
  await page.reload();
  await expect(article.getByRole("tab", { name: "Beteiligungsstatus" })).toHaveAttribute("aria-selected", "true");
  await expect(article.locator(".invitation-status-board")).toBeVisible();
  await article.getByRole("link", { name: "Zur Formatliste" }).click();
  await expect(directory).toBeVisible();
});

test("Formatdirektlink wahrt Lesezugriff und zeigt bei fehlendem Format keinen Ersatzdatensatz", async ({ page }) => {
  const path = "/frontend/app/versorgungs-kompass.html#formats?formatId=";
  await gotoAuthenticated(page, path + "format-future", {
    role: "viewer", backendFixtureScript: formatParticipationBackendFixtureScript("viewer")
  });
  const detail = page.locator(".format-page");
  await expect(detail.getByRole("heading", { name: "Zukunftswerkstatt Versorgung" })).toBeVisible();
  await expect(detail.locator("[data-edit-format-title], [data-format-inline-field], #open-participant-planner")).toHaveCount(0);
  await page.goto(path + "unbekannt");
  await expect(detail).toContainText("Dieses Format ist nicht verfügbar");
  await expect(page.locator("[data-format-detail]")).toHaveCount(0);
});
