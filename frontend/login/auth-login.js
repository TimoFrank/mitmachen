(function () {
  const auth = window.VKAuth;
  const runtimeConfig = window.VERSORGUNGS_COMPASS_CONFIG || {};

  function isAllowedAppReturnPath(pathname) {
    if (window.VKAppRoutes?.isApplicationPath?.(pathname)) return true;
    return /\/(?:app\/versorgungs-kompass\.html|app\/hospitation\/index\.html|map\/versorgungs-kompass-map\.html|versorgungs-kompass\.html|hospitation\/index\.html|versorgungs-kompass-map\.html)$/.test(String(pathname || ""));
  }

  function getReturnUrl() {
    const params = new URLSearchParams(window.location.search);
    const returnTarget = params.get("return");
    if (!returnTarget) return auth.getDefaultUrl();
    try {
      const candidate = new URL(returnTarget, window.location.href);
      if (candidate.origin !== window.location.origin || !isAllowedAppReturnPath(candidate.pathname)) {
        return auth.getDefaultUrl();
      }
      return candidate.href;
    } catch {
      return auth.getDefaultUrl();
    }
  }

  function isExplicitSignOutReturn() {
    return window.location.hash === "#signed-out";
  }

  function usesExternalIdentityProvider() {
    return ["iap", "oidc"].includes(runtimeConfig.authMode) && runtimeConfig.dataMode === "api";
  }

  function usesIapExternalIdentities() {
    return runtimeConfig.authMode === "iap" && runtimeConfig.iapIdentityMode === "external";
  }

  window.addEventListener("DOMContentLoaded", function () {
    const externalLoginButton = document.getElementById("external-login-submit");

    function showStatus(title, message) {
      const heading = document.getElementById("login-status-title");
      const copy = document.getElementById("login-copy");
      if (heading) heading.textContent = title;
      if (copy) copy.textContent = message;
    }

    if (!auth) {
      showStatus("Anmeldung nicht verfügbar", "Die Anmeldung konnte nicht geladen werden. Bitte lade die Seite erneut.");
      return;
    }
    if (runtimeConfig.identityProvider === "google-hosting") {
      const finish = () => window.location.replace("/anmelden");
      if (isExplicitSignOutReturn()) {
        showStatus("Abmeldung läuft", "Du wirst zur Anmeldeseite weitergeleitet, sobald die Abmeldung abgeschlossen ist.");
        fetch("/api/auth/logout", {
          method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
          headers: { "content-type": "application/json" }, body: "{}"
        }).then((response) => {
          if (!response.ok) throw new Error("Abmeldung fehlgeschlagen.");
          finish();
        }).catch(() => {
          showStatus("Abmeldung fehlgeschlagen", "Bitte lade die Seite erneut, um die Abmeldung zu wiederholen.");
        });
      } else finish();
      return;
    }

    if (!usesExternalIdentityProvider()) {
      showStatus("Anmeldung nicht verfügbar", "Die Anmeldung ist noch nicht eingerichtet. Der Zugriff ist gesperrt.");
      return;
    }

    if (isExplicitSignOutReturn()) {
      showStatus("Du hast den Kompass verlassen.", usesIapExternalIdentities()
        ? "Du kannst dich mit Google oder deinem freigeschalteten E-Mail-Konto erneut anmelden."
        : "Dein Organisationskonto kann im Browser weiterhin angemeldet sein.");
      if (externalLoginButton) {
        externalLoginButton.hidden = false;
        externalLoginButton.addEventListener("click", function () {
          window.location.replace(getReturnUrl());
        });
      }
      return;
    }

    showStatus("Anmeldung", usesIapExternalIdentities()
      ? "Du kannst dich mit Google oder einem freigeschalteten E-Mail-Konto anmelden."
      : "Du wirst über den Zugang deiner Organisation weitergeleitet.");
    window.location.replace(getReturnUrl());
  });
})();
