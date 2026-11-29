import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const routeSource = fs.readFileSync(path.join(root, "frontend/app/versorgungs-kompass-routes.js"), "utf8");
const nginxSource = fs.readFileSync(
  path.join(root, "deploy/helm/versorgungs-kompass/files/frontend-default.conf"),
  "utf8"
);

function loadRoutes({
  href = "https://versorgungs-kompass.de/start",
  scriptSrc = "https://versorgungs-kompass.de/versorgungs-kompass-routes.js",
  cleanUrls = true
} = {}) {
  const location = new URL(href);
  const window = {
    location,
    VERSORGUNGS_COMPASS_CONFIG: { cleanUrls }
  };
  const context = vm.createContext({
    URL,
    URLSearchParams,
    document: {
      currentScript: { src: scriptSrc }
    },
    window
  });
  vm.runInContext(routeSource, context, { filename: "versorgungs-kompass-routes.js" });
  return window.VKAppRoutes;
}

const routes = loadRoutes();
const routeMatrix = new Map([
  ["home", "/start"],
  ["care", "/versorgung"],
  ["map", "/versorgung/karte"],
  ["contacts", "/versorgung/kontakte"],
  ["organizations", "/versorgung/organisationen"],
  ["analytics", "/versorgung/auswertung"],
  ["quality", "/versorgung/datenqualitaet"],
  ["activities", "/versorgung/aktivitaeten"],
  ["patients", "/stakeholder/patienten"],
  ["politics", "/stakeholder/politik"],
  ["press", "/stakeholder/presse"],
  ["stakeholders", "/stakeholder"],
  ["stakeholders/kv", "/stakeholder/kassenaerztliche-vereinigungen"],
  ["stakeholders/krankenkassen", "/stakeholder/krankenkassen"],
  ["stakeholders/krankenhausgesellschaften", "/stakeholder/krankenhausgesellschaften"],
  ["stakeholders/aerztliche-berufsverbaende", "/stakeholder/aerztliche-berufsverbaende"],
  ["experts", "/stakeholder/expertenkreis"],
  ["hospitation-overview", "/hospitationen/uebersicht"],
  ["framework", "/hospitationen/framework"],
  ["hospitations", "/hospitationen"],
  ["hospitations:observations", "/hospitationen/beobachtungen"],
  ["hospitations:patterns", "/hospitationen/muster"],
  ["hospitations:dashboard", "/hospitationen/dashboard"],
  ["questionnaire", "/hospitationen/fragebogen"],
  ["formats", "/formate"],
  ["formats:invitations", "/formate/einladungen"],
  ["formats:archive", "/formate/archiv"],
  ["team", "/teams"],
  ["userAdmin", "/administration/nutzer"],
  ["profile", "/profil"],
  ["profile-notifications", "/profil/benachrichtigungen"],
  ["profile-settings", "/profil/einstellungen"],
  ["profile-changelog", "/profil/aenderungen"],
  ["profile-about", "/profil/ueber-die-app"],
  ["onboarding", "/onboarding"]
]);

for (const [routeToken, expectedPath] of routeMatrix) {
  assert.equal(routes.urlForRouteToken(routeToken), expectedPath, `${routeToken} hat nicht den kanonischen Pfad`);
  assert.ok(routes.routeTokenForPath(expectedPath), `${expectedPath} wird nicht als Anwendungspfad erkannt`);
  assert.ok(routes.isApplicationPath(expectedPath), `${expectedPath} fehlt in der Auth-Allowlist`);
}
assert.equal(routes.routeTokenForPath("/onboarding"), "onboarding");
assert.equal(routes.urlForRouteToken("stakeholders?gruppe=forschung"), "/stakeholder?gruppe=forschung");
assert.equal(routes.routeTokenForPath("/stakeholder", "?gruppe=forschung"), "stakeholders?gruppe=forschung");

for (const view of ["people", "organizations", "indications"]) {
  assert.equal(
    routes.urlForRouteToken(`patients?view=${view}`),
    `/stakeholder/patienten?view=${view}`,
    `Patientenansicht ${view} bleibt in der kanonischen URL erhalten`
  );
  assert.equal(
    routes.routeTokenForPath("/stakeholder/patienten", `?view=${view}`),
    `patients?view=${view}`,
    `Patientenansicht ${view} bleibt beim Einlesen erhalten`
  );
}
assert.equal(
  routes.urlForRouteToken("stakeholders/patientenverbaende"),
  "/stakeholder/patienten?view=organizations"
);
assert.equal(
  routes.urlForRouteToken("stakeholders/patientenverbaende?view=people"),
  "/stakeholder/patienten?view=organizations"
);
const formatDetailQuery = "?formatId=beispiel%2F1&tab=invitationStatus&from=archive";
assert.equal(routes.urlForRouteToken(`formats${formatDetailQuery}`), `/formate${formatDetailQuery}`);
assert.equal(routes.routeTokenForPath("/formate", formatDetailQuery), `formats${formatDetailQuery}`);
const legacyPatientOrganizationsRoute = routes.pathForRouteToken("stakeholders/patientenverbaende");
assert.equal(legacyPatientOrganizationsRoute.path, "stakeholder/patienten");
assert.equal(legacyPatientOrganizationsRoute.query, "view=organizations");
assert.equal(
  routes.routeTokenForPath("/stakeholder/patientenverbaende"),
  "patients?view=organizations"
);
assert.equal(
  routes.routeTokenForPath("/stakeholder/patientenverbaende/", "?view=people"),
  "patients?view=organizations"
);
assert.equal(
  routes.routes["stakeholders/patientenverbaende"],
  "stakeholder/patienten",
  "Der alte Token verweist im veröffentlichten Routenvertrag auf den kanonischen Pfad"
);
assert.equal(routes.isApplicationPath("/stakeholder/patientenverbaende"), true);

assert.equal(
  routes.urlForRouteToken("profile-imports:onlineEntry"),
  "/profil/importe/online-erfassung"
);
assert.equal(
  routes.routeTokenForPath("/profil/importe/online-erfassung/"),
  "profile-imports:onlineEntry"
);
assert.equal(
  routes.urlForRouteToken("person/contact/demo-1?tab=notes&note=n-2"),
  "/personen/versorgung/demo-1?tab=notes&note=n-2"
);
assert.equal(
  routes.routeTokenForPath("/personen/versorgung/demo-1", "?tab=notes&note=n-2"),
  "person/contact/demo-1?tab=notes&note=n-2"
);
assert.equal(
  routes.urlForRouteToken("person/patient/demo-patient"),
  "/personen/patienten/demo-patient"
);
assert.equal(
  routes.routeTokenForPath("/personen/patienten/demo-patient"),
  "person/patient/demo-patient"
);
assert.equal(
  routes.urlForRouteToken("person/politics/demo-politik"),
  "/personen/politik/demo-politik"
);
assert.equal(
  routes.routeTokenForPath("/personen/politik/demo-politik"),
  "person/politics/demo-politik"
);
assert.equal(
  routes.urlForRouteToken("person/press/demo-presse"),
  "/personen/presse/demo-presse"
);
assert.equal(
  routes.routeTokenForPath("/personen/presse/demo-presse"),
  "person/press/demo-presse"
);
assert.equal(
  routes.urlForRouteToken("organization/expert/demo-org"),
  "/organisationen/expertenkreis/demo-org"
);
assert.equal(
  routes.routeTokenForPath("/organisationen/expertenkreis/demo-org"),
  "organization/expert/demo-org"
);
assert.equal(
  routes.urlForRouteToken("organization/press/demo-medium"),
  "/organisationen/presse/demo-medium"
);
assert.equal(
  routes.routeTokenForPath("/organisationen/presse/demo-medium"),
  "organization/press/demo-medium"
);
assert.equal(routes.isApplicationPath("/organisationen/stakeholder/demo-org/nested"), false);
assert.equal(routes.assetUrl("data/runtime-config.js"), "/data/runtime-config.js");

const sourceRoutes = loadRoutes({
  href: "http://127.0.0.1:4173/frontend/app/versorgungs-kompass.html",
  scriptSrc: "http://127.0.0.1:4173/frontend/app/versorgungs-kompass-routes.js",
  cleanUrls: false
});
assert.equal(sourceRoutes.urlForRouteToken("care"), "#care");
assert.equal(sourceRoutes.urlForRouteToken("contacts"), "#contacts");
for (const [token, key, value] of [
  ["hospitations", "hospitationId", "besuch-1"],
  ["hospitations", "organizationId", "einrichtung-2"],
  ["hospitations", "contactId", "kontakt-2"],
  ["formats", "contactId", "kontakt-2"],
  ["formats", "formatId", "veranstaltung-1"]
]) {
  const route = token + "?" + new URLSearchParams([[key, value]]);
  const url = new URL(routes.urlForRouteToken(route, { workspace: false }), "https://example.org");
  assert.equal(routes.routeTokenForPath(url.pathname, url.search), route);
  assert.equal(sourceRoutes.urlForRouteToken(route, { workspace: false }), "#" + route);
}
assert.equal(
  sourceRoutes.urlForRouteToken("stakeholders/patientenverbaende"),
  "#patients?view=organizations"
);
assert.equal(sourceRoutes.assetUrl("../vendor/xlsx/xlsx.bundle.js"), "/frontend/vendor/xlsx/xlsx.bundle.js");

const standaloneRoutes = loadRoutes({
  href: "https://versorgungs-kompass.de/versorgungs-kompass.html?standalone=hospitation-documentation"
});
assert.equal(standaloneRoutes.cleanUrlsEnabled(), false);
assert.equal(standaloneRoutes.urlForRouteToken("hospitations:observations"), "#hospitations:observations");

const focusedRoutes = loadRoutes({ href: "https://versorgungs-kompass.de/hospitationskompass" });
assert.equal(focusedRoutes.isHospitationWorkspace(), true);
const focusedMatrix = new Map([
  ["hospitation-overview", ""], ["hospitations", "/termine"],
  ["framework", "/framework"], ["questionnaire", "/fragebogen"],
  ["hospitations:observations", "/beobachtungen"], ["hospitations:patterns", "/muster"],
  ["hospitations:dashboard", "/dashboard"], ["profile", "/profil"],
  ["person/contact/test-person", "/personen/versorgung/test-person"],
  ["organization/care/test-organization", "/organisationen/versorgung/test-organization"]
]);
for (const [token, suffix] of focusedMatrix) {
  const pathname = `/hospitationskompass${suffix}`;
  assert.equal(focusedRoutes.urlForRouteToken(token), pathname);
  assert.equal(focusedRoutes.routeTokenForPath(pathname), token);
  assert.equal(focusedRoutes.routeTokenForPath(`${pathname}/`), token);
  assert.equal(focusedRoutes.isApplicationPath(pathname), true);
  assert.equal(loadRoutes({ href: `https://versorgungs-kompass.de${pathname}` }).isHospitationWorkspace(), true);
}
assert.equal(focusedRoutes.urlForRouteToken("home"), "/hospitationskompass");
assert.equal(focusedRoutes.urlForRouteToken("home", { workspace: false }), "/start");
assert.equal(focusedRoutes.isApplicationPath("/hospitationskompass/unbekannt"), false);
assert.equal(routes.isHospitationWorkspace(), false);
const focusedStaticRoutes = loadRoutes({
  href: "http://127.0.0.1:4173/frontend/app/versorgungs-kompass.html?workspace=hospitation",
  scriptSrc: "http://127.0.0.1:4173/frontend/app/versorgungs-kompass-routes.js",
  cleanUrls: false
});
assert.equal(focusedStaticRoutes.isHospitationWorkspace(), true);
assert.equal(focusedStaticRoutes.urlForRouteToken("home"), "#hospitation-overview");
assert.equal(focusedStaticRoutes.urlForRouteToken("home", { workspace: false }), "/frontend/app/versorgungs-kompass.html#home");

const unrelatedStandaloneQueryRoutes = loadRoutes({
  href: "https://versorgungs-kompass.de/versorgung/karte?standalone=invalid"
});
assert.equal(unrelatedStandaloneQueryRoutes.cleanUrlsEnabled(), true);
assert.equal(unrelatedStandaloneQueryRoutes.urlForRouteToken("map"), "/versorgung/karte");

const careMapRoutes = loadRoutes({ href: "https://versorgungs-kompass.de/versorgung/karte?land=Bayern&stadt=Augsburg" });
assert.equal(careMapRoutes.urlForRouteToken("map"), "/versorgung/karte?land=Bayern&stadt=Augsburg");
assert.equal(careMapRoutes.urlForRouteToken("map?land=Hessen"), "/versorgung/karte?land=Hessen");
assert.equal(careMapRoutes.urlForRouteToken("contacts"), "/versorgung/kontakte");

for (const expectedNginxContract of [
  "try_files /versorgungs-kompass.html =404;",
  "try_files $uri $uri/ =404;",
  "^/versorgung",
  "^/stakeholder",
  "^/hospitationen",
  "^/profil",
  "^/personen/",
  "^/organisationen/"
]) {
  assert.ok(nginxSource.includes(expectedNginxContract), `Nginx-Routenvertrag fehlt: ${expectedNginxContract}`);
}

const topLevelLocationLine = nginxSource
  .split("\n")
  .find((line) => line.includes("(?:start|onboarding|teams)"));
const topLevelLocationPattern = topLevelLocationLine?.trim().match(/^location ~ (.+) \{$/);
assert.ok(topLevelLocationPattern, "Nginx-Vertrag für kanonische Top-Level-Anwendungspfade fehlt.");
const topLevelLocationRegex = new RegExp(topLevelLocationPattern[1]);
assert.ok(topLevelLocationRegex.test("/onboarding"), "/onboarding fehlt im Nginx-Anwendungspfadvertrag");
assert.equal(topLevelLocationRegex.test("/onboarding/details"), false, "Verschachtelte unbekannte Onboarding-Pfade dürfen nicht auf die App-Shell fallen");

const formatLocationPattern = nginxSource.match(/location ~ (\^\/formate[^\n]+) \{/);
assert.ok(formatLocationPattern, "Nginx-Routen für Formate fehlen.");
const formatLocationRegex = new RegExp(formatLocationPattern[1]);
for (const expectedPath of ["/formate", "/formate/einladungen", "/formate/archiv/"]) {
  assert.ok(formatLocationRegex.test(expectedPath), expectedPath);
}
assert.equal(formatLocationRegex.test("/formate/unbekannt"), false);

const careLocationPattern = nginxSource.match(/location ~ (\^\/versorgung[^\n]+) \{/);
assert.ok(careLocationPattern, "Nginx-Versorgungs-Routenvertrag fehlt.");
const careLocationRegex = new RegExp(careLocationPattern[1]);
for (const expectedPath of [...routeMatrix.values()].filter((routePath) => routePath === "/versorgung" || routePath.startsWith("/versorgung/"))) {
  assert.ok(careLocationRegex.test(expectedPath), `${expectedPath} fehlt im Nginx-Versorgungs-Routenvertrag`);
}
assert.equal(careLocationRegex.test("/versorgung/unbekannt"), false, "Unbekannte Versorgungs-Pfade dürfen nicht auf die App-Shell fallen");

const stakeholderLocationPattern = nginxSource.match(/location ~ (\^\/stakeholder[^\n]+) \{/);
assert.ok(stakeholderLocationPattern, "Nginx-Stakeholder-Routenvertrag fehlt.");
const stakeholderLocationRegex = new RegExp(stakeholderLocationPattern[1]);
for (const expectedPath of [...routeMatrix.values()].filter((routePath) => routePath.startsWith("/stakeholder"))) {
  assert.ok(stakeholderLocationRegex.test(expectedPath), `${expectedPath} fehlt im Nginx-Stakeholder-Routenvertrag`);
}
assert.ok(
  stakeholderLocationRegex.test("/stakeholder/patientenverbaende"),
  "Der alte Patientenverbände-Pfad fehlt als App-Shell-Alias im Nginx-Routenvertrag"
);

const personLocationPattern = nginxSource.match(/location ~ (\^\/personen[^\n]+) \{/);
assert.ok(personLocationPattern, "Nginx-Personen-Routenvertrag fehlt.");
const personLocationRegex = new RegExp(personLocationPattern[1]);
assert.ok(
  personLocationRegex.test("/personen/presse/demo-presse"),
  "/personen/presse/:id fehlt im Nginx-Personen-Routenvertrag"
);

const organizationLocationPattern = nginxSource.match(/location ~ (\^\/organisationen[^\n]+) \{/);
assert.ok(organizationLocationPattern, "Nginx-Organisations-Routenvertrag fehlt.");
const organizationLocationRegex = new RegExp(organizationLocationPattern[1]);
assert.ok(
  organizationLocationRegex.test("/organisationen/presse/demo-medium"),
  "/organisationen/presse/:id fehlt im Nginx-Organisations-Routenvertrag"
);

console.log(`Clean URL routes OK: ${routeMatrix.size} statische Routen, Detailpfade, Auth-Allowlist und Nginx-App-Shell-Fallback.`);
