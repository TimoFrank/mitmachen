import assert from "node:assert/strict";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from "node:fs/promises";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parseHtmlAttributes, scanHtmlStartTags } from "./html_metadata_tags.cjs";
import { createGoogleStateStore } from "../api/google-state.mjs";
import { createGoogleSessions, sessionCookie, assertGoogleBrowserMutation, assertGoogleHostingEnvironment } from "../api/google-session.mjs";
import { createGoogleHostingHandler, safeReturnPath } from "../api/google-hosting.mjs";
import { validateIdentityConfiguration } from "../api/security-policy.mjs";
import { createPasswordResetBroker } from "../api/password-reset-broker.mjs";
import { renderGoogleServices } from "../deploy/google-hosting/render.mjs";
import { addBinding } from "../deploy/google-hosting/google-api.mjs";
import { demoAssetPaths, demoRoute, uploadDemoEntry, withDemoEntry } from "../deploy/google-hosting/hosting-demo-entry.mjs";

const now = Date.parse("2026-09-21T12:00:00Z");
const env = {
  NODE_ENV: "production", API_AUTH_MODE: "identity-platform", GOOGLE_HOSTING_ENABLED: "1",
  IAP_IDENTITY_MODE: "external", IAP_GCIP_PROJECT_ID: "example-project", IAP_GCIP_TENANT_ID: "",
  IAP_EXTERNAL_ACCESS_EXPIRES_AT: "2026-09-30T16:00:00Z",
  IAP_EXTERNAL_LOGIN_PAGE_URI: "https://example.invalid/anmelden", IAP_EXTERNAL_AUTH_API_KEY: "AIza" + "x".repeat(35)
};
const configuration = validateIdentityConfiguration(env, { nowMs: now });
assert.doesNotThrow(() => assertGoogleHostingEnvironment(env));
for (const name of ["FIREBASE_AUTH_EMULATOR_HOST", "FIREBASE_STORAGE_EMULATOR_HOST", "STORAGE_EMULATOR_HOST"]) {
  assert.throws(() => assertGoogleHostingEnvironment({ ...env, [name]: "localhost:9099" }));
}
const deployment = {
  project: "example-project", region: "europe-west3", revision: "a".repeat(40),
  image: "europe-west3-docker.pkg.dev/example-project/runtime/app@sha256:" + "b".repeat(64),
  origin: "https://example.invalid", appService: "compass-app", resetService: "compass-password-reset",
  network: "compass-vpc", subnet: "compass-run", sqlConnectionName: "example-project:europe-west3:compass-db",
  database: "compass", databaseUser: "compass_app", databaseSecret: { name: "database-password", version: 2 },
  smtpSecret: { name: "smtp-password", version: 3 }, stateBucket: "example-project-runtime-state",
  cartoSecret: { name: "carto-basemap-key", version: 1 },
  invitationBucket: "example-project-invitations", apiKey: env.IAP_EXTERNAL_AUTH_API_KEY,
  accessExpiresAt: env.IAP_EXTERNAL_ACCESS_EXPIRES_AT,
  buckets: { profiles: "profile-images", contacts: "contact-images", attachments: "contact-files", stakeholderLogos: "logos" }
};
const services = renderGoogleServices(deployment);
const appContainer = services.app.spec.template.spec.containers[0];
const adminDeployment = renderGoogleServices({ ...deployment, userAdministration: { databaseUser: "vk_user_admin_app", databaseSecret: { name: "user-admin-password", version: 1 } } });
const adminEnv = adminDeployment.app.spec.template.spec.containers[0].env;
assert.equal(adminEnv.find(v => v.name === "USER_ADMIN_ENABLED").value, "1");
assert.deepEqual(adminEnv.find(v => v.name === "USER_ADMIN_DB_PASSWORD").valueFrom.secretKeyRef, { name: "user-admin-password", key: "1" });
assert.equal(adminEnv.find(v => v.name === "USER_ADMIN_SMTP_PASSWORD").valueFrom.secretKeyRef.name, "smtp-password");
assert.equal(adminDeployment.reset.spec.template.spec.containers[0].env.some(v => v.name.startsWith("USER_ADMIN_")), false);
for (const userAdministration of [true, { databaseUser: "postgres", databaseSecret: { name: "admin-password", version: 1 } }, { databaseUser: "vk_user_admin_app", databaseSecret: { name: "admin-password", version: "latest" } }]) assert.throws(() => renderGoogleServices({ ...deployment, userAdministration }));

const resetContainer = services.reset.spec.template.spec.containers[0];
assert.equal(appContainer.env.find((value) => value.name === "GOOGLE_CUTOVER_MODE").value, "closed");
assert.equal(appContainer.env.find(value => value.name === "MAC_SYNC_ENABLED").value, "0");
assert.equal(renderGoogleServices({ ...deployment, macSyncEnabled: true }).app.spec.template.spec.containers[0].env.find(value => value.name === "MAC_SYNC_ENABLED").value, "1");
assert.throws(() => renderGoogleServices({ ...deployment, macSyncEnabled: "yes" }));
assert.equal(resetContainer.env.find((value) => value.name === "GOOGLE_CUTOVER_MODE").value, "closed");
assert.equal(appContainer.env.some((value) => value.name.includes("SMTP")), false);
assert.equal(resetContainer.env.some((value) => value.name.startsWith("DB_")), false);
assert.deepEqual(appContainer.env.find((value) => value.name === "CARTO_BASEMAP_API_KEY").valueFrom.secretKeyRef, { name: "carto-basemap-key", key: "1" });
assert.equal(resetContainer.env.some((value) => value.name === "CARTO_BASEMAP_API_KEY"), false);
assert.equal(services.app.spec.template.metadata.annotations["autoscaling.knative.dev/minScale"], "0");
assert.equal(services.app.spec.template.metadata.annotations["autoscaling.knative.dev/maxScale"], "2");
assert.equal(services.app.spec.template.metadata.annotations["run.googleapis.com/vpc-access-egress"], "private-ranges-only");
assert.equal(services.hosting.rewrites[0].run.serviceId, deployment.resetService);
assert.equal(services.hosting.rewrites[1].run.serviceId, deployment.appService);
const demoHosting = withDemoEntry(services.hosting);
const rootEntryPath = "/public/medien/versorgungs-startseite.html";
assert.equal(demoRoute, "/demo");
assert.deepEqual(demoHosting.rewrites[0], { glob: "/demo", path: "/demo-entry.html" });
assert.deepEqual(demoHosting.rewrites[1], { glob: "/", path: rootEntryPath });
assert.deepEqual(demoHosting.redirects, ["/Demo", "/Demo/", "/demo/"].map(glob => ({
  glob, location: "/demo", statusCode: 302
})));
assert.equal(demoHosting.redirects.some(rule => rule.glob === demoRoute), false);
assert.deepEqual(demoHosting.rewrites.slice(2), services.hosting.rewrites);
assert.deepEqual(demoHosting.headers[2], { glob: "/demo/manifest.webmanifest", headers: { "Content-Type": "application/manifest+json" } });
const rootHeaderRules = demoHosting.headers.slice(3, 5);
assert.deepEqual(rootHeaderRules.map(rule => rule.glob), ["/", rootEntryPath]);
assert.deepEqual(rootHeaderRules[0].headers, rootHeaderRules[1].headers);
assert.deepEqual(demoHosting.headers.slice(5), services.hosting.headers);
assert.deepEqual(withDemoEntry(demoHosting), demoHosting);
assert.throws(() => withDemoEntry({ rewrites: [{ glob: "/Demo", run: { serviceId: deployment.appService } }] }));
const demoOrigin = "https://versorgungs-kompass-demo.web.app/";
const previousDemoOrigin = "https://timofrank.github.io/mitmachen/";
const entryPaths = [demoRoute, "/demo-entry.html"];
const entryCsp = `default-src 'none'; style-src 'self'; img-src 'self'; manifest-src 'self'; frame-src ${demoOrigin}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
assert.deepEqual(demoHosting.headers.slice(0, 2).map(rule => rule.glob), entryPaths);
assert.ok(demoHosting.headers.slice(0, 2).every(rule => rule.headers["Content-Security-Policy"] === entryCsp));
const retainedRedirect = { glob: "/hilfe", location: "/kontakt", statusCode: 302 };
const expectedMigratedHosting = withDemoEntry({ ...services.hosting, redirects: [retainedRedirect] });
for (const origin of [demoOrigin, previousDemoOrigin]) {
  const previousDemoHeaders = entryPaths.map(glob => ({
    glob,
    headers: {
      "Content-Security-Policy": `default-src 'none'; style-src 'self'; frame-src ${origin}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY"
    }
  }));
  assert.deepEqual(withDemoEntry({ ...demoHosting, headers: [...previousDemoHeaders, ...services.hosting.headers] }), demoHosting);
  const legacyConfig = {
    ...services.hosting,
    redirects: ["/Demo/", "/demo", "/demo/"].map(glob => ({ glob, location: "/Demo", statusCode: 302 })).concat(retainedRedirect),
    rewrites: [{ glob: "/Demo", path: "/demo-entry.html" }, ...services.hosting.rewrites],
    headers: previousDemoHeaders.map(rule => ({
      ...rule,
      glob: rule.glob === demoRoute ? "/Demo" : rule.glob
    })).concat(services.hosting.headers)
  };
  const unchangedLegacyConfig = structuredClone(legacyConfig);
  const migratedHosting = withDemoEntry(legacyConfig);
  assert.deepEqual(migratedHosting, expectedMigratedHosting);
  assert.deepEqual(legacyConfig, unchangedLegacyConfig);
  assert.deepEqual(withDemoEntry(migratedHosting), migratedHosting);
  assert.equal(migratedHosting.rewrites.some(rule => rule.glob === "/Demo"), false);
  assert.equal(migratedHosting.headers.some(rule => rule.glob === "/Demo"), false);
}
for (const conflict of [
  { redirects: [{ glob: "/", location: "/woanders", statusCode: 302 }] },
  { redirects: [{ glob: rootEntryPath, location: "/woanders", statusCode: 302 }] },
  { rewrites: [{ glob: "/", run: { serviceId: deployment.appService } }] },
  { rewrites: [{ glob: rootEntryPath, path: "/woanders.html" }] },
  { headers: [{ glob: "/", headers: { "Cache-Control": "public" } }] },
  { headers: [{ glob: rootEntryPath, headers: { "Content-Security-Policy": "default-src *" } }] },
  { redirects: [{ glob: "/demo", location: "/anderes-ziel", statusCode: 302 }] },
  { redirects: [{ glob: "/Demo/", location: "/Demo", statusCode: 301 }] },
  { redirects: [{ glob: "/demo/medien/teilen-v3.png", location: "/anderes-ziel", statusCode: 302 }] },
  { rewrites: [{ glob: "/demo", run: { serviceId: deployment.appService } }] },
  { rewrites: [{ glob: "/Demo/", run: { serviceId: deployment.appService } }] },
  { rewrites: [{ glob: "/demo/", run: { serviceId: deployment.appService } }] },
  { rewrites: [{ glob: "/demo/manifest.webmanifest", run: { serviceId: deployment.appService } }] },
  { headers: [{ ...demoHosting.headers[0], headers: { ...demoHosting.headers[0].headers, "Referrer-Policy": "origin" } }] },
  { headers: [{ glob: "/demo/manifest.webmanifest", headers: { "Content-Type": "text/html" } }] },
  { headers: [{ ...demoHosting.headers[0], glob: "/Demo", headers: { ...demoHosting.headers[0].headers, "Referrer-Policy": "origin" } }] }
]) assert.throws(() => withDemoEntry(conflict), /bereits anders belegt/u);
const testVersion = "sites/test-site/versions/test-version";
const hostingApiBase = "https://firebasehosting.googleapis.com/v1beta1";
const testUpload = `https://upload-firebasehosting.googleapis.com/upload/${testVersion}/files`;
const retainedPath = "/__/firebase/init.js";
const retainedHash = "f".repeat(64);
const demoEntryPath = "/demo-entry.html";
const manifestPath = "/demo/manifest.webmanifest";
const previousBannerPath = "/demo/medien/teilen-v3.png";
const bannerPath = "/public/media/social/versorgungs-kompass-v1.png";
const markPath = "/demo/medien/rundkompass.svg";
const pngSizes = { "32": 32, "180": 180, "192": 192, "512": 512, "maskable-512": 512 };
const pngPath = name => `/demo/medien/rundkompass-${name}.png`;
assert.deepEqual(new Set(demoAssetPaths), new Set([
  rootEntryPath, demoEntryPath, "/demo-entry.css", manifestPath, previousBannerPath, bannerPath, markPath, ...Object.keys(pngSizes).map(pngPath)
]));
assert.equal(demoAssetPaths.includes("/index.html"), false);
const uploads = new Map();
const pathsByHash = new Map();
await uploadDemoEntry(async (url, options) => {
  if (url === `${hostingApiBase}/${testVersion}:populateFiles`) {
    assert.equal(options.body.files[retainedPath], retainedHash);
    for (const file of demoAssetPaths) pathsByHash.set(options.body.files[file], file);
    return { uploadUrl: testUpload, uploadRequiredHashes: [...pathsByHash.keys()] };
  }
  assert.equal(options.binary, true);
  const hash = createHash("sha256").update(options.body).digest("hex");
  assert.equal(url, `${testUpload}/${hash}`);
  uploads.set(pathsByHash.get(hash), gunzipSync(options.body));
}, hostingApiBase, testVersion, { [retainedPath]: retainedHash }, deployment.origin);
assert.deepEqual(new Set(uploads.keys()), new Set(demoAssetPaths));
const html = uploads.get(demoEntryPath).toString("utf8");
assert.match(html, /<iframe[^>]+src="https:\/\/versorgungs-kompass-demo\.web\.app\/"/u);
assert.match(html, /sandbox="[^"]*allow-same-origin/u);
assert.doesNotMatch(html, /allow-top-navigation|<style|<script\b/u);
const tags = Array.from(html.matchAll(/<(?:meta|link)\s+([^>]+)>/gu), ([, attributes]) =>
  Object.fromEntries(Array.from(attributes.matchAll(/([\w:-]+)="([^"]*)"/gu), ([, key, value]) => [key, value])));
const meta = key => tags.find(tag => tag.property === key || tag.name === key)?.content;
const domain = "https://versorgungs-kompass.de";
const demoTitle = "Versorgungs-Kompass | Demo";
assert.ok(html.includes(`<title>${demoTitle}</title>`));
assert.equal(meta("og:title"), demoTitle);
assert.equal(meta("twitter:title"), demoTitle);
for (const key of ["description", "og:description", "twitter:description"]) {
  assert.equal(meta(key), "Entdecke auf der Karte, wer wo an der Versorgung mitwirkt. Finde Ansprechpersonen und plane Hospitationen oder Workshops.", key);
}
assert.equal(meta("og:url"), domain + demoRoute);
assert.equal(meta("og:image"), domain + bannerPath);
assert.equal(meta("twitter:image"), domain + bannerPath);
assert.equal(meta("og:image:alt"), "Versorgungs-Kompass. Gemeinsam mit der Versorgung arbeiten. Rechts die Deutschlandkarte mit Kontaktorten.");
assert.equal(meta("twitter:image:alt"), meta("og:image:alt"));
assert.equal(meta("twitter:card"), "summary_large_image");
for (const [rel, file] of [["manifest", manifestPath], ["icon", markPath], ["icon", pngPath("32")], ["apple-touch-icon", pngPath("180")]]) {
  assert.ok(tags.some(tag => tag.rel === rel && new URL(tag.href, domain + demoRoute).href === domain + file), file);
}
const manifest = JSON.parse(uploads.get(manifestPath));
assert.deepEqual([manifest.id, manifest.start_url, manifest.scope, manifest.display], [demoRoute, demoRoute, demoRoute, "standalone"]);
for (const [name, purpose] of [["192", "any"], ["512", "any"], ["maskable-512", "maskable"]]) {
  const size = pngSizes[name];
  assert.ok(manifest.icons.some(icon => new URL(icon.src, domain + manifestPath).href === domain + pngPath(name)
    && icon.sizes === `${size}x${size}` && (icon.purpose || "any") === purpose && icon.type === "image/png"), name);
}
for (const [name, size] of Object.entries(pngSizes)) {
  const png = uploads.get(pngPath(name));
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size, size]);
}
assert.deepEqual(uploads.get(previousBannerPath), await readFile(new URL("../public/media/social/mitmachen-share-v3.png", import.meta.url)));
const banner = uploads.get(bannerPath);
assert.deepEqual(banner, await readFile(new URL("../deploy/google-hosting/share/versorgungs-kompass-v1.png", import.meta.url)));
assert.equal(banner.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
assert.deepEqual([banner.readUInt32BE(16), banner.readUInt32BE(20)], [1200, 630]);
assert.deepEqual(uploads.get(markPath), await readFile(new URL("../frontend/pages/brand/versorgungs-kompass/mark.svg", import.meta.url)));
await assert.rejects(uploadDemoEntry(async (_url, options) => ({
  uploadUrl: "https://example.invalid/files", uploadRequiredHashes: [options.body.files[demoEntryPath]]
}), hostingApiBase, testVersion), /unerwarteten Datei-Upload/u);
for (const service of [services.app, services.reset]) {
  const memoryMi = service.spec.template.spec.containers.reduce((sum, container) => sum + Number.parseInt(container.resources.limits.memory, 10), 0);
  assert.ok(memoryMi >= 512, "Die zweite Cloud-Run-Ausführungsumgebung benötigt insgesamt mindestens 512 MiB.");
}
const resetIngressHost = "compass-password-reset-example-ey.a.run.app";
const opened = renderGoogleServices({ ...deployment, cutoverMode: "open", resetIngressHost });
assert.throws(() => renderGoogleServices({ ...deployment, cartoSecret: undefined, cutoverMode: "open", resetIngressHost }));
assert.doesNotThrow(() => renderGoogleServices({ ...deployment, cartoSecret: undefined }));
assert.throws(() => renderGoogleServices({ ...deployment, cartoSecret: { name: "carto-basemap-key", version: "latest" } }));
assert.throws(() => renderGoogleServices({ ...deployment, cartoSecret: { name: "../other", version: 1 } }));
assert.equal(opened.reset.spec.template.spec.containers[0].env.find((value) => value.name === "PASSWORD_RESET_CLOUD_RUN_HOST").value, resetIngressHost);
for (const changes of [
  { cutoverMode: "open" }, { resetIngressHost: "*.run.app" },
  { resetIngressHost: "other-service-example-ey.a.run.app" },
  { resetIngressHost: `${resetIngressHost}.attacker.invalid` }
]) assert.throws(() => renderGoogleServices({ ...deployment, ...changes }));
for (const changes of [{ image: deployment.image.split("@")[0] + ":latest" }, { region: "us-central1" }, { databaseSecret: { name: "database-password", version: "latest" } }, { cutoverMode: "unknown" }]) {
  assert.throws(() => renderGoogleServices({ ...deployment, ...changes }));
}
const previousPolicy = { etag: "unchanged", bindings: [{ role: "roles/storage.objectUser", members: ["serviceAccount:previous@example.invalid"] }] };
addBinding(previousPolicy, "roles/storage.objectUser", "serviceAccount:new@example.invalid");
addBinding(previousPolicy, "roles/storage.objectUser", "serviceAccount:new@example.invalid");
assert.deepEqual(previousPolicy.bindings[0].members, ["serviceAccount:previous@example.invalid", "serviceAccount:new@example.invalid"]);
assert.equal(previousPolicy.etag, "unchanged");
for (const override of [{ GOOGLE_HOSTING_ENABLED: "0" }, { IAP_IDENTITY_MODE: "iam" }, { API_AUTH_ALLOW_DEV_PROFILE: "1" }]) {
  assert.throws(() => validateIdentityConfiguration({ ...env, ...override }, { nowMs: now }));
}
const revoked = new Set();
let identityChanges = {};
let disabled = false;
const token = "header.payload.signature";
const claims = {
  uid: "stable-subject", sub: "stable-subject", aud: "example-project", email: "synthetic@example.invalid", email_verified: true,
  auth_time: now / 1000, firebase: { sign_in_provider: "password" }
};
const auth = {
  async verifySessionCookie(value, checkRevoked) {
    assert.equal(checkRevoked, true);
    if (disabled || value !== token) throw new Error("invalid");
    return { ...claims, iss: "https://session.firebase.google.com/example-project", ...identityChanges };
  },
  async verifyIdToken(value, checkRevoked) {
    assert.equal(checkRevoked, true);
    if (disabled || value !== "fresh-id-token") throw new Error("invalid");
    return { ...claims, iss: "https://securetoken.google.com/example-project", ...identityChanges };
  },
  async createSessionCookie(value, options) {
    assert.equal(value, "fresh-id-token"); assert.ok(options.expiresIn <= 8 * 3_600_000); return token;
  }
};
const state = { isRevoked: async (cookie) => revoked.has(cookie), revoke: async (cookie) => revoked.add(cookie), consume: async () => true };
const sessions = createGoogleSessions({ auth, state, configuration, now: () => now });
const request = () => ({ headers: { cookie: `__session=${token}` } });
const verified = await sessions.verify(request());
assert.equal(verified.iss, "https://cloud.google.com/iap");
assert.equal(verified.sub, "securetoken.google.com/example-project:stable-subject");
assert.equal((await sessions.create("fresh-id-token")).seconds, 28_800);
for (const change of [
  { iss: "https://session.firebase.google.com/other-project" }, { aud: "other-project" },
  { sub: "other-user" }, { email_verified: false }, { firebase: { sign_in_provider: "anonymous" } },
  { firebase: { sign_in_provider: "password", tenant: "wrong-tenant" } }
]) {
  identityChanges = change;
  await assert.rejects(() => sessions.verify(request()));
}
identityChanges = { auth_time: now / 1000 - 301 };
await assert.rejects(() => sessions.create("fresh-id-token"));
identityChanges = {};
disabled = true;
await assert.rejects(() => sessions.verify(request()));
disabled = false;
await sessions.logout(request());
await assert.rejects(() => sessions.verify(request()));
revoked.clear();
await assert.rejects(() => createGoogleSessions({ auth, state: { isRevoked: async () => { throw new Error("storage unavailable"); } }, configuration, now: () => now }).verify(request()));
for (const cookie of ["", "__session=a.b.c; __session=x.y.z", "__session=unsigned", "iap=header.payload.signature"]) {
  assert.throws(() => sessionCookie({ headers: { cookie } }));
}
for (const headers of [{}, { origin: "https://attacker.invalid", "content-type": "application/json" }, { origin: "https://example.invalid", "content-type": "text/plain" }]) {
  assert.throws(() => assertGoogleBrowserMutation({ headers }, "https://example.invalid"));
}
for (const value of ["//attacker.invalid/path", "https://attacker.invalid", "/\\attacker.invalid", "/anmelden", "/api/export"]) assert.equal(safeReturnPath(value), "/start");
assert.equal(safeReturnPath("/versorgung/kontakte?query=test#detail"), "/versorgung/kontakte?query=test#detail");
assert.equal(safeReturnPath("/mac-abgleich?code=synthetic-pairing-code"), "/mac-abgleich?code=synthetic-pairing-code");
const hospitationPaths = ["/hospitationskompass", "/hospitationskompass/", "/hospitationskompass/termine", "/hospitationskompass/framework", "/hospitationskompass/fragebogen", "/hospitationskompass/beobachtungen", "/hospitationskompass/muster", "/hospitationskompass/dashboard", "/hospitationskompass/profil", "/hospitationskompass/personen/versorgung/test-person", "/hospitationskompass/organisationen/versorgung/test-organization"];
for (const url of ["/formate/einladungen", "/formate/archiv"]) assert.equal(safeReturnPath(url), url);
assert.equal(safeReturnPath("/formate/unbekannt"), "/start");
for (const value of hospitationPaths) assert.equal(safeReturnPath(value), value);
for (const value of ["/hospitationskompass-unbekannt", "/hospitationskompass/api/export", "/hospitationskompass/unbekannt"]) assert.equal(safeReturnPath(value), "/start");

const objects = new Map();
let generation = 0;
const bucket = { file(name) { return {
  async getMetadata() { if (!objects.has(name)) throw { code: 404 }; return [objects.get(name)]; },
  async save(content, options) {
    const expected = options.preconditionOpts?.ifGenerationMatch;
    if (expected != null && expected !== (objects.get(name)?.generation || 0)) throw { code: 412 };
    objects.set(name, { generation: ++generation, metadata: options.metadata?.metadata });
  },
  async exists() { return [objects.has(name)]; }
}; } };
const store1 = createGoogleStateStore({ bucket, now: () => now });
const store2 = createGoogleStateStore({ bucket, now: () => now });
const limits = await Promise.all(Array.from({ length: 8 }, (_, index) => (index % 2 ? store1 : store2).consume("shared", 3, 60_000)));
assert.equal(limits.filter(Boolean).length, 3, "Mehrere Instanzen dürfen die gemeinsame Grenze nicht überschreiten.");
await store1.revoke(token);
assert.equal(await store2.isRevoked(token), true);
assert.ok([...objects.keys()].every((name) => !name.includes("synthetic") && !name.includes(token)));
await assert.rejects(() => createGoogleStateStore({ bucket: { file() { return { getMetadata: async () => { throw { code: 403 }; } }; } } }).consume("fail", 2, 60_000));

let finishDelivery;
let deliveryStarted;
const started = new Promise((resolve) => { deliveryStarted = resolve; });
const broker = createPasswordResetBroker({
  identityClient: { lookupByEmail: async () => ({ localId: "test", email: "test@example.invalid", emailVerified: true, providerUserInfo: [{ providerId: "password", email: "test@example.invalid" }], passwordHash: "hash" }), generatePasswordResetActionUrl: async () => "https://example.invalid/action" },
  sendPasswordResetEmail: async () => { deliveryStarted(); await new Promise((resolve) => { finishDelivery = resolve; }); },
  awaitDelivery: true, minimumResponseMs: 0, rateLimiter: { allow: async () => true }
});
let completed = false;
const delivery = broker.request({ email: "test@example.invalid", clientIp: "127.0.0.1" }).then(() => { completed = true; });
await Promise.race([started, new Promise((_, reject) => setTimeout(() => reject(new Error("Versand nicht gestartet")), 2000))]);
assert.equal(completed, false, "Cloud Run darf nicht vor Ende des Versands antworten.");
finishDelivery(); await delivery; assert.equal(completed, true);

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
await mkdir(dist, { recursive: true });
const directory = await mkdtemp(path.join(dist, ".google-hosting-test-"));
const cartoBasemapApiKey = 'synthetic-key-";window.injected=true;//';
assert.throws(() => createGoogleHostingHandler({ root: directory, origin: "https://example.invalid", cutoverMode: "open" }));
const server = http.createServer(createGoogleHostingHandler({
  apiHandler: async (req, res) => { await sessions.verify(req); res.end("protected-api"); },
  resolveProfile: (req) => sessions.verify(req), sessions, state,
  root: directory, origin: "https://example.invalid", cutoverMode: "open", cartoBasemapApiKey
}));
try {
  execFileSync(process.execPath, [fileURLToPath(new URL("./build_google_hosting.mjs", import.meta.url)), "--output", directory], {
    env: { ...process.env, ...env, API_BASE_URL: deployment.origin }
  });
  await writeFile(path.join(directory, "versorgungs-kompass.html"), "protected-app");
  await writeFile(path.join(directory, "mac-sync.html"), "protected-mac-pairing");
  const runtimeFile = path.join(directory, "data/runtime-config.js");
  const originalRuntime = 'window.VERSORGUNGS_COMPASS_CONFIG = Object.freeze({dataMode:"api", requireApiGateway:true});';
  await writeFile(runtimeFile, originalRuntime);
  await symlink("/etc/passwd", path.join(directory, "escape.txt"));
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  const publicResponse = await fetch(base);
  assert.equal(publicResponse.status, 200);
  assert.match(publicResponse.headers.get("cache-control"), /no-store/u);
  const publicHtml = await publicResponse.text();
  assert.equal(uploads.get(rootEntryPath).toString("utf8"), publicHtml);
  const firebaseRootHeaders = new Headers(rootHeaderRules[0].headers);
  assert.deepEqual([...firebaseRootHeaders.keys()], ["cache-control", "content-security-policy", "cross-origin-opener-policy",
    "cross-origin-resource-policy", "permissions-policy", "referrer-policy", "strict-transport-security",
    "vary", "x-content-type-options"]);
  for (const [name, value] of firebaseRootHeaders) {
    if (name === "vary") {
      const tokens = publicResponse.headers.get(name).split(",").map(token => token.trim().toLowerCase());
      const firebaseTokens = value.split(",").map(token => token.trim().toLowerCase());
      assert.deepEqual(new Set(firebaseTokens), new Set([...tokens, "need-authorization", "x-fh-requested-host"]));
    } else {
      assert.equal(publicResponse.headers.get(name), value, name);
    }
  }
  assert.match(publicHtml, /<title>Versorgungs-Kompass<\/title>/u);
  assert.match(publicHtml, /<body data-public-entry="home">/u);
  const rootTags = scanHtmlStartTags(publicHtml, ["meta", "link"]).map(tag => parseHtmlAttributes(tag).values);
  const rootUrl = new URL("/", deployment.origin).href;
  const imageUrl = new URL(bannerPath, deployment.origin).href;
  assert.deepEqual(rootTags.filter(tag => tag.rel === "canonical").map(tag => tag.href), [rootUrl]);
  for (const [key, expected] of Object.entries({
    description: "Kontakte finden und Hospitationen planen.", "og:url": rootUrl,
    "og:site_name": "Versorgungs-Kompass", "og:title": "Versorgungs-Kompass", "twitter:title": "Versorgungs-Kompass",
    "og:description": "Kontakte finden und Hospitationen planen.", "twitter:description": "Kontakte finden und Hospitationen planen.",
    "og:image": imageUrl, "og:image:secure_url": imageUrl, "twitter:image": imageUrl,
    "og:image:alt": meta("og:image:alt"), "twitter:image:alt": meta("og:image:alt")
  })) {
    assert.deepEqual(rootTags.filter(tag => tag.name === key || tag.property === key).map(tag => tag.content), [expected], key);
  }
  const imageResponse = await fetch(base + bannerPath);
  assert.equal(imageResponse.status, 200);
  assert.equal(imageResponse.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), banner);
  for (const route of ["/", bannerPath]) {
    const head = await fetch(base + route, { method: "HEAD", redirect: "manual" });
    assert.equal(head.status, 200);
    assert.ok(Number(head.headers.get("content-length")) > 0);
    assert.equal(await head.text(), "");
  }
  const denied = await fetch(base + "/start", { redirect: "manual", headers: { "x-goog-iap-jwt-assertion": token, "x-auth-request-user": "admin" } });
  assert.equal(denied.status, 302);
  assert.match(denied.headers.get("location"), /^\/anmelden\?/u);
  assert.equal((await fetch(base + "/api/session")).status, 401);
  const permitted = await fetch(base + "/start", { headers: request().headers });
  assert.equal(await permitted.text(), "protected-app");
  const deniedPairing = await fetch(base + "/mac-abgleich?code=synthetic-pairing-code", { redirect: "manual" });
  assert.equal(deniedPairing.status, 302);
  assert.equal(new URL(deniedPairing.headers.get("location"), base).searchParams.get("return"), "/mac-abgleich?code=synthetic-pairing-code");
  assert.equal(await (await fetch(base + "/mac-abgleich", { headers: request().headers })).text(), "protected-mac-pairing");
  for (const pathname of hospitationPaths) {
    const anonymous = await fetch(base + pathname, { redirect: "manual" });
    assert.equal(anonymous.status, 302);
    assert.equal(anonymous.headers.get("location"), `/anmelden?return=${encodeURIComponent(pathname)}`);
    const authenticated = await fetch(base + pathname, { headers: request().headers });
    assert.equal(authenticated.status, 200);
    assert.equal(await authenticated.text(), "protected-app");
  }
  assert.equal((await fetch(base + "/hospitationskompass/unbekannt", { headers: request().headers })).status, 404);
  assert.equal(permitted.headers.get("referrer-policy"), "no-referrer");
  const anonymousConfig = await fetch(base + "/data/runtime-config.js", { redirect: "manual" });
  assert.equal(anonymousConfig.status, 302);
  assert.equal((await anonymousConfig.text()).includes(cartoBasemapApiKey), false);
  const runtimeResponse = await fetch(base + "/data/runtime-config.js", { headers: request().headers });
  const context = { window: {} };
  vm.runInNewContext(await runtimeResponse.text(), context, { timeout: 1000 });
  assert.equal(context.window.VERSORGUNGS_COMPASS_CONFIG.cartoBasemapApiKey, cartoBasemapApiKey);
  assert.equal(context.window.VERSORGUNGS_COMPASS_CONFIG.requireApiGateway, true);
  assert.equal(context.window.VERSORGUNGS_COMPASS_CONFIG.macSyncEnabled, false);
  assert.equal(Object.isFrozen(context.window.VERSORGUNGS_COMPASS_CONFIG), true);
  assert.equal(context.window.injected, undefined, "Schlüsseldaten dürfen nicht als JavaScript ausgeführt werden.");
  assert.match(runtimeResponse.headers.get("cache-control"), /private, no-store/u);
  assert.equal(await readFile(runtimeFile, "utf8"), originalRuntime, "Das Image-Artefakt bleibt unverändert.");
  assert.equal((await fetch(base + "/escape.txt", { headers: request().headers })).status, 404);
  assert.equal((await fetch(base + "/api/auth/session", { method: "POST", body: '{}' })).status, 403);
  const loggedIn = await fetch(base + "/api/auth/session", { method: "POST", headers: { origin: "https://example.invalid", "content-type": "application/json" }, body: JSON.stringify({ idToken: "fresh-id-token" }) });
  assert.equal(loggedIn.status, 200);
  assert.match(loggedIn.headers.get("set-cookie"), /Secure; HttpOnly; SameSite=Lax/u);
} finally {
  server.closeAllConnections(); await new Promise((resolve) => server.close(resolve));
  await rm(directory, { recursive: true, force: true });
}
console.log("Google Hosting: Identität, Sperrung, CSRF, gemeinsame Limits, wartender Mailversand und HTTP-Grenzen erfolgreich.");
