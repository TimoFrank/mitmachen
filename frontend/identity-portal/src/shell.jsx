import React from "react";
import careMark from "../../pages/brand/versorgungs-kompass/mark.svg";
import stakeholderMark from "../../pages/brand/modules/stakeholder/mark.svg";
import hospitationMark from "../../pages/brand/modules/hospitation/mark.svg";
import formatMark from "../../pages/brand/modules/formate/mark.svg";

const modules = [
  { label: "Versorgung", mark: careMark },
  { label: "Stakeholder", mark: stakeholderMark },
  { label: "Hospitation", mark: hospitationMark },
  { label: "Formate", mark: formatMark }
];

export function PortalShell({ children, config, title, intro }) {
  return (
    <main className="shell">
      <header className="portal-mast">
        <h1>
          <img src="/public/auth/brand/versorgungs-kompass.svg" width="40" height="40" alt="" />
          <span>Versorgungs-Kompass</span>
        </h1>
      </header>

      <div className="portal-layout">
        <aside className="brand-panel" aria-label="Arbeitsbereiche">
          <ul className="compass-brands">
            {modules.map(({ label, mark }) => (
              <li className="compass-brand" key={label}>
                <img src={mark} width="32" height="32" alt="" />
                <span>{label}</span>
              </li>
            ))}
          </ul>
        </aside>

        <section className="content-panel" aria-label="Kontozugang">
          <div className="content-card">
            {title ? (
              <div className="card-heading notice-heading">
                <h2>{title}</h2>
                {intro ? <p>{intro}</p> : null}
              </div>
            ) : null}
            {children}
          </div>
        </section>
      </div>

      <footer className="portal-footer">
        <a href={config?.privacyPolicyUrl || "https://www.gematik.de/datenschutz"} target="_blank" rel="noopener noreferrer">Datenschutz</a>
        <a href={config?.legalNoticeUrl || "https://www.gematik.de/impressum"} target="_blank" rel="noopener noreferrer">Impressum</a>
        <a href={config?.supportUrl || "https://www.gematik.de/kontakt"} target="_blank" rel="noopener noreferrer">Hilfe &amp; Kontakt</a>
      </footer>
    </main>
  );
}

export function ProgressOverlay({ visible }) {
  if (!visible) return null;
  return (
    <div className="progress-overlay" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      Deine Anmeldung wird sicher abgeschlossen …
    </div>
  );
}

export function InlineNotice({ tone = "info", title, children, action }) {
  return (
    <div className={`notice notice--${tone}`} role={tone === "error" ? "alert" : "status"}>
      <strong>{title}</strong>
      {children ? <p>{children}</p> : null}
      {action}
    </div>
  );
}
