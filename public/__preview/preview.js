// Preview channel overlay (admin-only beta).
// This file is loaded ONLY into HTML that the Worker serves to an admin session
// with the preview channel turned on; requests for it from any other session
// are rejected by the Worker (403). Preview-only code goes here so the stable
// shell and the files normal users receive stay untouched.
(function(){
  try{
    var meta=document.querySelector('meta[name="rasin-preview-version"]');
    window.RASIN_PREVIEW_CHANNEL={active:true,version:(meta&&meta.content)||''};
    document.documentElement.setAttribute('data-channel','preview');
  }catch(e){}

  var PAGES={register:1,attendance:1,invoices:1,expenses:1,projects:1,compare:1,notes:1,calendar:1,support:1};

  function currentPage(){
    var h='';
    try{ h=String(location.hash||'').replace(/^#/,'').split('?')[0]; }catch(e){}
    return h||'home';
  }

  function markPage(){
    var page=currentPage();
    document.documentElement.setAttribute('data-pv-page', page);
    if(!PAGES[page]) return;
    var main=document.querySelector('#app main');
    if(!main) return;
    if(page==='register') decorateRegister(main);
    if(page==='attendance') decorateAttendance(main);
    if(page==='expenses') decorateExpenses(main);
    if(page==='projects') decorateProjects(main);
    if(page==='invoices') decorateInvoices(main);
    if(page==='notes') decorateNotes(main);
    if(page==='compare') decorateCompare(main);
  }

  function decorateRegister(main){
    var form=main.querySelector('#columnForm');
    if(form) form.classList.add('pv-form-card');
    var weight=main.querySelector('#colWeight');
    if(weight && !weight.getAttribute('inputmode')) weight.setAttribute('inputmode','decimal');
    var amount=main.querySelector('#liveAmount');
    if(amount){
      var host=amount.closest('.rd-sticky-submit') || amount.parentElement;
      if(host) host.classList.add('pv-amount-card');
      amount.classList.add('pv-num');
    }
    var list=main.querySelector('#codeAcList');
    if(list) list.classList.add('pv-ac-list');
  }

  function pill(text, kind){
    var s=document.createElement('span');
    s.className='pv-pill pv-pill-'+kind;
    s.textContent=text;
    return s;
  }

  function decorateAttendance(main){
    var rows=main.querySelectorAll('.card .row');
    rows.forEach(function(row){
      if(row.getAttribute('data-pv-att')) return;
      var status=row.querySelector('.muted');
      if(!status) return;
      var label=(status.textContent||'').trim();
      if(!/^(حاضر|غایب|نیم‌روز|تعطیل|هنوز ثبت نشده)$/.test(label)) return;
      row.setAttribute('data-pv-att','1');
      row.classList.add('pv-att-row');
      var kind=label==='حاضر'?'ok':label==='غایب'?'danger':label==='تعطیل'?'warn':label==='نیم‌روز'?'warn':'muted';
      status.classList.add('pv-status-source');
      if(!row.querySelector('.pv-pill')) status.parentElement.appendChild(pill(label, kind));
      row.querySelectorAll('button').forEach(function(b){ b.classList.add('pv-touch'); });
    });
  }

  function decorateExpenses(main){
    var cards=main.querySelectorAll(':scope > .card');
    cards.forEach(function(card){
      var t=(card.textContent||'');
      if(t.indexOf('این ماه:')===0 || t.indexOf('این ماه:')> -1 && card.querySelector('b') && !card.querySelector('form') && !card.querySelector('input')){
        card.classList.add('pv-summary-strip');
      }
    });
    var list=main.querySelector('#expensesList');
    if(!list) return;
    list.querySelectorAll(':scope > .card').forEach(function(card){
      card.classList.add('pv-expense-card');
      var meta=card.querySelector('p');
      if(!meta || meta.querySelector('.pv-pill')) return;
      var bits=(meta.childNodes);
      // payer label sits between date and project, separated by bullets.
      var text=meta.textContent||'';
      var parts=text.split('•').map(function(x){return x.trim();}).filter(Boolean);
      if(parts.length>=2){
        var badge=pill(parts[1], 'muted');
        badge.classList.add('pv-payer');
        meta.appendChild(badge);
      }
    });
  }

  function decorateProjects(main){
    main.querySelectorAll(':scope > .card').forEach(function(card){
      if(card.matches('form') || card.getAttribute('data-action')==='project.create') return;
      card.classList.add('pv-project-card');
      var h=card.querySelector(':scope > h2');
      if(h && !h.querySelector('.pv-pill')) h.appendChild(pill('فعال','ok'));
      card.querySelectorAll(':scope > .card').forEach(function(ph){ ph.classList.add('pv-phase-card'); });
    });
  }

  function decorateInvoices(main){
    main.querySelectorAll(':scope > .card').forEach(function(card){
      if(card.querySelector('.badge-invoice-draft, .badge-invoice-sent, .badge-invoice-approved, .badge-invoice-paid, .badge-invoice-cancelled, [class*="badge-invoice-"]')){
        card.classList.add('pv-invoice-card');
      }
    });
  }

  function decorateNotes(main){
    main.querySelectorAll(':scope > .card').forEach(function(card){
      if(card.querySelector('form')) { card.classList.add('pv-note-form'); return; }
      if(card.querySelector('b bdi, b .num-ltr')) card.classList.add('pv-note-card');
    });
  }

  function decorateCompare(main){
    main.querySelectorAll(':scope > .card').forEach(function(card){
      card.classList.add('pv-compare-card');
      card.querySelectorAll('p').forEach(function(p){ p.classList.add('pv-num'); });
    });
  }

  function schedule(){
    if(schedule.queued) return;
    schedule.queued=true;
    requestAnimationFrame(function(){
      schedule.queued=false;
      try{ markPage(); }catch(e){}
    });
  }

  function start(){
    schedule();
    var root=document.getElementById('app')||document.body;
    if(root && window.MutationObserver){
      new MutationObserver(schedule).observe(root,{childList:true,subtree:true});
    }
    window.addEventListener('hashchange', function(){
      var main=document.querySelector('#app main');
      if(main) main.removeAttribute('data-pv-ready');
      schedule();
    });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
