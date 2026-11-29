import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const projectRoot = new URL("../", import.meta.url);
const requests = [];

globalThis.window = globalThis;
window.location = { origin: "https://app.example.invalid" };
window.atob ||= (value) => Buffer.from(value, "base64").toString("binary");
window.btoa ||= (value) => Buffer.from(value, "binary").toString("base64");
window.VERSORGUNGS_COMPASS_CONFIG = {
  dataMode: "api",
  apiBaseUrl: "https://gateway.example.invalid",
  apiCredentials: "include",
  authMode: "oidc",
  requireApiGateway: true
};

globalThis.fetch = async (input, options = {}) => {
  const url = new URL(String(input));
  requests.push({ url, options });
  if (url.pathname === "/api/activities/summary") {
    return {
      ok: true,
      status: 200,
      json: async () => ({ count: 12, from: url.searchParams.get("from"), to: url.searchParams.get("to") })
    };
  }
  const cursor = url.searchParams.get("cursor");
  return {
    ok: true,
    status: 200,
    json: async () => ({
      items: [{ id: cursor ? "activity-2" : "activity-1" }],
      nextOffset: cursor ? 20 : 10,
      hasMore: !cursor,
      nextCursor: cursor ? null : "opaque-cursor"
    })
  };
};

const dataServiceSource = fs.readFileSync(new URL("frontend/data/data-service.js", projectRoot), "utf8");
vm.runInThisContext(dataServiceSource, { filename: "data-service.js" });

const firstPage = await window.dataService.getActivities({
  limit: 250,
  eventKey: "contact.updated",
  category: "master_data",
  changedBy: "profile-1",
  q: "Berlin"
});
assert.deepEqual(firstPage.items, [{ id: "activity-1" }]);
assert.equal(firstPage.nextCursor, "opaque-cursor");
assert.equal(requests[0].url.origin, "https://gateway.example.invalid");
assert.equal(requests[0].url.pathname, "/api/activities");
assert.equal(requests[0].url.searchParams.get("limit"), "100", "Das Browserlimit muss auf 100 begrenzt werden.");
assert.equal(requests[0].url.searchParams.get("offset"), "0");
assert.equal(requests[0].url.searchParams.get("eventKey"), "contact.updated");
assert.equal(requests[0].url.searchParams.get("category"), "master_data");
assert.equal(requests[0].url.searchParams.get("changedBy"), "profile-1");
assert.equal(requests[0].url.searchParams.get("q"), "Berlin");
assert.equal(requests[0].options.credentials, "include");
assert.equal(requests[0].options.headers.Authorization, undefined, "Der Browser darf kein Datenbanktoken erzeugen.");

const cursorPage = await window.dataService.getActivities({ limit: 10, cursor: firstPage.nextCursor });
assert.deepEqual(cursorPage.items, [{ id: "activity-2" }]);
assert.equal(requests[1].url.searchParams.get("cursor"), "opaque-cursor");
assert.equal(requests[1].url.searchParams.has("offset"), false, "Der opake Cursor traegt den Folgeoffset serverseitig.");

await window.dataService.getActivities({ limit: 10, offset: 10, cursor: firstPage.nextCursor });
assert.equal(requests[2].url.searchParams.get("offset"), "10", "Explizite Legacy-Offsets bleiben kompatibel.");

const summaryFrom = "2026-07-03T12:00:00.000Z";
const activitySummary = await window.dataService.getActivitySummary({ from: summaryFrom });
assert.equal(activitySummary.count, 12);
assert.equal(requests[3].url.pathname, "/api/activities/summary");
assert.equal(requests[3].url.searchParams.get("from"), summaryFrom);
assert.equal(requests[3].url.searchParams.has("limit"), false, "Die Übersicht darf keine Aktivitätsseiten im Browser zählen.");
assert.equal(requests[3].url.searchParams.has("offset"), false, "Die Übersicht darf keinen Listenoffset senden.");
assert.equal(requests[3].url.searchParams.has("cursor"), false, "Die Übersicht darf keinen Aktivitätscursor senden.");

await window.dataService.getContactChanges("contact/with space", {
  eventKey: "contact.updated",
  q: "Berlin"
});
assert.equal(requests[4].url.pathname, "/api/contacts/contact%2Fwith%20space/history");
assert.equal(requests[4].url.searchParams.get("eventKey"), "contact.updated");
assert.equal(requests[4].url.searchParams.get("q"), "Berlin");

const apiSource = fs.readFileSync(new URL("api/server.mjs", projectRoot), "utf8");
const filterSource = apiSource.slice(apiSource.indexOf("function activityMatchesFilters("), apiSource.indexOf("function sortActivities("));
const matchesFilters = vm.runInNewContext(filterSource + "\nactivityMatchesFilters");
const linkedVisit = { objectId: "visit-7", references: [{ type: "organization", id: "org-23" }] };
assert.equal(matchesFilters(linkedVisit, { q: "org-23" }), true);
assert.equal(matchesFilters(linkedVisit, { q: "org-2" }), false);
assert.equal(matchesFilters(linkedVisit, { q: "org-23", changedBy: "anderer-owner" }), false);
for (const pattern of [
  /const ACTIVITY_PAGE_SIZE = 500/,
  /function activityMatchesFilters\(/,
  /function legacyChangeVisibleAtSnapshot\(/,
  /function activityRowVisibleToRequest\(/,
  /function activityFiltersFromUrl\(/,
  /async function createActivityReadSources\(/,
  /async function countMergedActivities\(/,
  /while \(await nextMergedActivity\(sources\)\) count \+= 1/,
  /async function getActivitySummary\(/,
  /url\.pathname === "\/api\/activities\/summary"/,
  /async function assertContactHistoryVisible\(/,
  /function encodeActivityCursor\(/,
  /function decodeActivityCursor\(/,
  /pageParams\.set\("limit", String\(ACTIVITY_PAGE_SIZE\)\)/,
  /nextCursor: page\.hasMore \? encodeActivityCursor/,
  /skip: cursor \? 0 : offset/,
  /rawVisible: \(row\) => legacyChangeVisibleAtSnapshot/,
  /rawVisible: \(row\) => activityRowVisibleToRequest/
]) {
  assert.match(apiSource, pattern, `Der serverseitige Aktivitaetsvertrag fehlt: ${pattern}`);
}

const targetSchema = fs.readFileSync(
  new URL("deploy/postgres/pre-gematik/schema.sql", projectRoot),
  "utf8"
);
const targetGrants = fs.readFileSync(
  new URL("deploy/postgres/pre-gematik/grants.sql", projectRoot),
  "utf8"
);
assert.match(targetSchema, /changes_canonical_reference_pair_check/);
assert.match(targetSchema, /changes_activity_event_contact_fkey/);
assert.match(targetSchema, /foreign key \(contact_id, activity_event_id\)/);
assert.match(targetSchema, /activity_events_contact_reference_check/);
assert.match(targetSchema, /pre_gematik_activity_contact_references_match\("references", contact_id\)/);
assert.match(targetSchema, /contact_id text references public\.contacts\(id\) on delete restrict/);
assert.doesNotMatch(targetSchema, /auth\.uid\s*\(|create\s+policy|row\s+level\s+security/i);
assert.match(
  targetGrants,
  /grant select, insert on table public\.activity_events to :"runtime_role"/i,
  "Cloud SQL muss das Activity-Ledger ausschließlich lesend und append-only der NOLOGIN-API-Laufzeitrolle bereitstellen."
);
assert.match(
  targetGrants,
  /revoke all privileges on table public\.activity_events from :"runtime_role" cascade/i,
  "Cloud SQL muss bestehende Tabellenrechte und Grant Options der Laufzeitrolle vor dem Append-only-Grant entfernen."
);
assert.match(targetGrants, /revoke all privileges on table public\.activity_events from public/i);
assert.match(targetGrants, /revoke update, delete on table public\.activity_events from :"runtime_role"/i);
assert.match(
  targetGrants,
  /revoke all privileges on sequence public\.activity_events_id_seq from :"runtime_role" cascade/i
);
assert.doesNotMatch(
  targetGrants,
  /grant\s+[^;]*(?:update|delete)[^;]*on\s+table[^;]*public\.activity_events[^;]*to\s+:"runtime_role"/i,
  "Die API-Laufzeitrolle darf das Activity-Ledger weder verändern noch löschen."
);

console.log("Activity Pagination Test OK: Browser nutzt nur das API; Pagination, Filter, Cursor und Sichtbarkeit bleiben serverseitig abgesichert.");
