(function workshopDraft() {
  "use strict";

  const title = "#Mitmachen-Workshop „TI im Praxisalltag“";
  const version = "Entwurf 1";
  const wording = `Ja, die gematik GmbH darf mir einmalig per E-Mail eine Einladung zum ${title} schicken.`;
  const subject = "Dürfen wir Sie zum Workshop „TI im Praxisalltag“ einladen?";
  const body = [
    "Guten Tag, Frau Dr. Albrecht,",
    `wir bereiten bei der gematik den ${title} vor. Dürfen wir Ihnen dafür eine Einladung per E-Mail schicken? Wenn Sie das möchten, genügt eine kurze Antwort mit diesem Satz.`,
    wording,
    "Ihre Einwilligung ist freiwillig. Wenn Sie nicht antworten, erhalten Sie diese Einladung nicht. Daraus entsteht Ihnen kein Nachteil. Sie können Ihre Einwilligung jederzeit per Antwort auf diese E-Mail widerrufen.",
    "[Freizugebenden Datenschutzhinweis der gematik GmbH einfügen]",
    "Viele Grüße\nMara Stein\nStabsstelle Versorgung, gematik GmbH"
  ].join("\n\n");
  const copyText = `Betreff: ${subject}\n\n${body}`;
  let activeDialog = null;

  function open(trigger) {
    if (!(trigger instanceof HTMLElement) || !trigger.isConnected) return;
    if (activeDialog?.open) return;
    const dialog = document.createElement("dialog");
    dialog.className = "cs-request-dialog";
    dialog.setAttribute("aria-labelledby", "cs-request-title");
    dialog.innerHTML = `
      <header class="cs-request-head">
        <h2 id="cs-request-title" tabindex="-1" autofocus>E-Mail zur Einwilligung</h2>
        <span>${version}</span>
      </header>
      <div class="cs-request-content" tabindex="0" role="region" aria-label="E-Mail-Entwurf lesen">
        <p class="cs-request-context">Im Beispiel hat Dr. Albrecht im Gespräch um diese E-Mail gebeten. Vor einer tatsächlichen Anfrage sind Anlass und Kontaktweg zu klären.</p>
        <dl class="cs-request-subject"><dt>Betreff</dt><dd>${subject}</dd></dl>
        <div class="cs-request-body"><p>${body.split("\n\n").join("</p><p>")}</p></div>
        <label class="cs-request-manual" hidden>Text zum manuellen Kopieren
          <textarea readonly rows="5"></textarea>
        </label>
      </div>
      <footer class="cs-request-footer">
        <p role="status" aria-live="polite"></p>
        <div>
          <button type="button" class="cs-request-secondary" data-cs-close-draft>Schließen</button>
          <button type="button" class="cs-request-primary" data-cs-copy-draft>Betreff und Text kopieren</button>
        </div>
      </footer>`;
    const controller = new AbortController();
    const manual = dialog.querySelector(".cs-request-manual");
    const feedback = dialog.querySelector("[role=status]");
    const previousScope = trigger.closest(".consent-study");
    const oldPanel = previousScope?.parentElement;
    const observer = new MutationObserver(() => {
      if (!trigger.isConnected || !dialog.isConnected) cleanup();
    });

    function cleanup() {
      if (controller.signal.aborted) return;
      controller.abort();
      observer.disconnect();
      if (dialog.open) dialog.close();
      dialog.remove();
      if (activeDialog === dialog) activeDialog = null;
      if (trigger.isConnected) trigger.focus({preventScroll: true});
      else if (oldPanel?.isConnected) {
        const replacement = oldPanel.querySelector(".consent-study [data-cs-request], .consent-study summary");
        replacement?.focus({preventScroll: true});
      }
    }
    function onKey(event) {
      if (!dialog.open) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        cleanup();
      } else if (event.key === "Tab") {
        // Keep the drawer's document-level focus trap out of the native dialog loop.
        event.stopPropagation();
      }
    }
    dialog.querySelector("[data-cs-close-draft]").addEventListener("click", cleanup);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      cleanup();
    });
    dialog.addEventListener("close", cleanup, {once:true});
    dialog.querySelector("[data-cs-copy-draft]").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(copyText);
        if (controller.signal.aborted) return;
        manual.hidden = true;
        feedback.textContent = "Betreff und Nachricht wurden kopiert.";
      } catch {
        if (controller.signal.aborted) return;
        manual.hidden = false;
        const area = manual.querySelector("textarea");
        area.value = copyText;
        area.focus();
        area.select();
        area.setSelectionRange(0, area.value.length);
        feedback.textContent = "Text ist markiert. Bitte über Tastatur oder Bearbeiten-Menü kopieren.";
      }
    });
    document.body.append(dialog);
    try {
      dialog.showModal();
    } catch (error) {
      cleanup();
      throw error;
    }
    activeDialog = dialog;
    window.addEventListener("keydown", onKey, {capture:true, signal:controller.signal});
    observer.observe(document.body, {childList:true, subtree:true});
  }

  window.KompassWorkshopAnfrage = { open, wording, version, title };
})();
