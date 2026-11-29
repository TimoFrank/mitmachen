(function () {
  const runtime = window.VERSORGUNGS_COMPASS_CONFIG || {};
  const scriptUrl = new URL(
    document.currentScript?.src || "./versorgungs-kompass-routes.js",
    window.location.href
  );
  const appBaseUrl = new URL("./", scriptUrl);
  const hospitationWorkspacePath = "hospitationskompass";
  const hospitationWorkspaceRoutes = new Map([
    ["hospitation-overview", ""],
    ["framework", "framework"],
    ["hospitations", "termine"],
    ["hospitations:observations", "beobachtungen"],
    ["hospitations:patterns", "muster"],
    ["hospitations:dashboard", "dashboard"],
    ["questionnaire", "fragebogen"]
  ]);
  const patientRoutePath = "stakeholder/patienten";
  const legacyPatientOrganizationsPath = "stakeholder/patientenverbaende";
  const legacyPatientOrganizationsAlias = "stakeholders/patientenverbaende";
  const patientViews = new Set(["people", "organizations", "indications"]);

  const staticRouteEntries = [
    ["home", "start"],
    ["care", "versorgung"],
    ["map", "versorgung/karte"],
    ["contacts", "versorgung/kontakte"],
    ["organizations", "versorgung/organisationen"],
    ["analytics", "versorgung/auswertung"],
    ["quality", "versorgung/datenqualitaet"],
    ["activities", "versorgung/aktivitaeten"],
    ["patients", patientRoutePath],
    ["politics", "stakeholder/politik"],
    ["press", "stakeholder/presse"],
    ["stakeholders", "stakeholder"],
    ["stakeholders/kv", "stakeholder/kassenaerztliche-vereinigungen"],
    ["stakeholders/krankenkassen", "stakeholder/krankenkassen"],
    [legacyPatientOrganizationsAlias, patientRoutePath],
    ["stakeholders/krankenhausgesellschaften", "stakeholder/krankenhausgesellschaften"],
    ["stakeholders/aerztliche-berufsverbaende", "stakeholder/aerztliche-berufsverbaende"],
    ["experts", "stakeholder/expertenkreis"],
    ["hospitation-overview", "hospitationen/uebersicht"],
    ["framework", "hospitationen/framework"],
    ["hospitations", "hospitationen"],
    ["hospitations:observations", "hospitationen/beobachtungen"],
    ["hospitations:patterns", "hospitationen/muster"],
    ["hospitations:dashboard", "hospitationen/dashboard"],
    ["questionnaire", "hospitationen/fragebogen"],
    ["formats", "formate"],
    ["formats:invitations", "formate/einladungen"],
    ["formats:archive", "formate/archiv"],
    ["team", "teams"],
    ["userAdmin", "administration/nutzer"],
    ["profile", "profil"],
    ["profile-notifications", "profil/benachrichtigungen"],
    ["notifications", "profil/benachrichtigungen"],
    ["profile-settings", "profil/einstellungen"],
    ["settings", "profil/einstellungen"],
    ["profile-changelog", "profil/aenderungen"],
    ["changelog", "profil/aenderungen"],
    ["profile-about", "profil/ueber-die-app"],
    ["about", "profil/ueber-die-app"],
    ["onboarding", "onboarding"]
  ];
  const routePathByToken = new Map(staticRouteEntries);
  const routeTokenByPath = new Map();
  staticRouteEntries.forEach(([token, path]) => {
    if (!routeTokenByPath.has(path)) routeTokenByPath.set(path, token);
  });

  const importPathByTab = new Map([
    ["registrations", "profil/importe/registrierungen"],
    ["imports", "profil/importe/dateiimport"],
    ["onlineEntry", "profil/importe/online-erfassung"],
    ["importHistory", "profil/importe/historie"]
  ]);
  const importTabByPath = new Map([...importPathByTab].map(([tab, path]) => [path, tab]));
  const personPathKind = new Map([
    ["contact", "versorgung"],
    ["expert", "expertenkreis"],
    ["stakeholder", "stakeholder"],
    ["patient", "patienten"],
    ["politics", "politik"],
    ["press", "presse"]
  ]);
  const personTokenKind = new Map([...personPathKind].map(([token, path]) => [path, token]));
  const organizationPathKind = new Map([
    ["care", "versorgung"],
    ["expert", "expertenkreis"],
    ["patient", "patienten"],
    ["stakeholder", "stakeholder"],
    ["press", "presse"]
  ]);
  const organizationTokenKind = new Map([...organizationPathKind].map(([token, path]) => [path, token]));

  function cleanUrlsEnabled() {
    const standalone = new URLSearchParams(window.location.search).get("standalone") === "hospitation-documentation";
    return runtime.cleanUrls === true && !standalone;
  }

  function isHospitationWorkspace() {
    const relativePath = relativeAppPath();
    return relativePath === hospitationWorkspacePath
      || relativePath.startsWith(`${hospitationWorkspacePath}/`)
      || new URLSearchParams(window.location.search).get("workspace") === "hospitation";
  }

  function withoutWorkspacePrefix(relativePath) {
    if (relativePath === hospitationWorkspacePath) return "";
    return relativePath.startsWith(`${hospitationWorkspacePath}/`)
      ? relativePath.slice(hospitationWorkspacePath.length + 1) : relativePath;
  }

  function normalizeRoutePath(pathname = "") {
    let decoded = String(pathname || "");
    try {
      decoded = decodeURI(decoded);
    } catch {
      return "";
    }
    return decoded.replace(/^\/+|\/+$/g, "");
  }

  function splitRouteToken(routeToken = "") {
    const normalized = String(routeToken || "").replace(/^#/, "");
    const queryIndex = normalized.indexOf("?");
    return {
      token: queryIndex >= 0 ? normalized.slice(0, queryIndex) : normalized,
      query: queryIndex >= 0 ? normalized.slice(queryIndex + 1) : ""
    };
  }

  function canonicalRouteToken(routeToken = "home") {
    const { token, query } = splitRouteToken(routeToken || "home");
    if (token !== legacyPatientOrganizationsAlias) {
      return `${token}${query ? `?${query}` : ""}`;
    }
    const params = new URLSearchParams(query);
    params.set("view", "organizations");
    return `patients?${params.toString()}`;
  }

  function pathForRouteToken(routeToken = "home") {
    const { token, query } = splitRouteToken(canonicalRouteToken(routeToken));
    if (routePathByToken.has(token)) {
      return { path: routePathByToken.get(token), query };
    }

    const importMatch = /^profile-imports(?::(registrations|imports|onlineEntry|importHistory))?$/.exec(token);
    if (importMatch) {
      return {
        path: importPathByTab.get(importMatch[1] || "registrations"),
        query
      };
    }

    const personMatch = /^person\/(contact|expert|stakeholder|patient|politics|press)\/([^/]+)$/.exec(token);
    if (personMatch) {
      return {
        path: `personen/${personPathKind.get(personMatch[1])}/${personMatch[2]}`,
        query
      };
    }

    const organizationMatch = /^organization\/(care|expert|patient|stakeholder|press)\/([^/]+)$/.exec(token);
    if (organizationMatch) {
      return {
        path: `organisationen/${organizationPathKind.get(organizationMatch[1])}/${organizationMatch[2]}`,
        query
      };
    }

    return { path: routePathByToken.get("home"), query: "" };
  }

  function relativeAppPath(pathname = window.location.pathname) {
    const absolute = new URL(pathname, window.location.origin);
    const basePath = appBaseUrl.pathname.endsWith("/") ? appBaseUrl.pathname : `${appBaseUrl.pathname}/`;
    if (!absolute.pathname.startsWith(basePath)) return "";
    return normalizeRoutePath(absolute.pathname.slice(basePath.length));
  }

  function routeTokenForPath(pathname = window.location.pathname, search = window.location.search) {
    const originalPath = relativeAppPath(pathname);
    const relativePath = withoutWorkspacePrefix(originalPath);
    if (originalPath === hospitationWorkspacePath || originalPath.startsWith(`${hospitationWorkspacePath}/`)) {
      for (const [token, path] of hospitationWorkspaceRoutes) {
        if (path === relativePath) return token;
      }
    }
    if (!relativePath || relativePath === "versorgungs-kompass.html") return "";

    if (relativePath === legacyPatientOrganizationsPath) {
      return "patients?view=organizations";
    }
    if (relativePath === patientRoutePath) {
      const view = new URLSearchParams(search).get("view");
      return patientViews.has(view) ? `patients?view=${view}` : "patients";
    }

    const staticToken = routeTokenByPath.get(relativePath);
    if (staticToken === "stakeholders") {
      const group = new URLSearchParams(search).get("gruppe");
      if (group) return `stakeholders?${new URLSearchParams({ gruppe: group })}`;
    }
    if (staticToken === "formats" || staticToken === "hospitations") {
      const source = new URLSearchParams(search);
      const params = new URLSearchParams();
      const keys = staticToken === "formats" ? ["contactId", "formatId", "tab", "from"] : ["contactId", "organizationId", "hospitationId"];
      for (const key of keys) if (source.get(key)) params.set(key, source.get(key));
      if (params.size) return `${staticToken}?${params}`;
    }
    if (staticToken) return staticToken;

    const importTab = importTabByPath.get(relativePath);
    if (importTab) return `profile-imports:${importTab}`;

    const personMatch = /^personen\/(versorgung|expertenkreis|stakeholder|patienten|politik|presse)\/([^/]+)$/.exec(relativePath);
    if (personMatch) {
      const query = new URLSearchParams(search);
      query.delete("iap_authenticated");
      query.delete("standalone");
      const queryString = query.toString();
      return `person/${personTokenKind.get(personMatch[1])}/${personMatch[2]}${queryString ? `?${queryString}` : ""}`;
    }

    const organizationMatch = /^organisationen\/(versorgung|expertenkreis|patienten|stakeholder|presse)\/([^/]+)$/.exec(relativePath);
    if (organizationMatch) {
      return `organization/${organizationTokenKind.get(organizationMatch[1])}/${organizationMatch[2]}`;
    }

    return "";
  }

  function persistentSearchParams(search = window.location.search) {
    const source = new URLSearchParams(search);
    const result = new URLSearchParams();
    if (source.get("standalone") === "hospitation-documentation") {
      result.set("standalone", "hospitation-documentation");
    }
    return result;
  }

  function urlForRouteToken(routeToken = "home", options = {}) {
    const workspace = options.workspace !== false && isHospitationWorkspace();
    const canonicalToken = canonicalRouteToken(workspace && routeToken === "home" ? "hospitation-overview" : routeToken);
    if (!cleanUrlsEnabled()) {
      if (options.workspace === false && isHospitationWorkspace()) {
        return `${appBaseUrl.pathname}versorgungs-kompass.html#${canonicalToken}`;
      }
      return `#${canonicalToken}`;
    }

    const { path, query } = pathForRouteToken(canonicalToken);
    const { token } = splitRouteToken(canonicalToken);
    const workspacePath = hospitationWorkspaceRoutes.has(token) ? hospitationWorkspaceRoutes.get(token) : path;
    const target = new URL(workspace ? `${hospitationWorkspacePath}${workspacePath ? `/${workspacePath}` : ""}` : path, appBaseUrl);
    const searchParams = persistentSearchParams(options.search);
    const routeSearch = new URLSearchParams(query);
    if (token === "map" && relativeAppPath() === path && !routeSearch.has("land")) {
      const current = new URLSearchParams(options.search ?? window.location.search);
      if (current.has("land")) {
        searchParams.set("land", current.get("land"));
        if (current.has("stadt")) searchParams.set("stadt", current.get("stadt"));
      }
    }
    routeSearch.forEach((value, key) => searchParams.set(key, value));
    target.search = searchParams.toString();
    target.hash = "";
    return `${target.pathname}${target.search}`;
  }

  function assetUrl(assetPath = "") {
    const normalized = String(assetPath || "").replace(/^\/+/, "");
    const target = new URL(normalized, appBaseUrl);
    return `${target.pathname}${target.search}${target.hash}`;
  }

  function isApplicationPath(pathname = "") {
    const originalPath = relativeAppPath(pathname);
    const relativePath = withoutWorkspacePrefix(originalPath);
    if (originalPath === hospitationWorkspacePath || originalPath.startsWith(`${hospitationWorkspacePath}/`)) {
      if ([...hospitationWorkspaceRoutes.values()].includes(relativePath)) return true;
    }
    if (relativePath === "versorgungs-kompass.html") return true;
    if (relativePath === legacyPatientOrganizationsPath) return true;
    if (routeTokenByPath.has(relativePath) || importTabByPath.has(relativePath)) return true;
    if (/^personen\/(?:versorgung|expertenkreis|stakeholder|patienten|politik|presse)\/[^/]+$/.test(relativePath)) return true;
    return /^organisationen\/(?:versorgung|expertenkreis|patienten|stakeholder|presse)\/[^/]+$/.test(relativePath);
  }

  window.VKAppRoutes = Object.freeze({
    appBaseUrl: appBaseUrl.href,
    assetUrl,
    cleanUrlsEnabled,
    isApplicationPath,
    isHospitationWorkspace,
    pathForRouteToken,
    routeTokenForPath,
    routes: Object.freeze(Object.fromEntries(staticRouteEntries)),
    urlForRouteToken
  });
})();
