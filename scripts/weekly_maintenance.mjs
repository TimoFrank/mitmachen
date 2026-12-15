import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  parsePublicPoliticsDirectoryScript,
  PUBLIC_POLITICS_DIRECTORY_MAX_AGE_MS
} from "./update_public_politics_directory.mjs";

const repository = "TimoFrank/mitmachen";
const repoUrl = `https://github.com/${repository}`;
const marker = "<!-- weekly-maintenance:v1 -->";
const title = "Bitte offene Wartungspunkte prüfen";
// Beginn der bisherigen Überwachung am 15.12.2026 um 08:06 Uhr in Berlin.
const monitoringStart = Date.parse("2026-12-15T07:06:00Z");
const warningWindow = 8 * 24 * 60 * 60 * 1000;
const failures = new Map([
  ["failure", "fehlgeschlagen"],
  ["timed_out", "Zeitlimit erreicht"],
  ["startup_failure", "Start fehlgeschlagen"],
  ["action_required", "Freigabe oder Eingriff erforderlich"]
]);
const labels = new Map([
  [".github/workflows/repo-check.yml", "Repo check"],
  [".github/workflows/target-readiness.yml", "Target readiness"]
]);

// Ins öffentliche Issue gelangen nur feste Texte, geprüfte Nummern und ein
// undurchsichtiger Schlüssel je Problem. Keine Namen oder Texte aus PRs und Logs.
function key(...parts) {
  const hash = createHash("sha256").update(JSON.stringify(parts)).digest("hex");
  return `<!-- wartung-${hash.slice(0, 24)} -->`;
}

function positiveId(value) {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error("Ungültige GitHub-Nummer.");
  return value;
}

export function directoryNotice(source, now = Date.now()) {
  let expires;
  try {
    const payload = parsePublicPoliticsDirectoryScript(source);
    expires = Date.parse(payload.fetchedAt) + PUBLIC_POLITICS_DIRECTORY_MAX_AGE_MS;
  } catch {
    return { id: key("invalid", source), text: "Bitte prüfe die Bundestagsdaten jetzt. Der Datenstand ist zu alt oder ungültig." };
  }
  if (expires - now > warningWindow) return null;
  const deadline = new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin"
  }).format(expires);
  return {
    id: key("directory", expires),
    text: `Bitte aktualisiere die Bundestagsdaten vor dem ${deadline} Uhr (Berlin). Danach scheitert die Altersprüfung.`
  };
}

function matches(run, head) {
  if (run.head_sha !== head.sha || run.head_branch !== head.ref) return false;
  if (run.path === ".github/workflows/weekly-maintenance.yml") return false;
  if (run.event === "pull_request") {
    if (!head.pr) return false;
    if (run.pull_requests?.length) return run.pull_requests.some(pr => pr.number === head.pr);
    return Boolean(head.repo && run.head_repository?.full_name === head.repo);
  }
  return head.repo === repository && ["push", "schedule", "workflow_dispatch"].includes(run.event);
}

export function checkNotices(runs, head, previous = "") {
  const notices = [];
  const workflows = new Map();
  for (const run of runs.filter(run => matches(run, head))) {
    const workflow = positiveId(run.workflow_id);
    if (!workflows.has(workflow)) workflows.set(workflow, []);
    workflows.get(workflow).push(run);
  }

  for (const [workflow, history] of workflows) {
    // Eine Wiederholung eines alten Laufs darf einen neueren Lauf nicht verdrängen.
    history.sort((a, b) => b.id - a.id || b.run_attempt - a.run_attempt);
    const [latest] = history;
    if (latest.conclusion === "success") continue;
    const green = history.find(run => run.conclusion === "success");
    const id = key(head.pr ?? "main", head.sha, workflow, green?.id);
    const reason = latest.status === "completed" && failures.get(latest.conclusion);
    if (!reason && !previous.includes(id)) continue;
    const updated = Date.parse(latest.updated_at);
    if (!Number.isFinite(updated)) throw new Error("Ungültiger Zeitpunkt des Prüflaufs.");
    if (updated < monitoringStart) continue;
    const target = head.pr ? `[PR #${positiveId(head.pr)}](${repoUrl}/pull/${head.pr})` : "`main`";
    const label = labels.get(latest.path) ?? "GitHub-Prüfung";
    const href = `${repoUrl}/actions/runs/${positiveId(latest.id)}/attempts/${positiveId(latest.run_attempt)}`;
    notices.push({ id, text: `${target} – [${label}](${href}) – ${reason || "Nachprüfung steht aus"}.` });
  }
  return notices;
}

function issueBody(notices, directory) {
  const points = [directory, ...notices].filter(Boolean);
  const steps = [];
  if (directory) steps.push("Bundestagsdaten mit `npm run generate:public-politics-directory` aktualisieren und mit `npm run check:demo` prüfen.");
  if (notices.length) steps.push("Im verlinkten Lauf den ersten fehlerhaften Schritt prüfen. Ursache beheben oder eine nötige Freigabe klären.");
  steps.push("Änderungen per Pull Request prüfen lassen. Vor der Übergabe die erfolgreichen Prüfungen auf `main` bestätigen.");
  return [
    "**Bitte diese Woche prüfen.**", "",
    ...points.map(point => `- ${point.text} ${point.id}`),
    "", "### Lösungsplan", "",
    ...steps.map((step, index) => `${index + 1}. ${step}`),
    "", "Bitte keine Protokolle oder vertraulichen Details hier posten.", "", marker
  ].join("\n");
}

async function createIssue(api, body) {
  const created = await api("issues", "POST", { title, body, assignees: ["TimoFrank"] });
  if (!created.assignees.some(user => user.login === "TimoFrank")) throw new Error("Zuweisung fehlgeschlagen.");
}

async function syncIssue(api, issue, notices, directory, publish) {
  const points = [directory, ...notices].filter(Boolean);
  const path = issue && `issues/${positiveId(issue.number)}`;
  if (!points.length) {
    if (!issue) return "Kein neuer Wartungsbedarf.";
    if (publish) await api(path, "PATCH", { state: "closed", state_reason: "completed" });
    return "Wartungspunkte erledigt. Issue schließen.";
  }
  const body = issueBody(notices, directory);
  if (!publish) return body;
  if (!issue) {
    await createIssue(api, body);
    return "Wartungs-Issue angelegt.";
  }
  if (issue.body === body) return "Keine Änderung.";
  await api(path, "PATCH", { body });
  if (points.some(point => !issue.body.includes(point.id))) {
    await api(`${path}/comments`, "POST", { body: "Bitte prüfe die neuen Wartungspunkte im aktualisierten Lösungsplan oben." });
  }
  return "Wartungs-Issue aktualisiert.";
}

async function github(path, method = "GET", body) {
  const response = await fetch(`https://api.github.com/repos/${repository}/${path}`, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.GH_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error(`GitHub-API nicht verfügbar (HTTP ${response.status}).`);
  return response.json();
}

async function list(api, query) {
  const items = [];
  for (let page = 1; ; page++) {
    const response = await api(`${query}&per_page=100&page=${page}`);
    const batch = response.workflow_runs ?? response;
    if (!Array.isArray(batch)) throw new Error("Ungültige Liste.");
    items.push(...batch);
    if (batch.length < 100 || items.length === response.total_count) {
      if (items.length < response.total_count) throw new Error("Unvollständige Liste.");
      return items;
    }
  }
}

async function collect(api, issue, checkout) {
  const main = (await api("git/ref/heads/main")).object.sha;
  if (checkout && main !== checkout) throw new Error("Veralteter Checkout.");
  const pulls = await list(api, "pulls?state=open&base=main");
  const heads = [
    { sha: main, ref: "main", repo: repository },
    ...pulls.map(pr => ({ sha: pr.head.sha, ref: pr.head.ref, repo: pr.head.repo?.full_name, pr: positiveId(pr.number) }))
  ];
  const notices = [];
  for (const head of heads) {
    const runs = await list(api, `actions/runs?head_sha=${encodeURIComponent(head.sha)}`);
    notices.push(...checkNotices(runs, head, issue?.body));
  }
  return notices;
}

// Wenn die Laufhistorie und Issues noch erreichbar sind, einmal beim zweiten
// aufeinanderfolgenden Ausfall warnen. Bestehende Befunde bleiben offen.
async function reportGap(api, issue) {
  const path = "actions/workflows/weekly-maintenance.yml/runs?event=schedule&per_page=3";
  const { workflow_runs: [current, previous, earlier] } = await api(path);
  if (current?.run_attempt !== 1 || !failures.has(previous?.conclusion) || failures.has(earlier?.conclusion)) return;
  const warning = [
    "**Bitte die wöchentliche Wartung prüfen.** Zwei Abgleiche blieben unvollständig. Der Prüfstand ist unklar.",
    "1. Zugriff auf GitHub Actions, Pull Requests und Issues kontrollieren.",
    "2. Den Workflow „Wöchentliche Wartung“ auf `main` manuell als Vorschau starten."
  ].join("\n");
  if (issue) await api(`issues/${positiveId(issue.number)}/comments`, "POST", { body: warning });
  else await createIssue(api, `${warning}\n\n${marker}`);
}

export async function review(api, directory, publish = false, checkout) {
  const issues = await list(api, "issues?state=all&creator=github-actions%5Bbot%5D");
  const owned = issues.filter(item => item.user.login === "github-actions[bot]" &&
    !item.pull_request && item.body?.endsWith(marker));
  const issue = owned.find(item => item.state !== "closed");
  let notices;
  try {
    notices = await collect(api, issue, checkout);
  } catch (error) {
    if (publish) await reportGap(api, issue);
    throw error;
  }
  // Auch manuell geschlossene Punkte erst nach einer neuen Prüfung mit
  // zwischenzeitlichem Erfolg oder einem neuen Datenstand wieder melden.
  const closed = owned.filter(item => item.state === "closed");
  const active = point => !closed.some(item => item.body.includes(point.id));
  return syncIssue(api, issue, notices.filter(active), directory && active(directory) ? directory : null, publish);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const publish = process.env.GITHUB_EVENT_NAME === "schedule" &&
    process.env.GITHUB_REPOSITORY === repository && process.env.GITHUB_REF === "refs/heads/main";
  try {
    const data = readFileSync(new URL("../frontend/data/public-politics-directory.js", import.meta.url), "utf8");
    console.log(await review(github, directoryNotice(data), publish, process.env.GITHUB_SHA));
  } catch {
    console.error("Wartungsprüfung unvollständig. Bitte GitHub-Zugriff, Berechtigungen und aktuellen main-Stand prüfen.");
    process.exitCode = 1;
  }
}
