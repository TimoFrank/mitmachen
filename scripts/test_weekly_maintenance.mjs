import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkNotices, directoryNotice, review } from "./weekly_maintenance.mjs";

const repo = "TimoFrank/mitmachen";
const main = { ref: "main", sha: "a".repeat(40), repo };
const pr = { ref: "test", sha: "b".repeat(40), repo, pr: 17 };
const run = {
  workflow_id: 1, id: 101, run_attempt: 1, path: ".github/workflows/repo-check.yml",
  event: "schedule", head_sha: main.sha, head_branch: main.ref,
  status: "completed", conclusion: "failure", updated_at: "2026-12-21T08:00:00Z"
};
const prRun = {
  ...run, event: "pull_request", head_sha: pr.sha, head_branch: pr.ref, pull_requests: [{ number: pr.pr }]
};
const green = { ...run, id: 102, conclusion: "success" };
const bot = { login: "github-actions[bot]" };

function fixture() {
  const state = { issues: [], mainRuns: [], prRuns: [], writes: [] };
  state.api = async (path, method, data) => {
    if (method) {
      state.writes.push({ path, method, data });
      return { assignees: [{ login: "TimoFrank" }] };
    }
    if (path === "git/ref/heads/main") return { object: { sha: main.sha } };
    if (path.startsWith("pulls?state=open&base=main&")) {
      return [{ number: pr.pr, draft: true, head: { ...pr, repo: { full_name: repo } } }];
    }
    if (path.startsWith("issues?")) return state.issues;
    if (path.startsWith("actions/workflows/weekly-maintenance.yml/runs?")) {
      return { workflow_runs: [{ run_attempt: 1 }, ...(state.previous ?? [])] };
    }
    if (path.startsWith(`actions/runs?head_sha=${main.sha}&`)) return { workflow_runs: state.mainRuns };
    if (path.startsWith(`actions/runs?head_sha=${pr.sha}&`)) return { workflow_runs: state.prRuns };
    throw new Error("Unerwarteter API-Aufruf");
  };
  return state;
}

test("Nur aktuelle, relevante Fehler melden, einschließlich manueller Versuche", () => {
  for (const conclusion of ["failure", "timed_out", "startup_failure", "action_required"]) {
    const [point] = checkNotices([{ ...run, event: "workflow_dispatch", conclusion, run_attempt: 2 }], main);
    assert.match(point.text, /actions\/runs\/101\/attempts\/2/);
  }
  for (const patch of [
    { status: "in_progress" }, { conclusion: "cancelled" }, { conclusion: "skipped" },
    { head_sha: pr.sha }, { head_branch: "other" }, { updated_at: "2026-12-15T07:05:59Z" },
    { path: ".github/workflows/weekly-maintenance.yml" }
  ]) assert.deepEqual(checkNotices([{ ...run, ...patch }], main), []);
  assert.deepEqual(checkNotices([run, green, { ...run, run_attempt: 3 }], main), []);
  assert.deepEqual(checkNotices([run, { ...run, run_attempt: 2, conclusion: "success" }], main), []);
  assert.deepEqual(checkNotices([{ ...prRun, pull_requests: [{ number: 18 }] }], pr), []);
});

test("Datensatz rechtzeitig warnen und ungültige Daten ohne Rohtext melden", () => {
  const data = readFileSync(new URL("../frontend/data/public-politics-directory.js", import.meta.url), "utf8");
  const now = Date.now();
  const snapshot = days => data.replace(/"fetchedAt": "[^"]+"/, `"fetchedAt": "${new Date(now - days * 86400000).toISOString()}"`);
  assert.equal(directoryNotice(snapshot(0), now), null);
  assert.match(directoryNotice(snapshot(6), now).text, /vor dem .*Berlin/);
  assert.match(directoryNotice(snapshot(15), now).text, /zu alt oder ungültig/);
  assert.doesNotMatch(directoryNotice("unzulässiger Inhalt", now).text, /Inhalt/);
});

test("Vorschau und fehlerfreie Woche schreiben nichts", async () => {
  const state = fixture();
  await review(state.api, null, true);
  state.mainRuns = [run];
  assert.match(await review(state.api, null), /Repo check/);
  assert.deepEqual(state.writes, []);
});

test("Eine Zuweisung bündelt main, Entwürfe und neue Workflows ohne fremde Texte", async () => {
  const state = fixture();
  state.mainRuns = [run, { ...run, workflow_id: 2, path: ".github/workflows/target-readiness.yml" }];
  state.prRuns = [{ ...prRun, name: "@fremd", path: "intern", html_url: "https://fremd.example/" }];
  await review(state.api, null, true);
  assert.equal(state.writes.length, 1);
  const [{ path, data }] = state.writes;
  assert.equal(path, "issues");
  assert.deepEqual(data.assignees, ["TimoFrank"]);
  assert.match(data.body, /Repo check/);
  assert.match(data.body, /Target readiness/);
  assert.match(data.body, /PR #17.*GitHub-Prüfung/);
  assert.doesNotMatch(data.body, /fremd|intern/);
  assert.throws(() => checkNotices([{ ...run, id: "101) @fremd" }], main));
});

test("Nur der Bot verwaltet sein Issue. Erst ein neuer Fehler löst einen Hinweis aus", async () => {
  const state = fixture();
  state.mainRuns = [run];
  const body = await review(state.api, null);
  state.issues = [
    { number: 1, user: { login: "someone" }, body },
    { number: 2, user: bot, pull_request: {}, body },
    { number: 3, user: bot, body }
  ];
  await review(state.api, null, true);
  assert.deepEqual(state.writes, []);
  state.mainRuns = [{ ...run, id: 103 }];
  await review(state.api, null, true);
  assert.deepEqual(state.writes.map(call => call.path), ["issues/3"]);
  state.mainRuns.push(green);
  await review(state.api, null, true);
  assert.equal(state.writes.at(-1).path, "issues/3/comments");
  state.mainRuns = [{ ...run, status: "in_progress", conclusion: null }];
  await review(state.api, null, true);
  assert.notEqual(state.writes.at(-1).data.state, "closed");
  state.mainRuns = [green];
  await review(state.api, null, true);
  assert.equal(state.writes.at(-1).data.state, "closed");
});

test("Alle Seiten lesen und bei Ausfall nie Entwarnung geben", async () => {
  const state = fixture();
  const api = async path => {
    if (path.includes(main.sha)) {
      const runs = path.endsWith("page=1") ? Array(100).fill(run) : [green];
      return { workflow_runs: runs, total_count: 101 };
    }
    return state.api(path);
  };
  assert.match(await review(api, null), /Kein neuer/);
  state.mainRuns = [run];
  state.issues = [{ number: 1, user: bot, body: await review(state.api, null) }];
  await assert.rejects(review(state.api, null, true, pr.sha));
  await assert.rejects(review(async (...args) => {
    if (args[0].includes(pr.sha)) throw new Error("GitHub nicht erreichbar");
    return state.api(...args);
  }, null, true));
  assert.deepEqual(state.writes, []);
});

test("Geschlossene Punkte bleiben bis zu einem neuen Fehler stumm", async () => {
  const state = fixture();
  state.mainRuns = [run];
  state.issues = [{ number: 4, state: "closed", user: bot, body: await review(state.api, null) }];
  await review(state.api, null, true);
  assert.deepEqual(state.writes, []);
  state.mainRuns = [green, { ...run, id: 103 }];
  await review(state.api, null, true);
  assert.deepEqual(state.writes.map(call => call.path), ["issues"]);
});

test("Erst beim zweiten Ausfall einmal auf die Überwachungslücke hinweisen", async () => {
  const state = fixture();
  const api = async (...args) => {
    if (args[0].includes(pr.sha)) throw new Error("Zugriff fehlt");
    return state.api(...args);
  };
  state.previous = [green];
  await assert.rejects(review(api, null, true), /Zugriff fehlt/);
  assert.deepEqual(state.writes, []);
  state.previous = [run, green];
  await assert.rejects(review(api, null, true), /Zugriff fehlt/);
  const [{ data }] = state.writes;
  assert.match(data.body, /unvollständig/);
  assert.doesNotMatch(data.body, /Zugriff fehlt/);
  state.previous = [run, run];
  await assert.rejects(review(api, null, true), /Zugriff fehlt/);
  assert.equal(state.writes.length, 1);
});
