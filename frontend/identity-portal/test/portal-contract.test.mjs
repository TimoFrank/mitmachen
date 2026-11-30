import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const appSource = await readFile(new URL("../src/app.jsx", import.meta.url), "utf8");
const actionSource = await readFile(new URL("../src/action.jsx", import.meta.url), "utf8");
const invitationSource = await readFile(
  new URL("../src/password-invitation.js", import.meta.url),
  "utf8"
);
const shellSource = await readFile(new URL("../src/shell.jsx", import.meta.url), "utf8");
const signInHtml = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const actionHtml = await readFile(
  new URL("../public/konto/passwort-festlegen/index.html", import.meta.url),
  "utf8"
);
const previewServerSource = await readFile(
  new URL("../scripts/serve.mjs", import.meta.url),
  "utf8"
);

test("sends only the canonical origin to the restricted Google APIs", () => {
  for (const portalHtml of [signInHtml, actionHtml]) {
    assert.match(portalHtml, /<meta name="referrer" content="strict-origin">/u);
    assert.doesNotMatch(portalHtml, /<meta name="referrer" content="no-referrer">/u);
  }
  assert.match(
    previewServerSource,
    /extension === "\.html" \? "strict-origin" : "no-referrer"/u
  );
});

test("routes a bare sign-in bookmark through the protected application", () => {
  assert.match(
    appSource,
    /window\.location\.pathname === "\/anmelden"[\s\S]*window\.location\.search === ""[\s\S]*window\.location\.hash === ""[\s\S]*window\.location\.replace\("\/start"\)/u
  );
});

test("offers only the approved Google and password sign-in operations", () => {
  assert.match(appSource, /signInWithPopup/u);
  assert.match(appSource, /signInWithEmailAndPassword/u);
  assert.match(appSource, /requestPasswordResetEmail/u);
  assert.match(appSource, /Wenn die Adresse zu einem freigeschalteten Konto gehört/u);
  assert.doesNotMatch(
    appSource,
    /createUserWithEmailAndPassword|sendSignInLinkToEmail|sendPasswordResetEmail|linkWithCredential/u
  );
  assert.doesNotMatch(appSource, /Kein Konto|Konto nicht gefunden|user-not-found/u);
});

test("identifies the Versorgungs-Kompass during sign-in, password setup and loading", () => {
  for (const [html, task] of [
    [signInHtml, "Anmelden"],
    [actionHtml, "Passwort festlegen"]
  ]) {
    const title = html.match(/<title>([^<]+)<\/title>/u)?.[1] ?? "";
    assert.ok(title.includes(task) && title.includes("Versorgungs-Kompass"));
    const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/u)?.[1] ?? "";
    assert.match(body, />\s*Versorgungs-Kompass\s*</u, "Die Ladeansicht muss das Produkt benennen.");
  }
  for (const source of [appSource, actionSource]) {
    assert.equal(
      (source.match(/<PortalShell\b/gu) ?? []).length,
      2,
      "Anmeldung, Passwortseite und ihre Statusmeldungen müssen die gemeinsame Ansicht verwenden."
    );
  }
  for (const source of [shellSource, appSource, actionSource, signInHtml, actionHtml]) {
    assert.doesNotMatch(source, /#Mitmachen|public\/brand\/mitmachen/u);
    assert.doesNotMatch(source, /Steam Capsule|steam-capsule-341212|Firebase App/u);
  }
  assert.match(shellSource, /Versorgungs-Kompass/u);
  assert.ok(shellSource.includes('src="/public/auth/brand/versorgungs-kompass.svg"'));
});

test("uses the current product and module marks from the demo", () => {
  for (const module of ["versorgungs-kompass", "modules/stakeholder", "modules/hospitation", "modules/formate"]) {
    assert.ok(
      shellSource.includes(`../../pages/brand/${module}/mark.svg`),
      `Das aktuelle Zeichen für ${module} fehlt.`
    );
  }
  for (const label of ["Versorgung", "Stakeholder", "Hospitation", "Formate"]) {
    assert.ok(shellSource.includes(`"${label}"`), `Die Modulbezeichnung ${label} fehlt.`);
  }
});

test("retains instructions and actions for sign-in and password recovery", () => {
  for (const label of [
    "Anmelden",
    "Mit Google anmelden",
    "E-Mail-Adresse",
    "Passwort",
    "Passwort vergessen?",
    "Sicher anmelden"
  ]) {
    assert.ok(appSource.includes(label));
  }
  for (const state of [
    "Dein sicherer Link wird geprüft",
    "Dieser Link ist nicht mehr gültig.",
    "Alles bereit.",
    "Neues Passwort festlegen",
    "Reset-Link nicht verfügbar"
  ]) {
    assert.ok(actionSource.includes(state));
  }
});

test("keeps the Firebase Auth iframe on the canonical first-party origin", () => {
  assert.match(signInHtml, /frame-src 'self'/u);
  assert.doesNotMatch(signInHtml, /firebaseapp\.com/u);
});

test("allows only the external script required by Firebase Google popup auth", () => {
  assert.match(
    signInHtml,
    /script-src 'self' https:\/\/apis\.google\.com;/u
  );
  assert.doesNotMatch(
    signInHtml,
    /script-src[^"]*(?:\*|'unsafe-inline'|'unsafe-eval')/u
  );
  assert.doesNotMatch(
    actionHtml,
    /apis\.google\.com/u,
    "Die Passwortseite darf den Google-Popup-Origin nicht freigeben."
  );
});

test("scrubs the one-time action code before validation or remote work", () => {
  const scrubPosition = actionSource.indexOf(
    'history.replaceState({}, "", window.location.pathname)'
  );
  const configValidationPosition = actionSource.indexOf("assertProductionConfig(config)");
  const actionRenderPosition = actionSource.indexOf(
    "root.render(<PasswordActionApp config={config} takeActionHref={takeActionHref} />)"
  );
  assert.ok(scrubPosition >= 0, "Action-URL-Scrubbing fehlt.");
  assert.ok(
    scrubPosition < configValidationPosition
    && scrubPosition < actionRenderPosition,
    "Der Einmalcode muss vor Konfigurationsprüfung und Remote-Action aus der sichtbaren URL verschwinden."
  );
});

test("keeps the 48-hour invitation in the fragment until an explicit password submit", () => {
  assert.match(invitationSource, /#\$\{INVITATION_FRAGMENT_KEY\}=\$\{token\}/u);
  assert.match(invitationSource, /credentials:\s*"omit"/u);
  assert.match(invitationSource, /referrerPolicy:\s*"no-referrer"/u);
  const submitStart = actionSource.indexOf("async function resetPassword(password)");
  const redemption = actionSource.indexOf(
    "await redeemPasswordInvitation(invitationToken)"
  );
  assert.ok(submitStart >= 0 && redemption > submitStart);
  assert.match(
    actionSource,
    /history\.replaceState\(\{\}, "", window\.location\.pathname\)[\s\S]*root\.render\(<PasswordActionApp/u,
    "Das Fragment muss vor dem Rendern des Einlösedialogs aus der sichtbaren URL entfernt sein."
  );
});

test("retains an invitation only in React state until password confirmation", () => {
  const submitStart = actionSource.indexOf("async function resetPassword(password)");
  const redemption = actionSource.indexOf(
    "await redeemPasswordInvitation(invitationToken)",
    submitStart
  );
  const persistAction = actionSource.indexOf("action = parseActionUrl", redemption);
  const verification = actionSource.indexOf(
    "await verifyPasswordResetCode(auth, action.oobCode)",
    redemption
  );
  const confirmation = actionSource.indexOf(
    "await confirmPasswordReset(auth, action.oobCode, password)",
    verification
  );
  const finalization = actionSource.indexOf(
    "await finalizePasswordInvitation(invitationToken)",
    confirmation
  );
  const releaseToken = actionSource.indexOf("invitationToken: null", finalization);
  assert.ok(
    submitStart >= 0
      && redemption > submitStart
      && persistAction > redemption
      && verification > persistAction,
    "Ein bereits erhaltener nativer Action-Code muss vor der Remote-Prüfung für einen Retry erhalten bleiben."
  );
  assert.doesNotMatch(
    actionSource.slice(persistAction, confirmation),
    /invitationToken:\s*null/u,
    "Das Einladungstoken darf vor dem Passwort-Confirm nicht aus dem React-Speicher entfernt werden."
  );
  assert.ok(
    confirmation > verification
      && finalization > confirmation
      && releaseToken > finalization,
    "Nach dem Passwort-Confirm muss die Einladung finalisiert und anschließend freigegeben werden."
  );
  assert.doesNotMatch(actionSource, /localStorage|sessionStorage|document\.cookie/u);
  assert.doesNotMatch(
    actionSource,
    /^const initialActionHref\s*=|^let initialActionHref\s*=/mu,
    "Der vollständige Bearer-Link darf nicht in einer langlebigen Modulvariable verbleiben."
  );
  assert.match(
    actionSource,
    /let pendingActionHref = window\.location\.href[\s\S]*const takeActionHref = \(\) => \{[\s\S]*pendingActionHref = ""/u,
    "Der einmalige Reader muss seine einzige vollständige URL-Kopie beim Lesen leeren."
  );
  assert.match(
    actionSource,
    /status: "success",\s*action: null,\s*email: "",\s*invitationToken: null/u,
    "Nach bestätigtem Passwortsetzen müssen Token und OOB-Aktion aus dem React-State verschwinden."
  );
});

test("handles completed invitations and temporary broker failures explicitly", () => {
  assert.match(actionSource, /if \(redeemed\.completed\)[\s\S]*status: "completed"/u);
  assert.match(
    actionSource,
    /isTemporaryPasswordActionError\(submitError\)[\s\S]*technische Störung[\s\S]*versuche es erneut/u
  );
  assert.match(
    actionSource,
    /action = parseActionUrl\(redeemed\.actionUrl, config\);[\s\S]*catch \{[\s\S]*throw new TemporaryPasswordInvitationError\(\)/u,
    "Eine semantisch ungültige Broker-Action-URL ist ein temporärer Brokervertrag, kein Linkablauf."
  );
  assert.match(
    actionSource,
    /catch \(confirmError\)[\s\S]*await finalizePasswordInvitation\(invitationToken\)[\s\S]*if \(result\.finalized\)[\s\S]*status: "completed"[\s\S]*throw confirmError/u
  );
  assert.match(actionSource, /title="Das Passwort wurde bereits geändert\."/u);
  assert.match(actionSource, /Melde dich mit deinem aktuellen\s+Passwort an/u);
  assert.doesNotMatch(
    actionSource.match(/else if \(state\.status === "completed"\)[\s\S]*?\n  \} else \{/u)?.[0] || "",
    /Dein Passwort wurde gespeichert/u
  );
  assert.match(
    actionSource,
    /verifyPasswordResetCode\(auth, parsedAction\.oobCode\)[\s\S]*isTemporaryPasswordActionError\(error\)[\s\S]*status: temporary \? "temporary-error" : "error"/u,
    "Auch die initiale Prüfung nativer Reset-Links muss Firebase-Störungen als temporär behandeln."
  );
  assert.match(
    actionSource,
    /async function retryInitialVerification\(\)[\s\S]*verifyPasswordResetCode\(auth, action\.oobCode\)[\s\S]*Erneut versuchen/u
  );
});

test("pins cache-busted portal assets without changing the eight-file surface", () => {
  assert.match(
    signInHtml,
    /href="\/public\/auth\/assets\/app\.css\?v=20261129-1"/u
  );
  assert.match(
    signInHtml,
    /src="\/public\/auth\/assets\/app\.js\?v=20261129-1"/u
  );
  assert.match(
    actionHtml,
    /href="\/public\/auth\/assets\/action\.css\?v=20261129-1"/u
  );
  assert.match(
    actionHtml,
    /src="\/public\/auth\/assets\/action\.js\?v=20261129-1"/u
  );
});
