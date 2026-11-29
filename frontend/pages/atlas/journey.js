// Adapted from the Atlasreise preview for the scroll container in the application.
function attachModulePreviews(scroller, group, signal) {
  const modules = [...group.querySelectorAll("a[data-workspace]")];
  const intro = scroller.querySelector(".atlas-intro");
  const headline = scroller.querySelector(".headline");
  const discover = scroller.querySelector("#discover");
  const portrait = matchMedia("(max-width:900px) and (max-aspect-ratio:6/5), (max-width:479px)");
  let selected = null;
  let touchSelection = null;
  let pointer = "";
  let leaveTimer = 0;

  const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(value, maximum));

  function position(link) {
    const anchor = link.getBoundingClientRect();
    const sheet = link.querySelector(".head-sheet");
    const bridge = link.querySelector(".head-bridge");
    const bounds = scroller.getBoundingClientRect();
    const edge = clamp(bounds.width * .035, 12, 20);
    const leftEdge = bounds.left + edge;
    const rightEdge = bounds.right - edge;
    const gap = 10;
    const start = group.getBoundingClientRect().bottom + gap;
    const copy = intro.getBoundingClientRect();
    const title = headline.getBoundingClientRect();
    const heroBottom = Math.min(bounds.bottom, discover.getBoundingClientRect().top);
    const preferred = portrait.matches ? Math.min(430, bounds.width * .91) : 380;
    const image = sheet.querySelector(".head-preview");
    const ratio = image.width && image.height ? image.getAttribute("height") / image.getAttribute("width") : 496 / 820;
    const chromeHeight = sheet.querySelector(".head-action").offsetHeight + 22;
    let top = start;
    let width = Math.min(preferred, rightEdge - leftEdge);
    let left = clamp(anchor.left - 4, leftEdge, rightEdge - width);
    const imageHeight = width * ratio + chromeHeight;

    if (portrait.matches) {
      top = Math.max(start, copy.bottom + gap);
      width = Math.min(width, Math.max(100, (heroBottom - top - gap - chromeHeight) / ratio));
      left = clamp(anchor.left + anchor.width / 2 - width / 2, leftEdge, rightEdge - width);
    } else if (start + imageHeight > title.top - gap && left < Math.max(title.right, copy.right) + gap) {
      // Short landscape screens have space for the preview beside the text.
      const textEdge = Math.max(title.right, copy.right) + gap;
      width = Math.min(width, Math.max(100, rightEdge - textEdge));
      left = clamp(anchor.left - 4, textEdge, rightEdge - width);
    }
    width = Math.min(width, Math.max(100, (bounds.bottom - top - edge - chromeHeight) / ratio));
    left = clamp(left, leftEdge, rightEdge - width);
    sheet.style.setProperty("--sheet-width", Math.floor(width) + "px");
    sheet.style.setProperty("--sheet-left", left - anchor.left + "px");
    sheet.style.setProperty("--sheet-top", top - anchor.top + "px");

    // Only the strip below the row connects the selected name to its image.
    // Adjacent module names keep their own pointer targets.
    const bridgeStart = Math.min(anchor.left, left);
    const bridgeRight = Math.max(anchor.right, left + width);
    const bridgeHeight = Math.max(0, top - anchor.bottom + 1);
    bridge.style.left = bridgeStart - anchor.left + "px";
    bridge.style.top = anchor.height - 1 + "px";
    bridge.style.width = bridgeRight - bridgeStart + "px";
    bridge.style.height = bridgeHeight + 1 + "px";
    bridge.style.clipPath = `polygon(${anchor.left-bridgeStart}px 0,${anchor.right-bridgeStart}px 0,${left+width-bridgeStart}px 100%,${left-bridgeStart}px 100%)`;
  }
  function close() {
    clearTimeout(leaveTimer);
    if (selected) {
      selected.removeAttribute("data-active");
      selected.querySelector(".head-sheet").setAttribute("aria-hidden", "true");
    }
    selected = null;
    touchSelection = null;
    delete group.dataset.activeWorkspace;
  }
  function show(link) {
    clearTimeout(leaveTimer);
    if (link === selected) return;
    close();
    selected = link;
    position(link);
    link.setAttribute("data-active", "");
    link.querySelector(".head-sheet").removeAttribute("aria-hidden");
    group.dataset.activeWorkspace = link.dataset.workspace;
  }
  for (const link of modules) {
    link.addEventListener("pointerenter", event => {
      if (event.pointerType === "mouse" || (event.pointerType === "pen" && !event.buttons)) show(link);
    }, { signal });
    link.addEventListener("pointerleave", event => {
      if (event.pointerType !== "touch" && !link.matches(":focus-visible")) {
        clearTimeout(leaveTimer);
        leaveTimer = setTimeout(close, 210);
      }
    }, { signal });
    link.addEventListener("focus", () => { if (link.matches(":focus-visible")) show(link); }, { signal });
    link.addEventListener("blur", () => { if (selected === link) close(); }, { signal });
  }
  // The shell opens a workspace on the link itself. Handle the preview first.
  group.addEventListener("click", event => {
    const link = event.target.closest?.("a[data-workspace]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.detail === 0 || event.metaKey || event.altKey || event.shiftKey || event.ctrlKey) return;
    if (pointer === "touch" && touchSelection !== link) {
      event.preventDefault();
      show(link);
      touchSelection = link;
    }
  }, { signal, capture: true });
  document.addEventListener("pointerdown", event => {
    pointer = event.pointerType;
    if (!group.contains(event.target)) close();
  }, { signal, capture: true });
  group.addEventListener("keydown", event => {
    const index = modules.indexOf(event.target);
    if (index < 0 || !["ArrowLeft","ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const direction = event.key === "ArrowRight" ? 1 : -1;
    modules[(index + direction + modules.length) % modules.length].focus();
  }, { signal });
  document.addEventListener("keydown", event => {
    if (selected && event.key === "Escape") { close(); event.preventDefault(); }
  }, { signal });
  function refit() { if (selected) position(selected); }
  const observer = new ResizeObserver(refit);
  observer.observe(scroller);
  observer.observe(group);
  document.fonts.ready.then(refit);
  scroller.addEventListener("scroll", () => {
    if (!selected) return;
    if (group.getBoundingClientRect().bottom <= scroller.getBoundingClientRect().top) close();
    else refit();
  }, { signal, passive: true });
  signal.addEventListener("abort", () => { close(); observer.disconnect(); }, { once: true });
}

const verticalKeys = new Set([" ", "ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"]);

export function mountAtlasJourney(home, setTravelling) {
  const scroller = home.querySelector("[data-home-scroller]");
  const chapters = [...scroller.querySelectorAll("[data-chapter]")];
  const group = scroller.querySelector(".head-modules");
  if (!group || !chapters.length) return () => {};
  const controller = new AbortController();
  const { signal } = controller;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let paintFrame = 0;
  let travelFrame = 0;
  let trip = null;

  attachModulePreviews(scroller, group, signal);
  const bound = value => Math.max(0, Math.min(1, value));
  const ease = value => { const t=bound(value); return t*t*(3-2*t); };

  function paint() {
    paintFrame = 0;
    if (motion.matches) return;
    const viewport = scroller.getBoundingClientRect();
    const h = scroller.clientHeight;
    if (!h) return;
    for (const chapter of chapters) {
      const bounds = chapter.getBoundingClientRect();
      const top = bounds.top - viewport.top;
      if (top > 1.1*h || bounds.bottom - viewport.top < -.1*h) continue;
      // Begin as the chapter first occupies the viewport. Keep the finished
      // composition on screen for the remainder of its short sticky interval.
      const progress = bound((.72*h-top)/(.72*h));
      const seal = ease(progress/.91);
      const opened = ease((progress-.16)/.80);
      const model = ease((progress-.15)/.72);
      const print = ease((progress-.30)/.66);
      const tilt = chapter.dataset.side === "reverse" ? -4 : 4;
      const s = chapter.style;
      s.setProperty("--open", opened.toFixed(4));
      s.setProperty("--seal-x", (-50-64*seal).toFixed(2)+"%");
      s.setProperty("--seal-y", (-50+59*seal).toFixed(2)+"%");
      s.setProperty("--seal-scale", (1-.70*seal).toFixed(4));
      s.setProperty("--seal-fold", (-55*Math.sin(Math.PI*seal)).toFixed(2)+"deg");
      s.setProperty("--seal-tilt", (-12*seal).toFixed(2)+"deg");
      s.setProperty("--print-alpha", print.toFixed(4));
      s.setProperty("--print-y", (32*(1-print)).toFixed(2)+"%");
      s.setProperty("--print-x", (-17*(1-print)).toFixed(2)+"%");
      s.setProperty("--print-flip", (-25*(1-print)).toFixed(2)+"deg");
      s.setProperty("--print-tilt", (-8+(tilt+8)*print).toFixed(2)+"deg");
      s.setProperty("--print-scale", (.75+.25*print).toFixed(4));
      s.setProperty("--model-alpha", model.toFixed(4));
      s.setProperty("--rise", (18*(1-model)).toFixed(2)+"%");
      s.setProperty("--model-scale", (.76+.24*model).toFixed(4));
    }
  }

  function queuePaint() {
    if (!paintFrame && !motion.matches) paintFrame = requestAnimationFrame(paint);
  }
  function targetTop(target) {
    const top = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    return Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, top));
  }
  function cancelTravel() {
    if (!trip) return;
    trip = null;
    cancelAnimationFrame(travelFrame);
    travelFrame = 0;
    setTravelling(false);
  }
  function finishTravel() {
    const target = trip.target;
    scroller.scrollTo({ top: targetTop(target), behavior: "instant" });
    cancelTravel();
    const heading = target.querySelector("h1, h2");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    queuePaint();
  }
  function slide(time) {
    // Keep the first frame at the current scroll position even after a slow map frame.
    trip.elapsed += trip.lastFrame === null ? 0 : Math.min(80, time - trip.lastFrame);
    trip.lastFrame = time;
    const progress = Math.min(1, trip.elapsed / trip.duration);
    if (progress >= 1) {
      finishTravel();
      return;
    }
    const eased = (1 - Math.cos(Math.PI * progress)) / 2;
    scroller.scrollTo({ top: trip.from + (targetTop(trip.target) - trip.from) * eased, behavior: "instant" });
    travelFrame = requestAnimationFrame(slide);
  }
  scroller.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.("a#discover, a.chapter-next");
    if (!link) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target || !scroller.contains(target)) return;
    event.preventDefault();
    cancelTravel();
    const from = scroller.scrollTop;
    const distance = Math.abs(targetTop(target) - from);
    const duration = Math.min(1650, 800 + 205 * distance / Math.max(1, scroller.clientHeight));
    trip = { target, from, duration, elapsed: 0, lastFrame: null };
    if (motion.matches || distance < 2) {
      finishTravel();
      return;
    }
    setTravelling(true);
    travelFrame = requestAnimationFrame(slide);
  }, { signal });

  scroller.querySelector(".art-stage").addEventListener("keydown", event => {
    if (verticalKeys.has(event.key)) {
      cancelTravel();
      // Let the browser scroll the container while the map has focus.
      event.stopImmediatePropagation();
    }
  }, { signal, capture: true });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" || event.key === "Tab" || verticalKeys.has(event.key)) cancelTravel();
  }, { signal, capture: true });
  for (const type of ["wheel", "touchstart", "pointerdown"]) {
    scroller.addEventListener(type, cancelTravel, { signal, passive: true });
  }
  function configure() {
    scroller.classList.toggle("chapter-motion", !motion.matches);
    cancelAnimationFrame(paintFrame);
    paintFrame = 0;
    if (motion.matches && trip) finishTravel();
    paint();
  }
  scroller.addEventListener("scroll", queuePaint, { signal, passive: true });
  const sizes = new ResizeObserver(queuePaint);
  sizes.observe(scroller);
  motion.addEventListener("change", configure, { signal });
  configure();
  return () => {
    controller.abort();
    sizes.disconnect();
    cancelTravel();
    cancelAnimationFrame(paintFrame);
    scroller.classList.remove("chapter-motion");
  };
}
