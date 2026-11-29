(function consentPreview() {
  "use strict";
  const example = window.KompassWorkshopAnfrage;
  const bound = new WeakSet();
  const openExample = new URLSearchParams(location.search).get("beispiel") === "offen";
  const labels = { empty: "Offen", granted: "Erteilt", declined: "Abgelehnt", withdrawn: "Widerrufen" };
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const format = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" });
  const timeFormat = new Intl.DateTimeFormat("de-DE", {dateStyle: "short", timeStyle: "short", timeZone:"Europe/Berlin"});
  function day(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
  }
  function dateLabel(value) {
    return value ? format.format(new Date(value + "T12:00:00")) : "";
  }
  const types = {
    workshop: "Einmalig eine Workshop-Einladung per E-Mail erhalten",
    ehc: "Am Befragungspanel der E-Health Community teilnehmen"
  };
  // The one-off invitation is a synthetic scenario separate from general contact permissions.
  const records = {
    workshop: {
      events: openExample ? [] : [{
        kind: "decision",
        status: "granted",
        date: "2026-11-19",
        source: "E-Mail-Antwort",
        proof: "Demo-Ablage / TI im Praxisalltag / Antwort Albrecht.eml",
        actor: "Mara Stein (Demo)",
        recorded: "2026-11-19T09:10:00Z",
        version: example.version
      }],
      due: ""
    },
    ehc: {events: [], due: ""}
  };
  function lastDecision(state) {
    return state.events.filter(e => e.kind === "decision").at(-1);
  }
  function delivery(state) {
    return state.events.find(e => e.kind === "delivery");
  }
  function reminder(due) {
    const now = new Date();
    const threshold = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3);
    if (!due || due > day(threshold)) return "";
    const prefix = due < day(now) ? "Wiedervorlage überfällig seit " : due === day(now) ? "Wiedervorlage heute, " : "Wiedervorlage am ";
    return '<p class="cs-due">' + prefix + escape(dateLabel(due)) + '</p>';
  }
  function facts(rows) {
    return '<dl class="cs-facts">' + rows.filter(([,v]) => v).map(([k,v]) =>
      '<div><dt>' + escape(k) + '</dt><dd>' + escape(v) + '</dd></div>').join("") + '</dl>';
  }
  function disclosure(id, label, content) {
    return '<details class="cs-disclosure" data-cs-detail="' + id + '"><summary class="cs-section-heading"><span class="cs-disclosure-title">' + label + '</span>' + chevron + '</summary><div class="cs-inner">' + content + '</div></details>';
  }
  function history(state) {
    if (state.events.length < 2 && state.events[0]?.kind !== "reminder") return "";
    const rows = state.events.slice().reverse().map(e => {
      const previous = e.before ? labels[e.before] + " → " : "";
      const description = e.kind === "reminder" ? (e.due ? "Wiedervorlage am " + dateLabel(e.due) : "Wiedervorlage entfernt") : e.kind === "delivery" ? "Einladung versandt" : previous + labels[e.status];
      return '<li><strong>' + escape(description) + '</strong><span>' + escape(timeFormat.format(new Date(e.recorded)) + ", " + e.actor) + '</span>' + facts([
        ["Ereignis am", dateLabel(e.date)], ["Quelle", e.source], ["Ablageort", e.proof], ["Textfassung", e.version], ["Vermerk", e.note]
      ]) + '</li>';
    }).join("");
    return '<details class="cs-secondary"><summary>Verlauf ansehen</summary><ol class="cs-log">' + rows + '</ol></details>';
  }
  function evidence(records) {
    const sections = Object.entries(records).map(([purpose, state]) => {
      const latest = lastDecision(state);
      const rows = [
        ["Erstkontakt", purpose === "workshop" && "Hospitation der Stabsstelle Versorgung"],
        ["Erste Anfrage", purpose === "workshop" && "Dr. Albrecht bat am 18.11.2026 im Gespräch um die E-Mail zur Einwilligung."],
        ["Dokumentiert durch", latest && latest.actor],
        ["Erfasst am", latest && timeFormat.format(new Date(latest.recorded))],
        ["Wiedervorlage", dateLabel(state.due)]
      ];
      const entries = history(state);
      if (!rows.some(([,v]) => v) && !entries) return "";
      const oldWording = purpose === "workshop" && latest?.status !== "granted" && state.events.some(e => e.status === "granted")
        ? '<details class="cs-secondary"><summary>Früher bestätigten Wortlaut ansehen</summary><p>' + escape(example.wording) + '</p></details>' : "";
      return '<div class="cs-evidence-group"><h5>' + types[purpose] + '</h5>' + facts(rows) + oldWording + entries + '</div>';
    });
    return sections.join("");
  }
  const chevron = '<svg class="cs-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m5 9 7 7 7-7" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/></svg>';
  const statusPaths = {
    granted: "m5 12 4.5 4.5L19 7",
    declined: "m7 7 10 10M17 7 7 17",
    withdrawn: "M8 5 4 9l4 4M5 9h8a6 6 0 0 1 0 12",
    empty: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2"
  };
  function actionButtons(purpose, editing) {
    if (editing) return '<button class="cs-button cs-primary" type="submit" form="cs-editor-' + purpose + '">Speichern</button><button class="cs-button" type="button" data-cs-close>Abbrechen</button>';
    return '<button class="cs-button" type="button" data-cs-edit>Bearbeiten</button>';
  }
  function permission(purpose, state, editable) {
    const item = lastDecision(state);
    const status = item?.status || "empty";
    const workshop = purpose === "workshop";
    const sent = delivery(state);
    const when = item ? '<time class="cs-decision-date" datetime="' + escape(item.date) + '"><span class="cs-sr-only">Entschieden </span>am ' + dateLabel(item.date) + '</time>' : "";
    const rows = facts([
      ["Status", labels[status]], ["Entschieden am", item ? dateLabel(item.date) : "Noch keine Entscheidung"],
      ["Anlass", workshop && example.title], ["Quelle", item?.source], ["Ablageort", item?.proof],
      ["Textfassung", item?.version], ["Vermerk", item?.note], ["Einladung versandt", dateLabel(sent?.date)]
    ]);
    const wording = workshop && item?.status === "granted" ? '<details class="cs-secondary"><summary>Einwilligungstext ansehen</summary><p>' + escape(example.wording) + '</p></details>' : "";
    const request = workshop && !item ? '<button class="cs-button" type="button" data-cs-request aria-haspopup="dialog">Anfrage vorbereiten</button>' : "";
    const deliveryButton = workshop && status === "granted" && !sent ? '<button class="cs-button" type="button" data-cs-delivery>Versand dokumentieren</button>' : "";
    return '<details class="cs-decision-details"><summary class="cs-statusbar">' +
      '<span class="cs-type" id="cs-type-' + purpose + '">' + types[purpose] + '</span>' +
      '<span class="cs-decision" data-cs-status="' + status + '"><span class="cs-status-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + statusPaths[status] + '"/></svg></span><span class="cs-status-copy"><strong>' + labels[status] + '</strong>' + when + '</span></span>' +
      '<span class="cs-toggle-icon">' + chevron + '</span></summary>' +
      '<div class="cs-readout"><div data-cs-read>' + rows + wording + '</div><div data-cs-panel></div>' +
      (editable ? '<div class="cs-actions" data-cs-actions>' + actionButtons(purpose, false) + request + deliveryButton + '</div>' : '') +
      '<p class="cs-feedback" data-cs-feedback role="status"></p></div></details>' + reminder(state.due);
  }
  function view(records, editable) {
    return '<div class="cs-permissions"><h4 class="cs-section-heading">Einwilligungen</h4>' +
      Object.keys(types).map(purpose => '<article class="cs-permission" data-purpose="' + purpose + '" aria-labelledby="cs-type-' + purpose + '">' + permission(purpose, records[purpose], editable) + '</article>').join("") + '</div>' +
      '<section class="cs-technical" aria-label="Weitere Angaben">' +
      disclosure("evidence", "Nachweise und Vermerke",
        '<div data-cs-evidence-entries>' + evidence(records) + '</div><div data-cs-profile-records></div>') +
      disclosure("access", "Speicherbedarf und Zugriffsrechte", facts([["Workshop-Einladung", "Zweck endet nach einer Einladung oder bei Wegfall des Workshops"],["Nachweisfristen", "Je Einwilligungsart mit Datenschutz klären"],["E-Mail und Telefon", "Zuständigkeit und Leserechte offen"]])) + '</section>';
  }
  function editor(purpose, state, mode) {
    const formId = "cs-editor-" + purpose;
    const sources = purpose === "ehc" ? ["EHC / Survalyzer", "Online-Formular", "E-Mail", "Schriftlich", "Ausdrücklich mündlich", "Manuelle Übernahme"] : ["E-Mail-Antwort", "Gesprächsvermerk", "Formularbestätigung"];
    const current = lastDecision(state);
    const today = day(new Date());
    if (mode === "delivery") {
      return '<form id="' + formId + '" class="cs-editor" data-mode="delivery" aria-label="Versand dokumentieren"><label>Einladung versandt am<input name="sent" type="date" required min="' + escape(current.date) + '" max="' + today + '" value="' + today + '"></label><p class="cs-help">Hier den bereits erfolgten Versand festhalten.</p></form>';
    }
    const available = {granted:"Erteilt",declined:"Abgelehnt"};
    if (current?.status === "granted" || current?.status === "withdrawn") available.withdrawn = "Widerrufen";
    if (delivery(state)) delete available.declined;
    if (delivery(state) && current?.status === "withdrawn") delete available.granted;
    return '<form id="' + formId + '" class="cs-editor" aria-label="Einwilligung bearbeiten"><div class="cs-modes" role="group" aria-label="Bearbeitung">' +
      '<button type="button" data-cs-mode="decision" aria-pressed="true">Entscheidung</button><button type="button" data-cs-mode="reminder" aria-pressed="false">Wiedervorlage</button></div>' +
      '<fieldset class="cs-fields" data-mode="decision"><label>Status<span class="cs-select-control"><select name="status" required><option value="">Bitte auswählen</option>' +
      Object.entries(available).map(([k,v]) => '<option value="' + k + '"' + (current?.status === k ? ' selected' : '') + '>' + v + '</option>').join("") + '</select>' + chevron + '</span></label>' +
      '<fieldset class="cs-fields" data-cs-inputs hidden disabled><div class="cs-grid"><label>Datum der Entscheidung<input name="effective" type="date" max="' + today + '" required></label>' +
      '<label>Quelle<select name="source"><option value="">Bitte auswählen</option>' + sources.map(source => '<option>' + source + '</option>').join("") + '</select></label></div>' +
      '<div><label><span data-cs-proof>Ablageort</span><input name="proof" aria-describedby="cs-proof-help-' + purpose + '" maxlength="150"></label><p class="cs-help" id="cs-proof-help-' + purpose + '">Ordner und Dateiname oder eine vorhandene Vorgangsnummer eintragen.</p></div>' +
      '<div data-cs-wording hidden>' + (purpose === "workshop" ? '<details class="cs-secondary"><summary>Einwilligungstext (' + escape(example.version) + ') ansehen</summary><p>' + escape(example.wording) + '</p></details>' : '<label>Textfassung laut Beleg (optional)<input name="version" maxlength="160"></label>') +
      '<label class="cs-confirm"><input type="checkbox" name="confirmed">Der Beleg bestätigt diese Einwilligung.</label></div>' +
      '<label><span data-cs-note-label>Vermerk (optional)</span><input name="note" maxlength="240"></label></fieldset></fieldset>' +
      '<fieldset class="cs-fields" data-mode="reminder" hidden disabled><label>Datum der Wiedervorlage<input type="date" name="due" required value="' + escape(state.due) + '"></label><p class="cs-help">Der Hinweis erscheint ab drei Tagen vor dem Termin.</p>' +
      (state.due ? '<button type="button" class="cs-button" data-cs-remove>Wiedervorlage entfernen</button>' : '') + '</fieldset></form>';
  }
  function updateNoteField(form) {
    const needsNote = form.elements.version && form.elements.status.value === "granted" && ["Ausdrücklich mündlich", "Manuelle Übernahme"].includes(form.elements.source.value);
    form.elements.note.required = Boolean(needsNote);
    form.querySelector("[data-cs-note-label]").textContent = needsNote ? "Vermerk zur Erklärung" : "Vermerk (optional)";
  }
  function selectDecision(form, current) {
    const fields = form.querySelector("[data-cs-inputs]");
    const values = form.elements;
    const selected = values.status.value;
    const saved = selected === current?.status ? current : null;
    fields.hidden = !selected;
    fields.disabled = !selected;
    const granted = selected === "granted";
    values.proof.required = granted;
    values.source.required = granted;
    values.effective.value = saved?.date || day(new Date());
    values.source.value = saved?.source || "";
    values.proof.value = saved?.proof || "";
    values.note.value = saved?.note || "";
    updateNoteField(form);
    if (values.version) {
      values.version.disabled = !granted;
      values.version.value = saved?.version || "";
    }
    form.querySelector("[data-cs-wording]").hidden = !granted;
    values.confirmed.disabled = !granted;
    values.confirmed.required = granted;
    values.confirmed.checked = Boolean(saved && granted);
    form.querySelector("[data-cs-proof]").textContent = granted ? "Ablageort" : "Ablageort (optional)";
  }
  function bind(root, editable, actor) {
    if (!root || bound.has(root) || !editable) return;
    bound.add(root);
    root.querySelectorAll(".cs-permission").forEach(article => {
      bindPermission(article, records, actor, () => {
        root.querySelector("[data-cs-evidence-entries]").innerHTML = evidence(records);
      });
    });
  }
  function bindPermission(root, records, actor, refreshEvidence) {
    const purpose = root.dataset.purpose;
    const state = records[purpose];
    const workshop = purpose === "workshop";
    let returnFocus = "[data-cs-edit]";
    function close(message = "") {
      root.innerHTML = permission(purpose, state, true);
      root.querySelector(".cs-decision-details").open = true;
      root.querySelector("[data-cs-feedback]").textContent = message;
      refreshEvidence();
      (root.querySelector(returnFocus) || root.querySelector("[data-cs-edit]")).focus({preventScroll:true});
    }
    function record(fields) {
      state.events.push({...fields, actor:actor || "Lokale Demo", recorded:new Date().toISOString()});
    }
    function setDue(due) {
      if (due !== state.due) record({kind:"reminder", due});
      state.due = due;
    }
    function startEditor(mode) {
      const panel = root.querySelector("[data-cs-panel]");
      returnFocus = mode === "delivery" ? "[data-cs-delivery]" : "[data-cs-edit]";
      panel.innerHTML = editor(purpose, state, mode);
      root.querySelector("[data-cs-read]").hidden = true;
      root.querySelector("[data-cs-actions]").innerHTML = actionButtons(purpose, true);
      root.querySelector("[data-cs-feedback]").textContent = "";
      const form = panel.querySelector("form");
      if (mode === "delivery") {
        form.elements.sent.focus();
      } else {
        selectDecision(form, lastDecision(state));
        form.elements.status.focus({preventScroll:true});
      }
    }
    root.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.hasAttribute("data-cs-edit")) startEditor("decision");
      else if (b.hasAttribute("data-cs-delivery") && workshop && !delivery(state) && lastDecision(state)?.status === "granted") startEditor("delivery");
      else if (b.hasAttribute("data-cs-request") && workshop && !lastDecision(state)) example.open(b);
      else if (b.hasAttribute("data-cs-close")) close();
      else if (b.hasAttribute("data-cs-remove")) { setDue(""); close("Wiedervorlage entfernt."); }
      else if (b.hasAttribute("data-cs-mode")) {
        b.form.querySelectorAll("[data-cs-mode]").forEach(t => t.setAttribute("aria-pressed", String(t === b)));
        b.form.querySelectorAll("fieldset[data-mode]").forEach(f => { f.hidden = f.dataset.mode !== b.dataset.csMode; f.disabled = f.hidden; });
      }
    });
    root.addEventListener("change", e => {
      if (e.target.name === "status") selectDecision(e.target.form, lastDecision(state));
      if (e.target.name === "source") updateNoteField(e.target.form);
    });
    root.addEventListener("input", e => {
      if (["source","proof","effective","version"].includes(e.target.name) && e.target.form?.elements.confirmed) {
        e.target.form.elements.confirmed.checked = false;
      }
    });
    root.addEventListener("submit", e => {
      e.preventDefault();
      const form = e.target;
      if (!form.reportValidity()) return;
      const data = Object.fromEntries(new FormData(form));
      const current = lastDecision(state);
      if (form.dataset.mode === "delivery") {
        if (!workshop || delivery(state) || current?.status !== "granted") return;
        record({kind:"delivery", date:data.sent});
        setDue("");
        close("Versand dokumentiert.");
        return;
      }
      if (!form.querySelector('[data-mode="reminder"]').disabled) {
        setDue(data.due);
        close("Wiedervorlage gespeichert.");
        return;
      }
      const earliest = [current?.date || (workshop ? "2026-11-18" : ""), delivery(state)?.date || ""].sort().at(-1);
      if (data.effective < earliest && !(current?.status === data.status && current.date === data.effective)) {
        form.elements.effective.setCustomValidity("Bitte das Datum des letzten Ereignisses oder ein späteres Datum wählen.");
        form.elements.effective.reportValidity();
        form.elements.effective.setCustomValidity("");
        return;
      }
      const proof = data.proof?.trim() || "";
      if (data.status === "granted" && !proof) {
        form.elements.proof.setCustomValidity("Bitte den Ablageort des Nachweises angeben.");
        form.elements.proof.reportValidity();
        form.elements.proof.setCustomValidity("");
        return;
      }
      if (form.elements.note.required && !data.note?.trim()) {
        form.elements.note.setCustomValidity("Bitte die Erklärung kurz dokumentieren.");
        form.elements.note.reportValidity();
        form.elements.note.setCustomValidity("");
        return;
      }
      const change = {status:data.status, date:data.effective, source:data.source, proof, note:data.note?.trim() || "", version:data.status === "granted" ? (workshop ? example.version : (data.version || "").trim()) : ""};
      if (current && Object.entries(change).every(([k,v]) => (current[k] || "") === v)) { close(); return; }
      record({kind:"decision", before:current?.status || "empty", ...change});
      if (["withdrawn","declined"].includes(data.status)) setDue("");
      close("Entscheidung gespeichert.");
    });
    root.addEventListener("keydown", e => {
      if (e.key === "Escape" && root.querySelector(".cs-editor") && e.target.closest(".cs-permission")) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    });
  }
  window.KompassEinwilligungen = {
    appliesTo(contact) {
      return contact.id === "demo-contact-01";
    },
    render(editable) {
      return '<section class="consent-study" aria-label="Einwilligungen">' + view(records, editable) + '</section>';
    },
    bind
  };
})();
