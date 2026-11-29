import { expect, test } from "@playwright/test";
import { gotoAuthenticated } from "./helpers/app-test-session.js";

const PAGES_APP = "/dist/pages/versorgungs-kompass.html";

async function expectPagesAtlasHome(page) {
  const shell = page.locator(".app-shell");
  await expect(shell).toHaveClass(/is-public-demo-profile/);
  await expect(shell).toHaveAttribute("data-active-view", "home");
  await expect(page.locator(".app-sidebar")).toBeHidden();
  const atlas = page.locator("#view-home [data-pages-atlas]");
  await expect(atlas.getByRole("heading", { name: "Wo Versorgung stattfindet.", level: 1 })).toBeVisible();
  await expect(atlas.locator(".atlas-brand")).toContainText("Versorgungs-Kompass");
}

test("Pages startet direkt in der App-Startseite", async ({ page }, testInfo) => {
  if (testInfo.project.name.includes("mobile")) {
    await page.setViewportSize({ width: 320, height: 568 });
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/dist/pages/index.html");

  await expect(page).toHaveURL(/\/dist\/pages\/index\.html$/);
  await expect(page).toHaveTitle("Startseite | Versorgungs-Kompass");
  await expect(page.locator('body[data-public-entry="home"], [data-public-entry-styles]')).toHaveCount(0);
  await expect(page.locator('[data-view-panel="home"]')).toBeVisible();
  await expectPagesAtlasHome(page);
  await expect(page.locator("#global-status")).toBeHidden();
  const destinations = page.locator(".home-destination-link");
  await expect(destinations).toHaveCount(4);
  await expect(page.locator(".home-destination-name")).toHaveText(["Versorgung", "Stakeholder", "Hospitation", "Formate"]);
  const marks = destinations.locator(".home-destination-link__mark");
  await expect(marks).toHaveCount(4);
  await expect.poll(() => marks.evaluateAll((images) => images.every((img) =>
    img.complete && img.naturalWidth > 0
  ))).toBe(true);
  const navigation = page.getByRole("navigation", { name: "Module", exact: true });
  await expect(navigation.getByRole("link")).toHaveCount(4);
  expect(await marks.evaluateAll(images => images.map(image => image.getAttribute("src")))).toEqual(
    await page.locator("#sidebar-module-picker [data-sidebar-module] img").evaluateAll(images => images.map(image => image.getAttribute("src")))
  );
  await expect(page.locator(".versorgungs-app-footer, [data-atlas-playback], [data-atlas-modules]")).toHaveCount(0);
  await expect(page.locator('#view-home summary').filter({ hasText: "Kartengrundlagen" })).toHaveCount(0);
  await expect(page.locator("#home-tour-button")).toHaveCount(0);
  await expect(await destinations.evaluateAll((links) => links.map((link) => link.getAttribute("href")))).toEqual([
    "#map",
    "#stakeholders",
    "#hospitation-overview",
    "#formats"
  ]);

  for (const link of await destinations.all()) {
    await expect(link).toBeInViewport({ ratio: 1 });
    expect(await link.evaluate(anchor => {
      const target = anchor.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(anchor.querySelector(".home-destination-name"));
      const label = range.getBoundingClientRect();
      return label.left >= target.left - 1 && label.right <= target.right + 1
        && label.top >= target.top - 1 && label.bottom <= target.bottom + 1;
    })).toBe(true);
    await link.hover();
    const preview = link.locator(".head-sheet");
    await expect(preview).toBeVisible();
    await expect(preview).toBeInViewport({ ratio: 1 });
  }
  await expect(page.locator(".app-shell")).toHaveAttribute("data-active-view", "home");
});

test("Arbeitsbereiche sind auch bei reduzierter Bewegung direkt erreichbar", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Keyboard navigation must work even while the optional 3D scene is still loading.
  let releaseScene;
  const scenePending = new Promise(resolve => { releaseScene = resolve; });
  await page.route("**/atlas/scene.js", async route => {
    await scenePending;
    await route.continue();
  });
  try {
    await page.goto("/dist/pages/index.html", { waitUntil: "domcontentloaded" });
    const care = page.getByRole("navigation", { name: "Module", exact: true }).getByRole("link", { name: "Versorgung öffnen", exact: true });
    await care.focus();
    await expect(care).toBeFocused();
    await expect(care).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#map$/);
    const map = page.frameLocator("#map-view-frame");
    await expect(map.getByRole("button", { name: "Sektoren", exact: true })).toHaveAttribute("aria-pressed", "true");
  } finally {
    releaseScene();
    await page.unrouteAll({ behavior: "wait" });
  }
});

test("Atlas ist nach dem Laden bei reduzierter Bewegung per Tastatur bedienbar", async ({ page }) => {
  // Headless Chromium may use a software renderer for the initial scene compilation.
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dist/pages/index.html", { waitUntil: "domcontentloaded" });
  const atlas = page.locator("[data-pages-atlas]");
  await expect(atlas).toHaveAttribute("data-renderer", /^(webgl|fallback)$/, { timeout: 45_000 });
  if (await atlas.getAttribute("data-renderer") === "webgl") {
    const stage = atlas.locator(".art-stage");
    await expect(stage).toHaveAttribute("data-unlocked", "true");
    await expect(atlas.locator(".site-keys [data-site]")).toHaveCount(15);
    await stage.focus();
    await page.keyboard.press("1");
    const selected = atlas.locator('.site-keys [data-site][aria-pressed="true"]');
    await expect(selected).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(selected).toHaveCount(0);
  } else {
    await expect(atlas.locator(".fallback img")).toBeVisible();
  }

});

test("Versorgung wartet auf die gezeichnete Karte und lässt sich beim Laden verlassen", async ({ page, isMobile }) => {
  // The iframe may already be loaded while its contacts are still in transit.
  await page.addInitScript(() => {
    function holdContacts(event) {
      if (event.data?.type !== "versorgungs-kompass-map-data" || event.data.channel !== "contacts") return;
      event.stopImmediatePropagation();
      window.deliverPendingMapContacts = () => {
        window.removeEventListener("message", holdContacts, true);
        window.dispatchEvent(new MessageEvent("message", {
          data: event.data, origin: event.origin, source: event.source
        }));
      };
    }
    window.addEventListener("message", holdContacts, true);
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dist/pages/index.html", { waitUntil: "domcontentloaded" });
  const loader = page.locator("#module-entry-loader");
  const care = page.getByRole("navigation", { name: "Module", exact: true }).getByRole("link", { name: "Versorgung öffnen", exact: true });
  if (!isMobile) await expect(page.locator("#map-view-frame")).not.toHaveAttribute("src", /.+/);
  await care.click();
  await expect(loader).toBeVisible();
  const map = page.frameLocator("#map-view-frame");
  const mapDocument = map.locator("html");
  await expect.poll(() => mapDocument.evaluate(() =>
    document.readyState === "complete" && typeof window.deliverPendingMapContacts === "function"
  )).toBe(true);
  await expect(loader).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/dist\/pages\/index\.html$/);
  await expectPagesAtlasHome(page);
  await expect(care).toBeFocused();
  await page.goForward({ waitUntil: "commit" });
  await expect(page).toHaveURL(/#map$/);
  await expect(loader).toBeHidden();
  await page.goBack({ waitUntil: "commit" });
  await expectPagesAtlasHome(page);
  await expect(loader).toBeHidden();
  await care.click();
  await expect(loader).toBeVisible();
  await mapDocument.evaluate(() => window.deliverPendingMapContacts());
  await expect(loader).toBeHidden();
  await expect(map.locator(".contact-point, .cat-marker").first()).toBeVisible();
  await expect(map.getByRole("button", { name: "Sektoren", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("Ein fehlgeschlagener Kartenstart lässt sich direkt erneut versuchen", async ({ page }) => {
  let failedOnce = false;
  await page.route(/\/(?:versorgungs-kompass-map|versorgungskarte\/atlas)\.js(?:\?.*)?$/, (route) => {
    if (!failedOnce && new URL(route.request().frame().url()).searchParams.get("channel") === "contacts") {
      failedOnce = true;
      return route.abort();
    }
    return route.continue();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dist/pages/index.html");
  await page.getByRole("navigation", { name: "Module", exact: true }).getByRole("link", { name: "Versorgung öffnen", exact: true }).click();
  const loader = page.locator("#module-entry-loader");
  await expect(loader).toContainText("Die Karte konnte nicht geladen werden.");
  await loader.locator("#module-entry-retry").click();
  await expect(loader).toBeHidden();
  await expect(page.frameLocator("#map-view-frame").locator(".contact-point, .cat-marker").first()).toBeVisible();
});

test("Startseiteneinstieg öffnet den passenden Navigationsbereich auf Desktop", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "Der Desktop-Zustand wird im Desktop-Projekt geprüft.");
  await page.goto("/dist/pages/index.html");

  const shell = page.locator(".app-shell");
  await expectPagesAtlasHome(page);
  await page.locator('.home-destination-link[data-home-module="planning"]').click();

  await expect(page).toHaveURL(/#hospitation-overview$/);
  await expect(shell).not.toHaveClass(/is-sidebar-collapsed/);
  await expect(page.locator("#sidebar-collapse-button")).toBeVisible();
  await expect(page.locator("#sidebar-resize-handle")).toBeInViewport();
  await expect(page.locator(".sidebar-nav")).toBeVisible();
  await expect(page.locator(".sidebar-account-section")).toBeVisible();
  const brand = page.locator(".sidebar-brand-word");
  await expect(brand).toHaveText("Versorgungs-Kompass");
  await expect(brand).toBeVisible();
  expect(await brand.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await expect(page.locator('[data-sidebar-section="planning"]')).toHaveClass(/is-active-section/);
  await expect(page.locator('[data-sidebar-section-toggle="planning"]')).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator('[data-view-tab="hospitationOverview"]')).toHaveAttribute("aria-current", "page");

  await page.goBack();
  await expect(page).toHaveURL(/\/dist\/pages\/index\.html$/);
  await expectPagesAtlasHome(page);
});

test("Startseiteneinstiege lassen die mobile Navigation eingeklappt", async ({ page }) => {
  test.slow(); // Four complete module entries and returns to the WebGL atlas.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dist/pages/index.html");

  const shell = page.locator(".app-shell");
  const modules = [
    { module: "care", url: /#map$/, view: "map", group: "care" },
    { module: "stakeholders", url: /#stakeholders$/, view: "stakeholderOverview", group: "stakeholders" },
    { module: "planning", url: /#hospitation-overview$/, view: "hospitationOverview", group: "planning" },
    { module: "formats", url: /#formats$/, view: "formats", group: "formats" }
  ];

  for (const item of modules) {
    await page.locator(`.home-destination-link[data-home-module="${item.module}"]`).click();
    await expect(page).toHaveURL(item.url);
    await expect(page.locator("#module-entry-loader")).toBeHidden();
    await expect(shell).not.toHaveClass(/is-mobile-sidebar-expanded/);
    await expect(page.locator("#sidebar-collapse-button")).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".sidebar-nav")).toBeHidden();
    await expect(page.locator(".sidebar-account-section")).toBeHidden();
    await expect(page.locator(`[data-view-panel="${item.view}"]`)).toBeVisible();
    await expect(page.locator(`[data-sidebar-section="${item.group}"]`)).toHaveClass(/is-active-section/);

    await page.goBack();
    await expectPagesAtlasHome(page);
  }
});

test("Mobile-Auslieferung: Startklar-Hinweis erscheint erst im Versorgungs-Kompass", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dist/pages/index.html");

  const status = page.locator("#global-status");
  await expect(status).toBeHidden();

  await page.locator('.home-destination-link[data-home-module="care"]').click();
  await expect(status).toBeVisible();
  await expect(status).toHaveText(/Startklar: \d+ Demo-Kontakte stehen bereit\./);
  await expect(status).not.toContainText("synthetische");
  await expect(status).toHaveClass(/is-ready/);
  const statusMark = status.locator(".global-status__mark");
  await expect(statusMark).toBeVisible();
  await expect(statusMark).toHaveAttribute("src", /public\/brand\/versorgungs-kompass\/mark\.svg$/);
  await expect(status.locator(".global-status__icon")).toHaveCSS("opacity", "1");
  await expect(status).toHaveAttribute("role", "status");
  await expect(status).toHaveAttribute("aria-live", "polite");

  const statusBox = await status.boundingBox();
  expect(statusBox).not.toBeNull();
  expect(statusBox.y + statusBox.height).toBeLessThanOrEqual(844);
  expect(statusBox.x).toBeGreaterThanOrEqual(0);
  expect(statusBox.x + statusBox.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath("pages-startklar-versorgungs-kompass.png"), fullPage: false });

  await page.goBack();
  await expectPagesAtlasHome(page);
  await expect(status).toBeHidden();
});

test("Geschützte Auslieferung: Kontakte werden erst im Versorgungs-Kompass als startklar angekündigt", async ({ page }) => {
  await gotoAuthenticated(page, "/frontend/app/versorgungs-kompass.html#home");

  const shell = page.locator(".app-shell");
  await expect(shell).not.toHaveClass(/is-public-demo-profile/);
  await expect(page.locator("[data-pages-atlas]")).toHaveCount(0);
  await expect(page.locator(".versorgungs-app-footer")).toBeVisible();
  const toggle = page.locator("#sidebar-collapse-button");
  const wordmark = page.locator(".sidebar-brand-word");
  await expect(page.locator("#sidebar-resize-handle")).toBeHidden();
  await expect(toggle).toBeVisible();
  if ((page.viewportSize()?.width || 0) <= 760) {
    await expect(wordmark).toBeVisible();
    await expect(page.locator(".sidebar-nav")).toBeHidden();
    await expect(page.locator(".sidebar-account-section")).toBeHidden();
  } else {
    await expect(shell).toHaveClass(/is-sidebar-collapsed/);
    await expect(wordmark).toBeHidden();
    await expect(toggle).toHaveAccessibleName("Seitenleiste ausklappen");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveCSS("width", "44px");
    await expect(toggle).toHaveCSS("height", "44px");
    await toggle.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(wordmark).toBeVisible();
    await expect(page.locator(".sidebar-nav")).toBeVisible();
    await expect(page.locator(".sidebar-account-section")).toBeVisible();
  }
  const status = page.locator("#global-status");
  await expect(status).toBeHidden();

  await page.locator('.home-destination-link[data-home-module="care"]').click();
  await expect(status).toBeVisible();
  await expect(status).toHaveText(/Startklar: \d+ Kontakte stehen bereit\./);
  await expect(status).not.toContainText("Backend");
  await expect(status).toHaveClass(/is-ready/);
  await expect(status.locator(".global-status__mark")).toBeVisible();
});

test("Pages-Karte: Sektorpunkte stehen an den erfassten Positionen", async ({ page, isMobile }) => {
  await page.goto(`${PAGES_APP}#map`);
  const mapFrame = page.frameLocator("#map-view-frame");

  if (!isMobile) {
    const stage = mapFrame.locator("#mapStage");
    await expect(stage).toHaveAttribute("data-geo-level", "de");
    await expect(mapFrame.locator("#toggleContacts")).toHaveAttribute("aria-expanded", "false");
    const marker = id => mapFrame.locator(`[data-point-id="${id}"]`);
    // Place the same host contact in two distant cities. The camera stays
    // still and the point must move north and east with its recorded location.
    const send = (lat, lon) => page.evaluate(([lat, lon]) => {
      document.querySelector("#map-view-frame").contentWindow.postMessage({
        type: "versorgungs-kompass-map-data", channel: "contacts", version: 1,
        contacts: [{ id: "qa-position", name: "Prüfkontakt", lat, lon, mapPositionSource: "contact" },
          { id: "qa-ohne-ort", name: "Ohne Koordinaten" }]
      }, location.origin);
    }, [lat, lon]);
    await send(48.37, 10.9);
    const point = marker("qa-position");
    await expect(point).toBeVisible();
    const south = await point.boundingBox();
    await send(52.52, 13.4);
    await expect.poll(async () => {
      const north = await point.boundingBox();
      return north && north.x > south.x + 10 && north.y < south.y - 10;
    }).toBe(true);
    await expect(marker("qa-ohne-ort")).toHaveCount(0);
    await point.click();
    await expect(mapFrame.locator("#toggleContacts")).toHaveAttribute("aria-expanded", "true");
    await expect(mapFrame.locator('[data-contact-id="qa-position"]')).toHaveAttribute("aria-expanded", "true");
    return;
  }
  await expect(mapFrame.locator("#map")).toBeVisible();
  await expect(mapFrame.getByRole("button", { name: "Standorte", exact: true })).toHaveCount(0);
  await expect(mapFrame.getByRole("button", { name: "Sektoren", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(mapFrame.locator(".cat-marker").first()).toBeVisible({ timeout: 20_000 });
  await expect(mapFrame.locator(".gematik-marker")).toHaveCount(0);

  await expect.poll(() => mapFrame.locator("#map").evaluate(() => {
    const entries = globalThis.eval("markerIndex");
    return entries.length > 0 && entries.every(({ data, marker: leafletMarker }) => {
      const latLng = leafletMarker.getLatLng();
      return Math.abs(latLng.lat - Number(data.lat)) < 1e-7
        && Math.abs(latLng.lng - Number(data.lon)) < 1e-7;
    });
  })).toBe(true);
});

test("Atlas-Kopfnavigation bleibt bei schmaler Breite und nach dem Drehen erreichbar", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dist/pages/index.html");
  await expectPagesAtlasHome(page);
  const nav = page.getByRole("navigation", { name: "Module", exact: true });
  const links = nav.getByRole("link");
  await expect(links).toHaveCount(4);
  for (const [width, height] of [[320, 568], [568, 320], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    for (const link of await links.all()) {
      await expect(link).toBeInViewport({ ratio: 1 });
      expect(await link.evaluate(anchor => {
        const box = anchor.getBoundingClientRect();
        return anchor.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      })).toBe(true);
    }
    const navigation = await nav.boundingBox();
    expect(navigation.y).toBeLessThan(height / 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("Atlas-Kapitel führen per Tastatur durch die Startseite und zurück", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dist/pages/index.html");
  const home = page.locator("#view-home");
  const discover = home.getByRole("link", { name: "Module entdecken" });
  const initialUrl = page.url();
  const scroll = home.locator("[data-home-scroller]");
  await discover.press("Enter");
  for (const id of ["versorgung", "stakeholder", "hospitation", "formate"]) {
    const chapter = home.locator(`#atlas-${id}`);
    const title = chapter.getByRole("heading", { level: 2 });
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport();
    await expect(home).toBeVisible();
    await expect(page).toHaveURL(initialUrl);
    await chapter.locator(".chapter-next").press("Enter");
  }
  await expect(home.getByRole("heading", { level: 1 })).toBeFocused();
  await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBe(0);
  await expect(page).toHaveURL(initialUrl);
});

test("Atlas-Kopfnavigation zeigt auf dem Handy zuerst die Vorschau und öffnet beim zweiten Tippen", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Dieser Ablauf verwendet den Touchscreen.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dist/pages/index.html");
  const nav = page.getByRole("navigation", { name: "Module", exact: true });
  const module = nav.getByRole("link", { name: "Stakeholder öffnen", exact: true });
  const url = page.url();
  await module.tap();
  await expect(nav).toHaveAttribute("data-active-workspace", "stakeholders");
  await expect(module.locator(".head-sheet")).not.toHaveAttribute("aria-hidden", "true");
  await expect(page).toHaveURL(url);
  await module.tap();
  await expect(page.locator(".app-shell")).toHaveAttribute("data-active-view", "stakeholderOverview");
  await expect(page).toHaveURL(/#stakeholders$/);
});

test("Atlas-Kapitel öffnen das jeweilige Modul und erhalten bei Zurück den Einstieg", async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dist/pages/index.html");
  const initialUrl = page.url();
  const shell = page.locator(".app-shell");
  for (const [chapter, route, view] of [
    ["versorgung", "map", "map"],
    ["stakeholder", "stakeholders", "stakeholderOverview"],
    ["hospitation", "hospitation-overview", "hospitationOverview"],
    ["formate", "formats", "formats"]
  ]) {
    const link = page.locator(`#atlas-${chapter} .chapter-link`);
    await link.press("Enter");
    await expect(shell).toHaveAttribute("data-active-view", view);
    await expect(page).toHaveURL(new RegExp(`#${route}$`));
    await expect(page.locator("#module-entry-loader")).toBeHidden();
    await page.goBack();
    await expect(page).toHaveURL(initialUrl);
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport();
  }
});
