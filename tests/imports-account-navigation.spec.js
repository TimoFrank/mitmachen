import { expect, test } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/app-test-session.js";

const DEMO_APP = "/dist/pages/versorgungs-kompass.html?demoProfile=demo-profile-admin";
const SOURCE_APP = "/frontend/app/versorgungs-kompass.html";
const SIDEBAR_WIDTH_KEY = "versorgungs-kompass-sidebar-width";

async function revealSidebar(page) {
  const shell = page.locator(".app-shell");
  const mobile = await page.evaluate(() => window.matchMedia("(max-width: 760px)").matches);
  const expanded = await shell.evaluate((element, isMobile) => isMobile
    ? element.classList.contains("is-mobile-sidebar-expanded")
    : !element.classList.contains("is-sidebar-collapsed"), mobile);
  if (!expanded) await page.locator("#sidebar-collapse-button").click();
  return mobile;
}

async function sidebarWidth(page) {
  return page.locator(".app-sidebar").evaluate((element) => Math.round(element.getBoundingClientRect().width));
}

test("Importe beginnen mit Dateiimport und zeigen zusätzliche Wege erst bei Bedarf", async ({ page }) => {
  await page.goto(`${DEMO_APP}#profile-imports`);

  const importsTab = page.locator('[data-profile-tab="imports"]');
  await expect(importsTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[aria-label="Importbereiche"] [data-settings-tab]')).toHaveText([
    "Dateiimport", "Online-Erfassung", "Registrierung", "Historie"
  ]);
  await expect(page.locator('[data-settings-tab="imports"]')).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#imports-start-file")).toBeVisible();

  const additional = page.locator("#imports-additional-options");
  await expect(additional).not.toHaveAttribute("open");
  await expect(page.locator("#imports-start-stakeholder")).toBeHidden();
  await additional.locator(":scope > summary").click();
  await expect(page.locator("#imports-start-stakeholder")).toBeVisible();
  await additional.locator(":scope > summary").click();
  await expect(page.locator("#imports-start-stakeholder")).toBeHidden();

  await page.locator('[data-settings-tab="onlineEntry"]').click();
  await expect(page.locator("#imports-open-table")).toBeVisible();
  await page.locator('[data-settings-tab="registrations"]').click();
  await expect(page.locator("#settings-tab-registrations")).toBeVisible();
  await expect(page.locator("#registrations-search")).toHaveCount(0);
  await expect(page.locator("#registrations-status-filter")).toHaveValue("all");
  await expect(page.locator("#registrations-list .registration-row")).toHaveCount(10);
  await expect(page.locator("#registrations-summary")).toHaveText("10 Registrierungen");
  await expect(page.locator("#registrations-summary small")).toHaveCount(0);
  await page.locator("#registrations-status-filter").selectOption("open");
  await expect(page.locator("#registrations-list .registration-row")).toHaveCount(4);
  const process = page.locator("#registration-process-details");
  await expect(process).not.toHaveAttribute("open");
  await expect(page.locator(".registration-process-flow")).toBeHidden();
  await process.locator(":scope > summary").click();
  await expect(page.locator(".registration-process-flow")).toBeVisible();
  await expect(page.locator("#public-registration-link")).toBeVisible();
  const registrationWidth = await page.locator(".profile-panel").evaluate((element) => element.getBoundingClientRect().width);

  await page.locator('[data-settings-tab="imports"]').click();
  const fileImportWidth = await page.locator(".profile-panel").evaluate((element) => element.getBoundingClientRect().width);
  expect(Math.abs(registrationWidth - fileImportWidth)).toBeLessThanOrEqual(1);
  await expect(page.locator("#imports-start-file")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

for (const route of ["team", "profile-team"]) {
  test(`Teams sind über den Profilreiter und den Direktlink #${route} erreichbar`, async ({ page }) => {
    await page.goto(`${DEMO_APP}#${route}`);

    await expect(page.locator('[data-view-panel="profile"]')).toBeVisible();
    await expect(page.locator('[data-profile-tab="team"]')).toHaveAttribute("aria-selected", "true");
    const teamPanel = page.locator("#profile-tab-team");
    await expect(teamPanel).toBeVisible();
    await expect(teamPanel.locator(".team-board-card")).toHaveCount(3);
    await expect(teamPanel.locator(".team-account-card")).toHaveCount(3);
    await expect(page.locator("#sidebar-team-button")).toHaveCount(0);
    await expect(page.locator("#sidebar-account-label")).toHaveText("Konto");
    await expect(page.locator('[data-profile-tab]:visible')).toHaveText([
      "Profil", "Teams", "Benachrichtigungen", "Importe"
    ]);

    await page.locator('[data-profile-tab="profile"]').click();
    await expect(teamPanel).toBeHidden();
    await expect(page.locator("#profile-tab-profile")).toBeVisible();
    await page.locator('[data-profile-tab="team"]').click();
    await expect(teamPanel).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("Demo-Changelog zeigt den datierten Demo-Stand vor der Produktversion und erhält den Seitenkontext", async ({ page }) => {
  await page.goto(`${DEMO_APP}#profile`);
  await expect(page.locator("#profile-tab-profile")).toBeVisible();
  await expect(page.locator('[data-profile-tab="changelog"]')).toHaveCount(0);
  const mobile = await revealSidebar(page);
  const infoToggle = page.locator("#sidebar-info-toggle");
  await expect(infoToggle).toHaveAccessibleName("Über die App");
  const dialog = page.getByRole("dialog", { name: "Über die App", exact: true });
  const historyTab = dialog.getByRole("tab", { name: "Changelog", exact: true });
  await expect(infoToggle).toHaveAttribute("aria-expanded", "false");
  await infoToggle.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog.getByRole("tab")).toHaveText(["Module", "Changelog", "App-Tour"]);
  const aboutTab = dialog.getByRole("tab", { name: "Module", exact: true });
  await expect(aboutTab).toHaveAttribute("aria-selected", "true");
  await expect(infoToggle).toHaveAttribute("aria-expanded", "true");
  await aboutTab.press("ArrowRight");
  await expect(historyTab).toBeFocused();
  await expect(historyTab).toHaveAttribute("aria-selected", "true");
  const changelog = dialog.getByRole("tabpanel", { name: "Changelog", exact: true });
  await expect(changelog).toBeVisible();
  const history = page.locator("#about-version-list");
  await expect(history).not.toBeEmpty();
  const cards = history.locator(".about-version");
  await expect(history.locator(".about-version[aria-current=true]")).toHaveCount(1);
  await expect(cards.first()).toHaveAttribute("aria-current", "true");
  await expect(cards.first().locator("summary")).toContainText("Neuester Eintrag");
  const demoCard = cards.filter({ has: page.getByText("Übersichtlicher durch die Demo", { exact: true }) });
  await expect(demoCard).toHaveCount(1);
  await expect(demoCard.locator(".about-version__badge")).toHaveText("Demo");
  await expect(demoCard.locator(".about-version__date")).toHaveText("12. November 2026");
  const badges = (await cards.locator(".about-version__badge").allTextContents()).map((value) => value.trim());
  const demoIndex = badges.indexOf("Demo");
  expect(demoIndex).toBeGreaterThanOrEqual(0);
  expect(badges.indexOf("0.27")).toBe(demoIndex + 1);
  await expect(demoCard).not.toHaveAttribute("open");
  await demoCard.locator(":scope > summary").click();
  await expect(demoCard.locator(".about-version__body")).toBeVisible();
  await expect(demoCard.locator(".about-version__summary")).not.toBeEmpty();
  await expect(demoCard.locator(".about-version__body li").first()).toBeVisible();
  const dialogLayout = await dialog.evaluate((element) => {
    const { top, bottom, height } = element.getBoundingClientRect();
    return { top, bottom, height, viewportHeight: window.innerHeight };
  });
  expect(dialogLayout.top).toBeGreaterThanOrEqual(0);
  expect(dialogLayout.top).toBeLessThanOrEqual(48);
  expect(dialogLayout.bottom).toBeLessThanOrEqual(dialogLayout.viewportHeight);
  expect(dialogLayout.height).toBeGreaterThanOrEqual(Math.min(700, dialogLayout.viewportHeight * 0.84));
  expect(await changelog.evaluate(panel => panel.scrollHeight > panel.clientHeight)).toBe(true);
  await expect(page.locator(".app-shell")).toHaveAttribute("data-active-view", "profile");
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("hidden");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.locator("#profile-tab-profile")).toBeVisible();
  await expect(page.locator(mobile ? "#sidebar-collapse-button" : "#sidebar-info-toggle")).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("");

  await revealSidebar(page);
  await infoToggle.click();
  await expect(aboutTab).toHaveAttribute("aria-selected", "true");
  await dialog.getByRole("tab", { name: "App-Tour", exact: true }).click();
  const tourPanel = dialog.getByRole("tabpanel", { name: "App-Tour", exact: true });
  const stops = tourPanel.locator("#app-tour-stops > li");
  await expect(stops.first()).toBeVisible();
  expect(await stops.count()).toBeGreaterThan(1);
  const preview = tourPanel.locator("#app-tour-cover .about-app__tour-preview").filter({ visible: true });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAccessibleName(/.+/);
  const previewImages = tourPanel.locator("#app-tour-cover img:visible");
  await expect.poll(() => previewImages.evaluateAll(images => images.length > 0 && images.every(image => image.naturalWidth > 0))).toBe(true);
  await expect(tourPanel.getByRole("button", { name: "App-Tour starten" })).toBeVisible();
  await historyTab.click();
  await expect(changelog).toBeVisible();
  await page.locator("#about-app-close").click();
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Geschützte Viewer können Teams und Changelog ohne Importberechtigung nutzen", async ({ page }) => {
  await gotoAuthenticated(page, `${SOURCE_APP}#profile-team`, { role: "viewer" });
  await expect(page.locator("#profile-tab-team")).toBeVisible();
  await expect(page.locator('[data-profile-tab="imports"]')).toBeHidden();
  const profileUrl = page.url();
  const mobile = await revealSidebar(page);
  await page.getByRole("button", { name: "Alle Module", exact: true }).click();
  const picker = page.getByRole("group", { name: "Module", exact: true });
  await expect(picker.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(page).toHaveURL(profileUrl);
  if (!mobile) await page.locator("#sidebar-collapse-button").click();
  await page.locator("#sidebar-info-toggle").click();
  const dialog = page.getByRole("dialog", { name: "Über die App", exact: true });
  await expect(dialog.getByRole("tab", { name: "Module" })).toHaveAttribute("aria-selected", "true");
  if (!mobile) await expect(page.locator(".app-shell")).toHaveClass(/is-sidebar-collapsed/);
  await page.getByRole("tab", { name: "Changelog", exact: true }).click();
  const changelog = page.locator("#app-changelog");
  await expect(changelog).toBeVisible();
  await expect(changelog.locator(".about-version__badge").filter({ hasText: /^Demo$/ })).toHaveCount(0);
  await expect(changelog.getByText("Übersichtlicher durch die Demo", { exact: true })).toHaveCount(0);
  await expect(changelog.locator(".about-version__badge").filter({ hasText: /^0\.27$/ })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("#profile-tab-team")).toBeVisible();
});

test("Sidebar: Blau und Hell sind direkt im Fuß umschaltbar und bleiben bei weiteren Aufrufen gespeichert", async ({ page }) => {
  const sidebar = page.locator("#app-sidebar");
  const theme = sidebar.getByRole("switch", { name: "Dunkle Sidebar", exact: true });
  const light = sidebar.getByRole("radio", { name: "Hell", exact: true });
  const dark = sidebar.getByRole("radio", { name: "Dunkel", exact: true });
  const drawerToggle = page.locator("#sidebar-collapse-button");
  const brandBlue = "rgb(21, 40, 101)";
  const lightSurface = "rgb(243, 246, 250)";
  const active = page.locator('.sidebar-nav [data-view-tab="contacts"]');
  const profileRow = sidebar.locator(".sidebar-account-row");
  await page.goto(`${DEMO_APP}#contacts`);
  await expect(sidebar).toHaveAttribute("data-sidebar-theme", "blau");
  const mobile = await revealSidebar(page);
  const themeOptions = sidebar.locator("#sidebar-theme-options").getByRole("radio");
  await expect(themeOptions).toHaveCount(2);
  await expect(themeOptions.nth(0)).toHaveAccessibleName("Dunkel");
  await expect(themeOptions.nth(1)).toHaveAccessibleName("Hell");
  await expect(dark).toBeChecked();
  await expect(light).not.toBeChecked();
  await expect(sidebar.locator("#sidebar-theme-options")).toBeInViewport();
  await expect(theme).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Über die App" })).toBeHidden();
  await expect(sidebar).toHaveCSS("background-color", brandBlue);
  await expect(active).toHaveCSS("background-color", "rgb(195, 245, 216)");
  await expect(profileRow).toHaveCSS("border-top-style", "solid");
  await expect(profileRow).toHaveCSS("border-top-width", "1px");

  await page.goto(`${DEMO_APP}&sidebar=hell#contacts`);
  await expect(sidebar).toHaveAttribute("data-sidebar-theme", "hell");
  await expect(page).toHaveURL(`${DEMO_APP}#contacts`);
  await revealSidebar(page);
  await expect(sidebar).toHaveCSS("background-color", lightSurface);
  await expect(active).toHaveCSS("background-color", "rgb(195, 245, 216)");
  await expect(light).toBeChecked();
  await page.reload();
  await expect(sidebar).toHaveAttribute("data-sidebar-theme", "hell");
  await revealSidebar(page);
  if (!mobile) {
    await drawerToggle.click();
    await expect(drawerToggle).toHaveAttribute("aria-expanded", "false");
    await expect(theme).toBeInViewport();
    await expect(theme).not.toBeChecked();
    await expect(sidebar.locator("#sidebar-theme-options")).toBeHidden();
    await theme.press("Space");
    await expect(theme).toBeChecked();
  } else {
    await light.press("ArrowRight");
    await expect(dark).toBeChecked();
  }
  await expect(sidebar).toHaveCSS("background-color", brandBlue);
  await expect(page.getByRole("dialog", { name: "Über die App" })).toBeHidden();
  await expect(page).toHaveURL(`${DEMO_APP}#contacts`);
  await page.reload();
  await expect(sidebar).toHaveAttribute("data-sidebar-theme", "blau");
  await revealSidebar(page);
  await page.locator("#sidebar-modules-toggle").click();
  await light.check();
  await expect(light).toBeChecked();
  await expect(page.locator("#sidebar-module-picker")).toBeVisible();
  await expect(sidebar).toHaveCSS("background-color", lightSurface);
  await page.goto(`${DEMO_APP}&sidebar=blau#contacts`);
  await expect(sidebar).toHaveAttribute("data-sidebar-theme", "blau");
  await expect(page).toHaveURL(`${DEMO_APP}#contacts`);
});

test("Sidebarbreite lässt sich ziehen und per Tastatur begrenzen und bleibt beim Einklappen erhalten", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-desktop", "Ziehen ist eine Interaktion der Desktop-Sidebar.");
  await gotoAuthenticated(page, `${SOURCE_APP}#contacts`, { role: "viewer" });
  await revealSidebar(page);

  const handle = page.locator("#sidebar-resize-handle");
  await expect(handle).toBeVisible();
  await expect(handle).toHaveAttribute("role", "separator");
  await expect(handle).toHaveAttribute("aria-orientation", "vertical");
  await expect(handle).toHaveAttribute("aria-valuemin", "256");
  await expect(handle).toHaveAttribute("aria-valuemax", "360");
  await expect.poll(() => sidebarWidth(page)).toBe(300);

  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => sidebarWidth(page)).toBe(316);
  await page.keyboard.press("Home");
  await expect.poll(() => sidebarWidth(page)).toBe(256);
  await page.keyboard.press("End");
  await expect.poll(() => sidebarWidth(page)).toBe(360);

  const grip = await handle.boundingBox();
  expect(grip).not.toBeNull();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(296, grip.y + grip.height / 2, { steps: 5 });
  await page.mouse.up();
  const resizedWidth = await sidebarWidth(page);
  expect(resizedWidth).toBeGreaterThan(280);
  expect(resizedWidth).toBeLessThan(320);
  expect(await page.evaluate((key) => Number.parseFloat(localStorage.getItem(key)), SIDEBAR_WIDTH_KEY)).toBe(resizedWidth);

  const shell = page.locator(".app-shell");
  const toggle = page.locator("#sidebar-collapse-button");
  await expect(shell).not.toHaveClass(/is-sidebar-collapsed/);
  await handle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => sidebarWidth(page)).toBe(resizedWidth);
  await toggle.click();
  await expect(shell).toHaveClass(/is-sidebar-collapsed/);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(handle).toBeHidden();
  await expect.poll(() => sidebarWidth(page)).toBe(76);
  await toggle.press("Enter");
  await expect(shell).not.toHaveClass(/is-sidebar-collapsed/);
  await expect.poll(() => sidebarWidth(page)).toBe(resizedWidth);
  await toggle.press("Space");
  await expect(shell).toHaveClass(/is-sidebar-collapsed/);
  await toggle.click();
  await expect.poll(() => sidebarWidth(page)).toBe(resizedWidth);
  await page.reload();
  await expect(handle).toBeVisible();
  await expect.poll(() => sidebarWidth(page)).toBe(resizedWidth);
  await expect(handle).toHaveAttribute("aria-valuenow", String(resizedWidth));

  await page.goto(`${SOURCE_APP}#home`);
  await expect(page.locator('[data-view-panel="home"]')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-view-panel="home"]')).toBeVisible();
  await page.locator('.home-destination-link[data-home-module="care"]').click();
  await expect(page.locator('[data-view-panel="map"]')).toBeVisible();
  await expect(handle).toBeVisible();
  await expect.poll(() => sidebarWidth(page)).toBe(resizedWidth);
});

test("Mobile Navigation lässt sich am geöffneten Menü in der Breite anpassen", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "chromium-mobile", "Die kompakte Navigation wird im mobilen Projekt geprüft.");
  await gotoAuthenticated(page, `${SOURCE_APP}#profile-team`, { role: "viewer" });
  const handle = page.locator("#sidebar-resize-handle");
  const toggle = page.locator("#sidebar-collapse-button");
  await expect(handle).toBeHidden();
  await expect(page.locator("#profile-tab-team")).toBeVisible();
  await page.locator('[data-profile-tab="profile"]').click();
  await expect(page.locator("#profile-tab-profile")).toBeVisible();
  await revealSidebar(page);
  await expect(handle).toBeVisible();
  const initialWidth = await sidebarWidth(page);
  await handle.press("ArrowLeft");
  await expect.poll(() => sidebarWidth(page)).toBeLessThan(initialWidth);
  const changedWidth = await sidebarWidth(page);
  await toggle.click();
  await expect(handle).toBeHidden();
  await toggle.click();
  await expect.poll(() => sidebarWidth(page)).toBe(changedWidth);
  await expect(page.locator("#sidebar-info-toggle")).toBeVisible();
  await expect(page.locator("#sidebar-account-label")).toHaveText("Konto");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});


test("Markenwechsel zur Versorgungsübersicht schützt einen ungespeicherten Profilentwurf", async ({ page }) => {
  await page.goto(`${DEMO_APP}#profile`);
  const field = page.locator("#profile-display-name");
  const brand = page.locator("#brand-home-link");
  const picker = page.locator("#sidebar-module-picker");
  await field.fill("Mara Stein Profilentwurf");
  const profileUrl = page.url();
  const decisions = [];
  page.once("dialog", async (dialog) => {
    decisions.push(dialog.message());
    await dialog.dismiss();
  });
  await brand.click();
  expect(decisions).toEqual(["Ungespeicherte Profiländerungen verwerfen?"]);
  await expect(page).toHaveURL(profileUrl);
  await expect(field).toHaveValue("Mara Stein Profilentwurf");
  await expect(picker).toBeHidden();

  page.once("dialog", async (dialog) => {
    decisions.push(dialog.message());
    await dialog.accept();
  });
  await brand.click();
  expect(decisions).toHaveLength(2);
  await expect(page).toHaveURL(/#map$/);
  await expect(page.locator('[data-view-panel="map"]')).toBeVisible();
  await expect(picker).toBeVisible();
});

test("Abgelehnter Kontaktwechsel aus Teams erhält einen Profilentwurf ohne doppelte Rückfrage", async ({ page }) => {
  await page.goto(`${DEMO_APP}#profile`);
  const draftName = "Mara Stein Profilentwurf";
  await page.locator("#profile-display-name").fill(draftName);
  await page.locator('[data-profile-tab="team"]').click();
  const owner = page.locator("#team-account-list [data-team-owner-profile]").first();
  await owner.locator("summary").click();
  const contact = owner.locator("[data-team-owner-contact]").first();
  await expect(contact).toBeVisible();
  const routeBeforeContact = page.url();
  const dialogs = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  await contact.click();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(dialogs).toEqual(["Ungespeicherte Profiländerungen verwerfen?"]);
  await expect(page.locator(".app-shell")).toHaveAttribute("data-active-view", "profile");
  await expect(page.locator("#profile-tab-team")).toBeVisible();
  await expect(page).toHaveURL(routeBeforeContact);

  await page.locator('[data-profile-tab="profile"]').click();
  await expect(page.locator("#profile-display-name")).toHaveValue(draftName);
  await expect(page.locator("#profile-save")).toBeVisible();
  await page.locator("#profile-save").click();
  await expect.poll(() => page.evaluate(async () => (await window.dataService.getCurrentProfile()).display_name)).toBe(draftName);
  await expect(page.locator("#profile-save")).toBeHidden();
  expect(dialogs).toHaveLength(1);
});

test("Browserzurück aus dem Teamreiter erhält ungespeicherte Profilfelder", async ({ page }) => {
  await page.goto(`${DEMO_APP}#profile`);
  const draftName = "Mara Stein Entwurf bleibt";
  await page.locator("#profile-display-name").fill(draftName);
  await page.locator('[data-profile-tab="team"]').click();
  await expect(page.locator("#profile-tab-team")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#profile-tab-profile")).toBeVisible();
  await expect(page.locator("#profile-display-name")).toHaveValue(draftName);
  await expect(page.locator("#profile-save")).toBeVisible();
  await page.goForward();
  await expect(page.locator("#profile-tab-team")).toBeVisible();
  await page.locator('[data-profile-tab="profile"]').click();
  await expect(page.locator("#profile-display-name")).toHaveValue(draftName);
});
