(() => {
  const root=document.documentElement;
  function report() {
    if(root.dataset.mapReady==='true'||root.dataset.mapError==='true')return;
    root.dataset.mapError='true';
    delete root.dataset.mapBooting;
    const notice=document.getElementById('mapBootError');
    if(notice)notice.hidden=false;
    if(parent!==window)parent.postMessage({type:'versorgungs-kompass-map-error',channel:'contacts',version:1},location.origin);
  }
  window.reportCareMapError=report;
  window.addEventListener('error',event=>{
    if(!root.dataset.mapReady&&(event.target instanceof HTMLScriptElement||event instanceof ErrorEvent))report();
  },true);
})();
