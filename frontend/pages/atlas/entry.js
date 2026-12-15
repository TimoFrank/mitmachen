import { mountAtlasJourney } from './journey.js';

const hero = document.querySelector('[data-pages-atlas]');

if (hero) {
  const home = hero.closest('[data-view-panel="home"]');
  let controller;
  let session;
  let visible = false;
  let hasPlayed = false;
  let failed = false;
  let unmountJourney;
  let travelling = false;

  function pauseJourney() {
    unmountJourney?.();
    unmountJourney = undefined;
  }

  function stop() {
    if (!controller) return;
    controller.abort();
    controller = undefined;
    session?.dispose();
    session = undefined;
    delete hero.dataset.renderer;
  }

  function synchronize() {
    if (!home.classList.contains('is-active')) {
      stop();
      pauseJourney();
      return;
    }
    if (document.hidden) pauseJourney();
    else if (!unmountJourney) {
      unmountJourney = mountAtlasJourney(home, (next) => {
        travelling = next;
        session?.setVisible(!next && visible && !document.hidden && home.classList.contains('is-active'));
      });
    }
    const enabled = visible && !document.hidden && !travelling;
    if (controller || failed || !enabled) {
      session?.setVisible(enabled);
      return;
    }

    const request = new AbortController();
    controller = request;
    hero.dataset.renderer = 'loading';
    function showFallback() {
      if (request.signal.aborted) return;
      stop();
      failed = true;
      hero.dataset.renderer = 'fallback';
    }

    // Loading the rest of the map is unnecessary on direct links to other modules.
    import(new URL('./scene.js', import.meta.url).href)
      .then(async ({ mountAtlas }) => {
        if (request.signal.aborted) return;
        session = mountAtlas(hero, request.signal, hasPlayed, showFallback);
        await session.ready;
        if (request.signal.aborted) return;
        hasPlayed = true;
        session.setVisible(visible && !document.hidden && !travelling);
      })
      .catch(showFallback);
  }

  const viewport = new IntersectionObserver((entries) => {
    // Activation can queue both hidden and visible states for the same hero.
    visible = entries[entries.length - 1].isIntersecting;
    synchronize();
  });
  viewport.observe(hero);
  const route = new MutationObserver(synchronize);
  route.observe(home, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', synchronize);
  window.addEventListener('pagehide', (event) => {
    stop();
    pauseJourney();
    if (!event.persisted) {
      route.disconnect();
      viewport.disconnect();
      document.removeEventListener('visibilitychange', synchronize);
    }
  });
  window.addEventListener('pageshow', synchronize);
  synchronize();
}
