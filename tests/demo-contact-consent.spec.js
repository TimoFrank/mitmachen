import { expect, test } from "@playwright/test";

const app = "/dist/pages/versorgungs-kompass.html";
const proofPath = "Demo-Ablage / TI im Praxisalltag / Antwort Albrecht.eml";

test("Dr. Albrechts Einwilligungen sind im Kontaktprofil lesbar und einzeln bearbeitbar", async ({ page, isMobile }, testInfo) => {
  await page.clock.setFixedTime(new Date("2026-11-30T12:00:00+01:00"));
  await page.goto(`${app}#contacts`);
  await page.locator('#contact-list [data-id="demo-contact-01"]').click();
  const profile = page.locator(isMobile ? "#person-profile-body" : "#detail-drawer");
  const consentTab = profile.getByRole("tab", { name: "Einwilligungen", exact: true });
  await consentTab.click();
  const panel = profile.getByRole("tabpanel", { name: "Einwilligungen", exact: true });
  const workshop = panel.getByRole("article", { name: "Einmalig eine Workshop-Einladung per E-Mail erhalten" });
  const community = panel.getByRole("article", { name: "Am Befragungspanel der E-Health Community teilnehmen" });
  const workshopSummary = workshop.locator("summary").first();
  await expect(panel.getByRole("heading", { name: "Einwilligungen", exact: true })).toBeVisible();
  const status = workshopSummary.getByText("Erteilt", { exact: true });
  const date = workshopSummary.locator("time");
  await expect(date).toBeVisible();
  await expect(date).toHaveAttribute("datetime", "2026-11-19");
  const statusBox = await status.boundingBox();
  const dateBox = await date.boundingBox();
  expect(dateBox.y).toBeGreaterThanOrEqual(statusBox.y + statusBox.height - 1);
  await expect(community.locator("summary").first()).toContainText("Offen");
  await expect(community.locator("summary time")).toHaveCount(0);
  await expect(workshop.getByRole("button", { name: "Bearbeiten" })).toBeHidden();
  await expect(page.locator("#global-status")).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath("einwilligungen-uebersicht.png"), animations: "disabled" });

  await workshopSummary.press("Enter");
  await expect(workshop.getByText("Ablageort", { exact: true })).toBeVisible();
  await expect(workshop.getByText(proofPath, { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("einwilligungen-details.png"), animations: "disabled" });
  await workshop.getByRole("button", { name: "Bearbeiten" }).click();
  const proofField = workshop.getByRole("textbox", { name: "Ablageort", exact: true });
  await expect(proofField).toHaveValue(proofPath);
  const updatedPath = "Demo-Ablage / Workshop / Bestätigung.eml";
  await proofField.fill(updatedPath);
  const confirmation = workshop.getByRole("checkbox", { name: "Der Beleg bestätigt diese Einwilligung." });
  await expect(confirmation).not.toBeChecked();
  await confirmation.check();
  await workshop.getByRole("button", { name: "Speichern" }).click();
  await expect(workshop.getByText(updatedPath, { exact: true })).toBeVisible();
  await profile.getByRole("tab", { name: "Überblick", exact: true }).click();
  await expect(panel).toBeHidden();
  await consentTab.click();
  await expect(community.locator("summary").first()).toContainText("Offen");
  await expect(workshop.getByText(updatedPath, { exact: true })).toHaveCount(1);
  if (!(await workshop.getByRole("button", { name: "Bearbeiten" }).isVisible())) {
    await workshopSummary.click();
  }
  await workshop.getByRole("button", { name: "Bearbeiten" }).click();
  await workshop.getByRole("combobox", { name: "Status", exact: true }).selectOption("withdrawn");
  await workshop.getByRole("button", { name: "Speichern" }).click();
  await expect(workshopSummary).toContainText("Widerrufen");

  await panel.locator('[data-cs-detail="evidence"] > summary').click();
  const generalEditButton = panel.getByRole("button", { name: "Einwilligungen bearbeiten" });
  await expect(generalEditButton).toBeHidden();
  await panel.getByText("Profilgrundlage und allgemeine Kontaktfreigaben", { exact: true }).click();
  const generalStatus = panel.locator('[data-consent-signal="mitmachen"]');
  await expect(generalStatus).toBeVisible();
  await expect(generalStatus).toContainText("Freigegeben");
  await generalEditButton.click();
  const generalEditor = panel.locator("#consent-overview-editor");
  await expect(generalEditor.getByRole("group", { name: "#Mitmachen", exact: true })).toBeVisible();
  const generalNote = generalEditor.locator('textarea[name="relationship_note"]');
  const noteText = "Die Profilgrundlage wurde im synthetischen Beispiel bestätigt.";
  await generalNote.fill(noteText);
  await generalEditor.getByRole("button", { name: "Alles speichern", exact: true }).click();
  await expect(generalEditor).toBeHidden();
  await generalEditButton.click();
  await expect(generalNote).toHaveValue(noteText);
  await generalEditor.getByRole("button", { name: "Abbrechen" }).click();
  await expect(generalEditor).toBeHidden();
  await expect(workshopSummary).toContainText("Widerrufen");
});

test("Andere Demokontakte und Personen ohne Kanalzugriff behalten ihre Einwilligungsansicht", async ({ page }) => {
  for (const [role, id] of [["admin", "demo-contact-02"], ["viewer", "demo-contact-01"]]) {
    await page.goto(`${app}?demoProfile=demo-profile-${role}#person/contact/${id}?tab=consent`);
    const panel = page.locator("#person-profile-body #detail-consent");
    await expect(panel).toBeVisible();
    await expect(panel.locator('[data-consent-signal="mitmachen"]')).toBeVisible();
    await expect(panel.getByText(proofPath, { exact: true })).toHaveCount(0);
  }
});
