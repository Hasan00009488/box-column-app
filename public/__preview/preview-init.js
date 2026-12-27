// Preview channel bootstrap (admin-only beta): runs synchronously in <head>,
// BEFORE the app shell paints, so the preview design and the chosen palette
// apply without a flash. Loaded only for an admin preview session.
(function(){
  try{
    var d=document.documentElement;
    d.setAttribute('data-channel','preview');
    var pal='';
    try{ pal=localStorage.getItem('rasinPreviewPalette')||''; }catch(e){}
    if(/^(violet|industrial|emerald|ocean|ruby|midnight)$/.test(pal)) d.setAttribute('data-palette',pal);
  }catch(e){}
})();
