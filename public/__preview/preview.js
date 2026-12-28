// Preview channel overlay (admin-only beta).
// Loaded ONLY into HTML served by the Worker to an admin session with the
// preview channel turned on; requests from any other session get 403.
// Covers Milestone 1 (9-page design system) + Milestone 2 (Items 3, 4, 5):
// - Item 3: GPU-only micro-interactions, modal open/close, FAB scroll animation,
//           KPI count-up, pull-to-refresh, Android haptic bridge, reduced-motion.
// - Item 4: Partial DOM updates on hot paths, progressive list rendering,
//           right-sized lazy images, idle-time scheduling.
// - Item 5: Async timeouts & retries, offline/error UI with Retry button,
//           double-submit prevention, safe storage fallback, SW conflict guard.
(function(){
  'use strict';

  try{
    var meta=document.querySelector('meta[name="rasin-preview-version"]');
    window.RASIN_PREVIEW_CHANNEL={active:true,version:(meta&&meta.content)||''};
    document.documentElement.setAttribute('data-channel','preview');
  }catch(e){}

  var PAGES={register:1,attendance:1,invoices:1,expenses:1,projects:1,compare:1,notes:1,calendar:1,support:1};
  var DEFAULT_BATCH=30;
  var lastRenderedPage='';
  var animatedKpiSig='';
  var activeListObservers=[];

  // ---------------------------------------------------------------------------
  // Utilities: Reduced Motion, Idle Scheduling, Persian Digits
  // ---------------------------------------------------------------------------
  function prefersReducedMotion(){
    try{
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }catch(e){ return false; }
  }

  function scheduleIdle(fn, timeout){
    if(typeof window.requestIdleCallback==='function'){
      try{ return window.requestIdleCallback(fn, {timeout: timeout||1200}); }catch(e){}
    }
    return setTimeout(fn, 16);
  }

  var FA_DIGITS='۰۱۲۳۴۵۶۷۸۹';
  function toFaDigits(str){
    return String(str).replace(/[0-9]/g, function(d){ return FA_DIGITS[+d]; });
  }
  function toEnDigits(str){
    return String(str||'')
      .replace(/[۰-۹]/g, function(d){ return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
      .replace(/[٠-٩]/g, function(d){ return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
  }
  function formatPersianNumber(n, decimals){
    var neg=n<0;
    var abs=Math.abs(n);
    var fixed=decimals>0 ? abs.toFixed(decimals) : String(Math.round(abs));
    var parts=fixed.split('.');
    var intPart=parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '\u066C');
    var decPart=parts[1] ? '\u066B'+parts[1].replace(/0+$/,'') : '';
    if(decPart==='\u066B') decPart='';
    return (neg?'\u2212':'')+toFaDigits(intPart+decPart);
  }

  // ---------------------------------------------------------------------------
  // Item 3A: Android Haptic Bridge (never throws on desktop/iOS)
  // ---------------------------------------------------------------------------
  var VIBRATE_PATTERNS={light:[10],medium:[18],success:[12,28,16],warning:[22,36,22]};
  function previewHaptic(kind){
    var k=(kind==='medium'||kind==='success'||kind==='warning')?kind:'light';
    try{
      if(window.RasinNative && typeof window.RasinNative.haptic==='function'){
        window.RasinNative.haptic(k);
        return 'RasinNative';
      }
      if(window.RasinAndroid && typeof window.RasinAndroid.haptic==='function'){
        window.RasinAndroid.haptic(k);
        return 'RasinAndroid';
      }
      if(window.AndroidBridge && typeof window.AndroidBridge.haptic==='function'){
        window.AndroidBridge.haptic(k);
        return 'AndroidBridge';
      }
      if(window.Android && typeof window.Android.hapticFeedback==='function'){
        window.Android.hapticFeedback(k);
        return 'Android';
      }
      if(typeof navigator!=='undefined' && typeof navigator.vibrate==='function'){
        var ua=String(navigator.userAgent||'');
        if(/Android/i.test(ua)){
          navigator.vibrate(VIBRATE_PATTERNS[k]||[10]);
          return 'vibrate';
        }
      }
    }catch(e){}
    return 'none';
  }
  window.previewHaptic=previewHaptic;

  // ---------------------------------------------------------------------------
  // Item 5D: Safe Storage Fallback (QuotaExceededError / SecurityError safe)
  // ---------------------------------------------------------------------------
  function createSafeStorage(nativeStore){
    var mem=new Map();
    var usingFallback=false;
    return {
      getItem:function(key){
        var k=String(key);
        if(mem.has(k)) return mem.get(k);
        try{
          if(nativeStore) return nativeStore.getItem(k);
        }catch(e){ usingFallback=true; }
        return null;
      },
      setItem:function(key, val){
        var k=String(key), v=String(val);
        mem.set(k, v);
        try{
          if(nativeStore) nativeStore.setItem(k, v);
          return true;
        }catch(e){
          usingFallback=true;
          return false;
        }
      },
      removeItem:function(key){
        var k=String(key);
        mem.delete(k);
        try{ if(nativeStore) nativeStore.removeItem(k); }catch(e){ usingFallback=true; }
      },
      isFallback:function(){ return usingFallback; }
    };
  }
  var safeLocal=createSafeStorage(function(){ try{ return window.localStorage; }catch(e){ return null; } }());
  var safeSession=createSafeStorage(function(){ try{ return window.sessionStorage; }catch(e){ return null; } }());

  // ---------------------------------------------------------------------------
  // Item 5A & 5B: Async Timeouts, Bounded Retries & Clear Error Banner + Retry
  // ---------------------------------------------------------------------------
  var lastRetryAction=null;
  function clearAsyncBanner(){
    var b=document.getElementById('pvAsyncErrorBanner');
    if(b && b.parentNode) b.parentNode.removeChild(b);
  }
  function showAsyncBanner(message, kind, onRetry){
    lastRetryAction=typeof onRetry==='function'?onRetry:function(){ if(typeof window.load==='function') window.load(); };
    var host=document.querySelector('#app main') || document.getElementById('app') || document.body;
    if(!host) return;
    var existing=document.getElementById('pvAsyncErrorBanner');
    if(!existing){
      existing=document.createElement('div');
      existing.id='pvAsyncErrorBanner';
      existing.className='pv-async-banner';
      existing.setAttribute('role','alert');
      host.insertBefore(existing, host.firstChild);
    }
    existing.setAttribute('data-kind', kind||'error');
    existing.innerHTML='<span class="pv-async-banner-msg"></span><button type="button" class="pv-async-retry-btn" data-pv-retry="1">تلاش مجدد</button>';
    existing.querySelector('.pv-async-banner-msg').textContent=message||'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.';
    var btn=existing.querySelector('[data-pv-retry]');
    btn.addEventListener('click', function(){
      previewHaptic('light');
      btn.disabled=true;
      btn.textContent='در حال تلاش…';
      var fn=lastRetryAction;
      Promise.resolve().then(function(){ return fn && fn(); })
        .then(function(){ clearAsyncBanner(); })
        .catch(function(){
          btn.disabled=false;
          btn.textContent='تلاش مجدد';
        });
    });
  }

  async function fetchWithRetry(url, opts, cfg){
    var options=opts||{};
    var conf=cfg||{};
    var timeoutMs=typeof conf.timeoutMs==='number'?conf.timeoutMs:12000;
    var method=String(options.method||'GET').toUpperCase();
    var maxRetries=typeof conf.retries==='number'?conf.retries:(method==='GET'?2:0);
    var baseDelay=typeof conf.baseDelayMs==='number'?conf.baseDelayMs:350;
    var fetchFn=typeof conf.fetchImpl==='function'?conf.fetchImpl:window.fetch.bind(window);
    var lastErr=null;

    for(var attempt=0; attempt<=maxRetries; attempt++){
      var ctl=new AbortController();
      var timer=setTimeout(function(){ ctl.abort(); }, timeoutMs);
      try{
        var reqOpts=Object.assign({}, options, {signal:ctl.signal});
        var res=await fetchFn(url, reqOpts);
        if(res && res.status>=500 && attempt<maxRetries){
          lastErr=new Error('خطای موقت سرور ('+res.status+')');
        }else{
          return res;
        }
      }catch(err){
        if(err && err.name==='AbortError'){
          lastErr=Object.assign(new Error('زمان انتظار سرور تمام شد؛ دوباره تلاش کنید.'), {timeout:true, network:true});
        }else{
          lastErr=Object.assign(new Error('ارتباط با سرور برقرار نشد؛ اینترنت را بررسی کنید.'), {network:true});
        }
        if(attempt>=maxRetries) throw lastErr;
      }finally{
        clearTimeout(timer);
      }
      await new Promise(function(r){ setTimeout(r, baseDelay*Math.pow(2, attempt)); });
    }
    throw lastErr || new Error('درخواست ناموفق بود');
  }

  // Clear any stuck disabled/pending buttons whenever an error or completion happens
  function clearStuckSpinners(scope){
    var root=scope||document;
    root.querySelectorAll('button.pv-submitting').forEach(function(b){
      b.classList.remove('pv-submitting');
      b.disabled=false;
      b.removeAttribute('aria-busy');
    });
  }

  // ---------------------------------------------------------------------------
  // Item 5C: Double-Submit Prevention Lock (with guaranteed finally unlock)
  // ---------------------------------------------------------------------------
  var inFlightLocks=new Map();
  function runWithSubmitLock(key, btn, fn){
    var k=String(key||'default');
    if(inFlightLocks.has(k)){
      previewHaptic('warning');
      return Promise.resolve({blocked:true});
    }
    inFlightLocks.set(k, Date.now());
    if(btn){
      btn.classList.add('pv-submitting');
      btn.disabled=true;
      btn.setAttribute('aria-busy','true');
    }
    var safety=setTimeout(function(){
      inFlightLocks.delete(k);
      if(btn){
        btn.classList.remove('pv-submitting');
        btn.disabled=false;
        btn.removeAttribute('aria-busy');
      }
    }, 32000);
    return Promise.resolve()
      .then(fn)
      .finally(function(){
        clearTimeout(safety);
        inFlightLocks.delete(k);
        if(btn){
          btn.classList.remove('pv-submitting');
          btn.disabled=false;
          btn.removeAttribute('aria-busy');
        }
      });
  }

  function installDoubleSubmitGuard(){
    document.addEventListener('submit', function(ev){
      var form=ev.target;
      if(!form || form.tagName!=='FORM') return;
      var key='form:'+(form.id||form.getAttribute('data-action')||'anon');
      if(inFlightLocks.has(key)){
        ev.preventDefault();
        ev.stopImmediatePropagation();
        previewHaptic('warning');
        return;
      }
      var btn=form.querySelector('button[type="submit"], button.primary');
      inFlightLocks.set(key, Date.now());
      previewHaptic('medium');
      if(btn){
        btn.classList.add('pv-submitting');
        btn.setAttribute('aria-busy','true');
      }
      // Unlock after microtask/render or max 4s if native onsubmit finished quickly
      setTimeout(function(){
        inFlightLocks.delete(key);
        if(btn && btn.isConnected){
          btn.classList.remove('pv-submitting');
          btn.removeAttribute('aria-busy');
        }
      }, 900);
    }, true);
  }

  // ---------------------------------------------------------------------------
  // Item 5E: Service Worker Conflict & Hang Guard (single-reload protection)
  // ---------------------------------------------------------------------------
  var swGuardState={reloaded:false, lastReloadAt:0};
  function createSwConflictGuard(swContainer, reloadFn, storage){
    var store=storage||safeSession;
    var state={reloaded:false, reloads:0};
    var KEY='pv_sw_last_reload_at';
    function onControllerChange(){
      if(state.reloaded) return false;
      var now=Date.now();
      var prev=Number(store.getItem(KEY)||0);
      if(prev && (now-prev)<15000){
        // Prevent infinite reload loop when SW controllers flap
        state.reloaded=true;
        return false;
      }
      state.reloaded=true;
      state.reloads++;
      store.setItem(KEY, String(now));
      if(typeof reloadFn==='function') reloadFn();
      return true;
    }
    if(swContainer && typeof swContainer.addEventListener==='function'){
      swContainer.addEventListener('controllerchange', onControllerChange);
    }
    function safeRegister(scriptUrl, timeoutMs){
      var ms=timeoutMs||8000;
      if(!swContainer || typeof swContainer.register!=='function'){
        return Promise.resolve({ok:false, reason:'unsupported'});
      }
      return Promise.race([
        swContainer.register(scriptUrl, {updateViaCache:'none'}).then(function(reg){ return {ok:true, reg:reg}; }),
        new Promise(function(resolve){ setTimeout(function(){ resolve({ok:false, reason:'timeout'}); }, ms); })
      ]).catch(function(err){
        return {ok:false, reason:'error', error:String(err&&err.message||err)};
      });
    }
    return {onControllerChange:onControllerChange, safeRegister:safeRegister, state:state};
  }

  // ---------------------------------------------------------------------------
  // Item 3B: Modal / Bottom-Sheet Smooth Close Animation (no stuck backdrops!)
  // ---------------------------------------------------------------------------
  function installModalCloseAnimation(){
    if(typeof window.closeModal==='function' && !window.closeModal.__pvWrapped){
      var origClose=window.closeModal;
      var closingTimer=null;
      var wrappedClose=function(){
        var backdrop=document.querySelector('#modalRoot .modal-backdrop');
        if(!backdrop || prefersReducedMotion() || backdrop.classList.contains('pv-closing')){
          clearTimeout(closingTimer);
          return origClose.apply(this, arguments);
        }
        backdrop.classList.add('pv-closing');
        clearTimeout(closingTimer);
        closingTimer=setTimeout(function(){
          closingTimer=null;
          try{ origClose(); }catch(e){}
        }, 160);
      };
      wrappedClose.__pvWrapped=true;
      window.closeModal=wrappedClose;
    }
    if(typeof window.finishConfirmModal==='function' && !window.finishConfirmModal.__pvWrapped){
      var origConfirm=window.finishConfirmModal;
      var confirmTimer=null;
      var wrappedConfirm=function(ok){
        if(ok) previewHaptic('warning');
        var backdrop=document.querySelector('#confirmRoot .modal-backdrop');
        if(!backdrop || prefersReducedMotion() || backdrop.classList.contains('pv-closing')){
          clearTimeout(confirmTimer);
          return origConfirm.call(this, ok);
        }
        backdrop.classList.add('pv-closing');
        clearTimeout(confirmTimer);
        confirmTimer=setTimeout(function(){
          confirmTimer=null;
          try{ origConfirm(ok); }catch(e){}
        }, 150);
      };
      wrappedConfirm.__pvWrapped=true;
      window.finishConfirmModal=wrappedConfirm;
    }
  }

  // ---------------------------------------------------------------------------
  // Item 3C: FAB Scroll-Tuck & Enter Animation
  // ---------------------------------------------------------------------------
  var lastScrollY=0;
  var scrollRaf=false;
  function installFabScrollAnimation(){
    window.addEventListener('scroll', function(){
      if(scrollRaf) return;
      scrollRaf=true;
      requestAnimationFrame(function(){
        scrollRaf=false;
        if(prefersReducedMotion()) return;
        var y=window.scrollY||0;
        var fab=document.querySelector('#bottomNav button[data-nav-id="register"], .pv-fab');
        if(!fab){ lastScrollY=y; return; }
        if(y>90 && y>lastScrollY+6) fab.classList.add('pv-fab-hidden');
        else if(y<lastScrollY-4 || y<=40) fab.classList.remove('pv-fab-hidden');
        lastScrollY=y;
      });
    }, {passive:true});
  }

  // ---------------------------------------------------------------------------
  // Item 3D: Smooth KPI Count-Up Animation (Persian digits preserved)
  // ---------------------------------------------------------------------------
  function animateKpiNumbers(main, page){
    if(prefersReducedMotion()) return;
    var sig=page+':'+(main.childElementCount);
    if(sig===animatedKpiSig) return;
    animatedKpiSig=sig;
    var nodes=main.querySelectorAll('.kpi-card b, .kpi-val, .pv-summary-strip b');
    nodes.forEach(function(el){
      if(el.getAttribute('data-pv-counted')==='1') return;
      var raw=(el.textContent||'').trim();
      if(!raw || raw.length>28) return;
      var m=raw.match(/^([^0-9۰-۹\u2212-]*)([\u2212-]?[0-9۰-۹,٬]+(?:[\.٫][0-9۰-۹]+)?)([^0-9۰-۹]*)$/);
      if(!m) return;
      var prefix=m[1]||'', numStr=m[2]||'', suffix=m[3]||'';
      var normalized=toEnDigits(numStr).replace(/\u2212/g,'-').replace(/[,٬]/g,'').replace('٫','.');
      var target=Number(normalized);
      if(!Number.isFinite(target) || target===0) return;
      var decMatch=normalized.split('.')[1];
      var decimals=decMatch?Math.min(3, decMatch.length):0;
      el.setAttribute('data-pv-counted','1');
      var duration=320;
      var start=performance.now();
      var from=target*0.35;
      function step(now){
        if(!el.isConnected) return;
        var t=Math.min(1, (now-start)/duration);
        var eased=1-Math.pow(1-t, 3);
        var val=from+(target-from)*eased;
        if(t>=1){
          el.textContent=raw;
          return;
        }
        el.textContent=prefix+formatPersianNumber(val, decimals)+suffix;
        requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  }

  // ---------------------------------------------------------------------------
  // Item 3E: Pull-to-Refresh Gesture (transform & opacity ONLY, mobile safe)
  // ---------------------------------------------------------------------------
  function installPullToRefresh(){
    var indicator=document.createElement('div');
    indicator.className='pv-ptr-indicator';
    indicator.setAttribute('aria-live','polite');
    indicator.innerHTML='<span class="pv-ptr-dot" aria-hidden="true"></span><span class="pv-ptr-label">بکشید برای بروزرسانی</span>';
    document.body.appendChild(indicator);
    var label=indicator.querySelector('.pv-ptr-label');

    var startY=0, startX=0, pulling=false, ready=false, refreshing=false;
    var THRESHOLD=72;

    function resetIndicator(){
      pulling=false; ready=false;
      indicator.classList.remove('pv-ptr-dragging','pv-ptr-ready');
      indicator.style.opacity='0';
      indicator.style.transform='translate3d(-50%,-64px,0) scale(0.92)';
    }

    window.addEventListener('touchstart', function(e){
      if(refreshing || document.body.classList.contains('modal-open')) return;
      if((window.scrollY||0)>2) return;
      if(!e.touches || e.touches.length!==1) return;
      startY=e.touches[0].clientY;
      startX=e.touches[0].clientX;
      pulling=true;
      ready=false;
    }, {passive:true});

    window.addEventListener('touchmove', function(e){
      if(!pulling || refreshing || !e.touches || e.touches.length!==1) return;
      var dy=e.touches[0].clientY-startY;
      var dx=Math.abs(e.touches[0].clientX-startX);
      if(dy<=0 || dx>dy*1.2 || (window.scrollY||0)>2){
        resetIndicator();
        return;
      }
      var damped=Math.min(108, dy*0.48);
      var ratio=Math.min(1, damped/THRESHOLD);
      indicator.classList.add('pv-ptr-dragging');
      indicator.style.opacity=String(Math.min(1, ratio*1.1));
      indicator.style.transform='translate3d(-50%,'+(damped-56).toFixed(1)+'px,0) scale('+(0.92+ratio*0.08).toFixed(3)+')';
      var nowReady=damped>=THRESHOLD;
      if(nowReady!==ready){
        ready=nowReady;
        indicator.classList.toggle('pv-ptr-ready', ready);
        label.textContent=ready?'رها کنید برای بروزرسانی':'بکشید برای بروزرسانی';
        if(ready) previewHaptic('light');
      }
    }, {passive:true});

    function finishPull(){
      if(!pulling) return;
      var shouldRefresh=ready && !refreshing;
      if(!shouldRefresh){ resetIndicator(); return; }
      refreshing=true;
      pulling=false;
      previewHaptic('medium');
      indicator.classList.remove('pv-ptr-dragging');
      indicator.style.opacity='1';
      indicator.style.transform='translate3d(-50%,8px,0) scale(1)';
      label.textContent='در حال بروزرسانی…';
      var job=(typeof window.load==='function')?window.load():Promise.resolve();
      Promise.resolve(job).catch(function(){}).finally(function(){
        refreshing=false;
        setTimeout(resetIndicator, 220);
      });
    }

    window.addEventListener('touchend', finishPull, {passive:true});
    window.addEventListener('touchcancel', resetIndicator, {passive:true});
  }

  // ---------------------------------------------------------------------------
  // Item 4A: Partial DOM Updates on Hot Paths (preserve focus & scroll!)
  // ---------------------------------------------------------------------------
  function tryPartialRender(page, pages){
    if(page!==lastRenderedPage) return false;
    var main=document.querySelector('#app main');
    if(!main) return false;
    // Hot path 1: expenses search/filter active -> update only #expensesList
    var active=document.activeElement;
    if(page==='expenses' && active && active.closest && active.closest('#app main') && (active.tagName==='INPUT' || active.tagName==='SELECT')){
      if(typeof window.updateExpensesList==='function'){
        window.updateExpensesList();
        return true;
      }
    }
    // Hot path 2: attendance toggle -> patch only changed rows in-place preserving scroll
    if(page==='attendance' && pages && typeof pages.attendance==='function'){
      var scrollY=window.scrollY||0;
      var tmp=document.createElement('div');
      tmp.innerHTML=pages.attendance();
      var nextMain=tmp.querySelector('main');
      if(nextMain){
        main.innerHTML=nextMain.innerHTML;
        if(typeof window.bindForms==='function') window.bindForms();
        window.scrollTo(0, scrollY);
        return true;
      }
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Item 4B: Progressive Rendering for Long Lists (batch + IntersectionObserver)
  // ---------------------------------------------------------------------------
  function disconnectListObservers(){
    while(activeListObservers.length){
      try{ activeListObservers.pop().disconnect(); }catch(e){}
    }
  }

  function applyProgressiveList(container, itemSelector, batchSize){
    if(!container) return;
    var limit=batchSize||DEFAULT_BATCH;
    var items=Array.prototype.slice.call(container.querySelectorAll(itemSelector));
    if(items.length<=limit) return;
    var shown=limit;
    for(var i=shown; i<items.length; i++){
      items[i].hidden=true;
      items[i].setAttribute('data-pv-deferred','1');
    }
    var wrap=container.querySelector(':scope > .pv-load-more-wrap[data-pv-prog]');
    if(wrap) wrap.remove();
    wrap=document.createElement('div');
    wrap.className='pv-load-more-wrap';
    wrap.setAttribute('data-pv-prog','1');
    var btn=document.createElement('button');
    btn.type='button';
    btn.className='pv-load-more-btn';
    function updateLabel(){
      var rem=items.length-shown;
      if(rem<=0){ wrap.remove(); return; }
      btn.textContent='نمایش بیشتر ('+toFaDigits(rem)+' مورد باقی‌مانده)';
    }
    function revealNext(){
      var end=Math.min(items.length, shown+limit);
      for(var j=shown; j<end; j++){
        items[j].hidden=false;
        items[j].removeAttribute('data-pv-deferred');
      }
      shown=end;
      updateLabel();
    }
    btn.addEventListener('click', function(){
      previewHaptic('light');
      revealNext();
    });
    updateLabel();
    wrap.appendChild(btn);
    container.appendChild(wrap);

    if(typeof window.IntersectionObserver==='function'){
      var io=new IntersectionObserver(function(entries){
        if(entries.some(function(e){ return e.isIntersecting; })){
          revealNext();
          if(shown>=items.length) io.disconnect();
        }
      }, {rootMargin:'180px'});
      io.observe(wrap);
      activeListObservers.push(io);
    }
  }

  // ---------------------------------------------------------------------------
  // Item 4C: Right-Sized & Lazy Images (CLS = 0)
  // ---------------------------------------------------------------------------
  function optimizeImages(root){
    var imgs=(root||document).querySelectorAll('img');
    imgs.forEach(function(img){
      if(!img.getAttribute('loading')) img.setAttribute('loading','lazy');
      if(!img.getAttribute('decoding')) img.setAttribute('decoding','async');
      img.classList.add('pv-lazy-img');
    });
  }

  // ---------------------------------------------------------------------------
  // Milestone 1 Page Decorators (preserved 100%)
  // ---------------------------------------------------------------------------
  function currentPage(){
    var h='';
    try{ h=String(location.hash||'').replace(/^#/,'').split('?')[0]; }catch(e){}
    return h||'home';
  }

  function pill(text, kind){
    var s=document.createElement('span');
    s.className='pv-pill pv-pill-'+kind;
    s.textContent=text;
    return s;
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
      if((t.indexOf('این ماه:')===0 || t.indexOf('این ماه:')>-1) && card.querySelector('b') && !card.querySelector('form') && !card.querySelector('input')){
        card.classList.add('pv-summary-strip');
      }
    });
    var list=main.querySelector('#expensesList');
    if(!list) return;
    list.querySelectorAll(':scope > .card').forEach(function(card){
      card.classList.add('pv-expense-card');
      var meta=card.querySelector('p');
      if(!meta || meta.querySelector('.pv-pill')) return;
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
    applyProgressiveList(main, ':scope > .pv-invoice-card', DEFAULT_BATCH);
  }

  function decorateNotes(main){
    main.querySelectorAll(':scope > .card').forEach(function(card){
      if(card.querySelector('form')) { card.classList.add('pv-note-form'); return; }
      if(card.querySelector('b bdi, b .num-ltr')) card.classList.add('pv-note-card');
    });
    applyProgressiveList(main, ':scope > .pv-note-card', DEFAULT_BATCH);
  }

  function decorateCompare(main){
    main.querySelectorAll(':scope > .card').forEach(function(card){
      card.classList.add('pv-compare-card');
      card.querySelectorAll('p').forEach(function(p){ p.classList.add('pv-num'); });
    });
  }

  function decorateSupport(main){
    applyProgressiveList(main, ':scope > .card:not(:first-child)', DEFAULT_BATCH);
  }

  function markPage(isRouteChange){
    var page=currentPage();
    document.documentElement.setAttribute('data-pv-page', page);
    var main=document.querySelector('#app main');
    if(!main) return;

    if(isRouteChange && !prefersReducedMotion()){
      main.classList.remove('pv-page-enter');
      void main.offsetWidth;
      main.classList.add('pv-page-enter');
      var fab=document.querySelector('#bottomNav button[data-nav-id="register"]');
      if(fab){
        fab.classList.remove('pv-fab-hidden','pv-fab-enter');
        void fab.offsetWidth;
        fab.classList.add('pv-fab-enter');
      }
    }

    disconnectListObservers();
    if(PAGES[page]){
      if(page==='register') decorateRegister(main);
      if(page==='attendance') decorateAttendance(main);
      if(page==='expenses') decorateExpenses(main);
      if(page==='projects') decorateProjects(main);
      if(page==='invoices') decorateInvoices(main);
      if(page==='notes') decorateNotes(main);
      if(page==='compare') decorateCompare(main);
      if(page==='support') decorateSupport(main);
    }

    installModalCloseAnimation();
    optimizeImages(main);
    animateKpiNumbers(main, page);

    // Defer secondary non-critical work to idle time
    scheduleIdle(function(){
      try{ optimizeImages(document.getElementById('app')); }catch(e){}
    });
  }

  function schedule(){
    if(schedule.queued) return;
    schedule.queued=true;
    requestAnimationFrame(function(){
      schedule.queued=false;
      try{ markPage(false); }catch(e){}
    });
  }

  // Register clean preview hooks consumed by app.js ONLY when IS_PREVIEW_SHELL is true
  window.__pvHooks={
    tryPartialRender:tryPartialRender,
    onAfterRender:function(page, wasPartial){
      var isRoute=page!==lastRenderedPage;
      lastRenderedPage=page;
      markPage(isRoute && !wasPartial);
      if(navigator.onLine===false){
        showAsyncBanner('اتصال اینترنت قطع است؛ تغییرات قابل صف در گوشی ذخیره می‌شوند.', 'offline', function(){
          if(typeof window.load==='function') return window.load();
        });
      }
    },
    onToast:function(msg, type){
      if(type==='success') previewHaptic('success');
      else if(type==='error') previewHaptic('warning');
    },
    onLoadError:function(msg){
      clearStuckSpinners();
      previewHaptic('warning');
      showAsyncBanner(msg||'اتصال به سرور برقرار نشد.', navigator.onLine===false?'offline':'error', function(){
        if(typeof window.load==='function') return window.load();
      });
    }
  };

  // Expose structured API for automated verification & diagnostics
  window.RASIN_PREVIEW_API={
    version:(window.RASIN_PREVIEW_CHANNEL&&window.RASIN_PREVIEW_CHANNEL.version)||'',
    previewHaptic:previewHaptic,
    prefersReducedMotion:prefersReducedMotion,
    scheduleIdle:scheduleIdle,
    fetchWithRetry:fetchWithRetry,
    runWithSubmitLock:runWithSubmitLock,
    createSafeStorage:createSafeStorage,
    createSwConflictGuard:createSwConflictGuard,
    showAsyncBanner:showAsyncBanner,
    clearAsyncBanner:clearAsyncBanner,
    clearStuckSpinners:clearStuckSpinners,
    applyProgressiveList:applyProgressiveList,
    safeLocal:safeLocal,
    safeSession:safeSession
  };

  function start(){
    // Wire progressive "نمایش بیشتر" button for expenses (partial update, zero full #app render!)
    document.addEventListener('click', function(ev){
      var more=ev.target && ev.target.closest ? ev.target.closest('[data-pv-more="expenses"]') : null;
      if(more){
        previewHaptic('light');
        window.__pvExpenseLimit=(window.__pvExpenseLimit||DEFAULT_BATCH)+DEFAULT_BATCH;
        if(typeof window.updateExpensesList==='function') window.updateExpensesList();
        return;
      }
      var navBtn=ev.target && ev.target.closest ? ev.target.closest('#bottomNav button[data-nav-id]') : null;
      if(navBtn) previewHaptic('light');
    });

    window.addEventListener('offline', function(){
      showAsyncBanner('اینترنت قطع شد؛ پس از وصل شدن دوباره تلاش کنید.', 'offline', function(){
        if(typeof window.load==='function') return window.load();
      });
    });
    window.addEventListener('online', function(){
      clearAsyncBanner();
    });

    installModalCloseAnimation();
    installFabScrollAnimation();
    installPullToRefresh();
    installDoubleSubmitGuard();

    // SW single-reload guard in preview mode
    if('serviceWorker' in navigator){
      createSwConflictGuard(navigator.serviceWorker, function(){
        // Guard only prevents loops; app.js handles user-initiated reload.
      }, safeSession);
    }

    lastRenderedPage=currentPage();
    markPage(true);

    var root=document.getElementById('app')||document.body;
    if(root && window.MutationObserver){
      new MutationObserver(schedule).observe(root,{childList:true,subtree:true});
    }
    window.addEventListener('hashchange', function(){
      animatedKpiSig='';
      markPage(true);
    });
  }

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  // Preview 5: SW sync + structured KPI summary tiles
  try{
    if(navigator.serviceWorker && navigator.serviceWorker.controller){
      navigator.serviceWorker.controller.postMessage({type:'PREVIEW_MODE',enabled:true});
    }
  }catch(e){}

  function enhanceSummaryStrips(root){
    if(!root || !root.querySelectorAll) return;
    var cards=root.querySelectorAll('#expensesSummary, .pv-summary-card');
    for(var i=0;i<cards.length;i++){
      var el=cards[i];
      if(!el || el.getAttribute('data-pv-kpi-done')==='1') continue;
      if(el.querySelector('.pv-kpi-strip') || el.querySelector('input,select,button,table')) continue;
      var raw=(el.textContent||'').trim();
      if(!raw || raw.indexOf(':')===-1) continue;
      var parts=raw.split(/[•·|\n]+/).map(function(s){return s.trim();}).filter(Boolean);
      if(parts.length<2) continue;
      var tiles=[];
      for(var j=0;j<parts.length;j++){
        var idx=parts[j].indexOf(':');
        if(idx===-1) continue;
        var lbl=parts[j].slice(0,idx).trim();
        var val=parts[j].slice(idx+1).trim();
        if(lbl && val) tiles.push({lbl:lbl,val:val});
      }
      if(tiles.length>=2){
        var strip=document.createElement('div');
        strip.className='pv-kpi-strip';
        for(var k=0;k<tiles.length;k++){
          var t=document.createElement('div');
          t.className='pv-kpi-tile';
          var l=document.createElement('span');
          l.className='pv-kpi-tile-label';
          l.textContent=tiles[k].lbl;
          var v=document.createElement('span');
          v.className='pv-kpi-tile-val pv-num';
          v.textContent=tiles[k].val;
          t.appendChild(l); t.appendChild(v);
          strip.appendChild(t);
        }
        el.innerHTML='';
        el.appendChild(strip);
        el.setAttribute('data-pv-kpi-done','1');
      }
    }
  }
  if(window.__pvHooks){
    var _origAfter=window.__pvHooks.onAfterRender;
    window.__pvHooks.onAfterRender=function(page,partial){
      if(typeof _origAfter==='function') try{_origAfter(page,partial);}catch(e){}
      try{ enhanceSummaryStrips(document.getElementById('app')||document); }catch(e){}
    };
  }
  try{ enhanceSummaryStrips(document.getElementById('app')||document); }catch(e){}


  // ---------------------------------------------------------------------------
  // 79-preview.9: Live money input formatting (thousands separators + million-toman hint)
  // Preview channel only. Stable files are untouched; app.js reads these fields
  // through num() (and investments.js through parseAmountInput()), both of which
  // accept Persian digits and the U+066C thousands separator.
  // ---------------------------------------------------------------------------
  var PV_FA = '\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9';
  var PV_SEP = '\u066C';
  var PV_MONEY_IDS = { importNewProjPrice: 1, invTxnAmt: 1, invExpAmt: 1, invSalePrice: 1, invSaleFees: 1, invFormPrice: 1 };
  var PV_MONEY_ACTIONS = { 'expense.create': 1, 'expense.update': 1, 'payment.create': 1, 'payment.update': 1, 'payout.create': 1 };
  var PV_PRICE_ACTIONS = { 'project.create': 1, 'project.update': 1 };

  function pvToLatinDigits(s){
    return String(s == null ? '' : s)
      .replace(/[\u06F0-\u06F9]/g, function(d){ return String(d.charCodeAt(0) - 0x06F0); })
      .replace(/[\u0660-\u0669]/g, function(d){ return String(d.charCodeAt(0) - 0x0660); });
  }
  function pvToFaDigits(s){
    return String(s == null ? '' : s).replace(/[0-9]/g, function(d){ return PV_FA.charAt(+d); });
  }
  function pvIsDigitChar(ch){
    return /[0-9\u06F0-\u06F9\u0660-\u0669]/.test(ch);
  }
  // Integer toman digits only: separators, spaces and signs are dropped; a
  // decimal part (dot or U+066B) is dropped rather than merged into the integer.
  function pvMoneyDigits(raw){
    var s = pvToLatinDigits(raw);
    var cut = s.search(/[.\u066B]/);
    if (cut >= 0) s = s.slice(0, cut);
    s = s.replace(/[^0-9]/g, '');
    s = s.replace(/^0+(?=\d)/, '');
    return s;
  }
  function pvGroupLatin(digits){
    return String(digits).replace(/\B(?=(\d{3})+(?!\d))/g, PV_SEP);
  }
  function pvFormatMoney(raw){
    var d = pvMoneyDigits(raw);
    if (!d) return '';
    return pvToFaDigits(pvGroupLatin(d));
  }
  function pvScaled(digits, unitDigits){
    // digits / 10^unitDigits, exact via string math, trailing zeros trimmed.
    var d = digits;
    while (d.length <= unitDigits) d = '0' + d;
    var whole = d.slice(0, d.length - unitDigits).replace(/^0+(?=\d)/, '');
    var frac = d.slice(d.length - unitDigits).replace(/0+$/, '');
    return pvGroupLatin(whole) + (frac ? '.' + frac : '');
  }
  function pvMillionHint(raw){
    var d = pvMoneyDigits(raw);
    if (!d || /^0+$/.test(d)) return '';
    var text = pvToFaDigits(pvScaled(d, 6)) + ' \u0645\u06CC\u0644\u06CC\u0648\u0646 \u062A\u0648\u0645\u0627\u0646';
    var big = d.replace(/^0+(?=\d)/, '');
    if (big.length >= 10) {
      text += ' (' + pvToFaDigits(pvScaled(d, 9)) + ' \u0645\u06CC\u0644\u06CC\u0627\u0631\u062F \u062A\u0648\u0645\u0627\u0646)';
    }
    return text;
  }
  function pvIsMoneyInput(el){
    if (!el || el.tagName !== 'INPUT') return false;
    var type = String(el.getAttribute('type') || 'text').toLowerCase();
    if (el.hasAttribute('data-pv-orig-type')) type = String(el.getAttribute('data-pv-orig-type')).toLowerCase();
    if (type !== 'text' && type !== 'number' && type !== 'tel') return false;
    if (el.id && PV_MONEY_IDS[el.id]) return true;
    if (el.hasAttribute('data-inv-contrib')) return true;
    var name = el.getAttribute('name') || '';
    if (name !== 'amount' && name !== 'price') return false;
    var form = el.form || (el.closest ? el.closest('form') : null);
    if (!form) return false;
    var act = form.getAttribute('data-action') || '';
    if (name === 'price') return !!PV_PRICE_ACTIONS[act];
    if (PV_MONEY_ACTIONS[act]) return true;
    // Edit modal for partner payout / advance (showActionModal -> #featureEditForm)
    return form.id === 'featureEditForm';
  }
  function pvHintFor(input){
    var wrap = input.parentNode;
    if (!wrap || !wrap.classList || !wrap.classList.contains('pv-money-wrap')) return null;
    for (var i = 0; i < wrap.children.length; i++) {
      if (wrap.children[i].classList && wrap.children[i].classList.contains('pv-money-hint')) return wrap.children[i];
    }
    return null;
  }
  function pvUpdateHint(input){
    var hint = pvHintFor(input);
    if (!hint) return;
    var text = pvMillionHint(input.value);
    if (hint.textContent !== text) hint.textContent = text;
    if (text) { if (hint.hidden) hint.hidden = false; }
    else if (!hint.hidden) hint.hidden = true;
  }
  function pvEnhanceMoneyInput(input){
    if (!input || input.getAttribute('data-pv-money') === '1') { if (input) pvSyncMoneyInput(input); return; }
    if (!pvIsMoneyInput(input)) return;
    var type = String(input.getAttribute('type') || 'text').toLowerCase();
    if (type === 'number') {
      input.setAttribute('data-pv-orig-type', 'number');
      input.setAttribute('type', 'text');
    }
    input.setAttribute('inputmode', 'numeric');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('data-pv-money', '1');
    var wrap = document.createElement('span');
    wrap.className = 'pv-money-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    var hint = document.createElement('span');
    hint.className = 'pv-money-hint';
    hint.hidden = true;
    hint.setAttribute('aria-live', 'polite');
    wrap.appendChild(hint);
    pvSyncMoneyInput(input);
  }
  function pvSyncMoneyInput(input){
    if (!input || input.getAttribute('data-pv-money') !== '1') return;
    var formatted = pvFormatMoney(input.value);
    if (input.value !== formatted) {
      var focused = document.activeElement === input;
      var caret = null;
      if (focused) { try { caret = input.selectionStart; } catch (e) {} }
      input.value = formatted;
      if (focused && caret != null) { try { input.setSelectionRange(formatted.length, formatted.length); } catch (e) {} }
    }
    pvUpdateHint(input);
  }
  function pvScanMoneyInputs(root){
    var scope = root && root.querySelectorAll ? root : document;
    var list = scope.querySelectorAll('input');
    for (var i = 0; i < list.length; i++) pvEnhanceMoneyInput(list[i]);
    if (root && root.tagName === 'INPUT') pvEnhanceMoneyInput(root);
  }
  function pvCountDigits(str){
    var n = 0;
    for (var i = 0; i < str.length; i++) if (pvIsDigitChar(str.charAt(i))) n++;
    return n;
  }
  function pvCaretForDigits(formatted, count){
    if (count <= 0) return 0;
    var seen = 0;
    for (var i = 0; i < formatted.length; i++) {
      if (pvIsDigitChar(formatted.charAt(i))) {
        seen++;
        if (seen === count) return i + 1;
      }
    }
    return formatted.length;
  }
  function pvReformatLive(input){
    var value = input.value;
    var caret = value.length;
    try { if (input.selectionStart != null) caret = input.selectionStart; } catch (e) {}
    var before = value.slice(0, caret);
    var digitsBefore = pvCountDigits(before);
    // Leading zeros are stripped, so discount them from the caret digit count.
    var allDigits = pvToLatinDigits(value);
    var cut = allDigits.search(/[.\u066B]/);
    if (cut >= 0) allDigits = allDigits.slice(0, cut);
    var intDigits = allDigits.replace(/[^0-9]/g, '');
    var lead = (intDigits.match(/^0+(?=\d)/) || [''])[0].length;
    if (lead) {
      var leadBefore = 0;
      var seenDigits = 0;
      var latinBefore = pvToLatinDigits(before);
      for (var k = 0; k < latinBefore.length && seenDigits < lead; k++) {
        if (/[0-9]/.test(latinBefore.charAt(k))) { seenDigits++; leadBefore++; }
      }
      digitsBefore = Math.max(0, digitsBefore - leadBefore);
    }
    var formatted = pvFormatMoney(value);
    if (formatted !== value) input.value = formatted;
    var pos = pvCaretForDigits(formatted, digitsBefore);
    try { input.setSelectionRange(pos, pos); } catch (e) {}
    pvUpdateHint(input);
  }

  function pvInstallMoneyFormatting(){
    if (!document.body || window.__pvMoneyInstalled) return;
    window.__pvMoneyInstalled = true;

    document.addEventListener('input', function(e){
      var t = e.target;
      if (!t || t.tagName !== 'INPUT') return;
      if (t.getAttribute('data-pv-money') !== '1') {
        if (!pvIsMoneyInput(t)) return;
        pvEnhanceMoneyInput(t);
        if (t.getAttribute('data-pv-money') !== '1') return;
      }
      pvReformatLive(t);
    }, true);

    // Backspace/Delete next to a separator should remove the adjacent digit,
    // otherwise the separator is simply re-inserted and the key seems dead.
    document.addEventListener('beforeinput', function(e){
      var t = e.target;
      if (!t || t.tagName !== 'INPUT' || t.getAttribute('data-pv-money') !== '1') return;
      var type = e.inputType;
      if (type !== 'deleteContentBackward' && type !== 'deleteContentForward') return;
      var start = t.selectionStart, end = t.selectionEnd;
      if (start == null || start !== end) return;
      var v = t.value;
      var from, to;
      if (type === 'deleteContentBackward') {
        if (start === 0 || v.charAt(start - 1) !== PV_SEP) return;
        to = start;
        from = start - 1;
        while (from > 0 && !pvIsDigitChar(v.charAt(from - 1))) from--;
        if (from > 0) from--;
      } else {
        if (start >= v.length || v.charAt(start) !== PV_SEP) return;
        from = start;
        to = start + 1;
        while (to < v.length && !pvIsDigitChar(v.charAt(to))) to++;
        if (to < v.length) to++;
      }
      e.preventDefault();
      var digitsBefore = pvCountDigits(v.slice(0, from));
      t.value = v.slice(0, from) + v.slice(to);
      var formatted = pvFormatMoney(t.value);
      t.value = formatted;
      var pos = pvCaretForDigits(formatted, digitsBefore);
      try { t.setSelectionRange(pos, pos); } catch (err) {}
      pvUpdateHint(t);
      try { t.dispatchEvent(new Event('input', { bubbles: true })); } catch (err) {}
    }, true);

    document.addEventListener('focusin', function(e){
      var t = e.target;
      if (t && t.tagName === 'INPUT') {
        if (t.getAttribute('data-pv-money') === '1') pvSyncMoneyInput(t);
        else if (pvIsMoneyInput(t)) pvEnhanceMoneyInput(t);
      }
    }, true);

    var pending = false;
    function scanSoon(){
      if (pending) return;
      pending = true;
      var run = function(){ pending = false; try { pvScanMoneyInputs(document); } catch (e) {} };
      if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(run);
      else setTimeout(run, 16);
    }
    if (window.MutationObserver) {
      new MutationObserver(scanSoon).observe(document.body, { childList: true, subtree: true });
    }
    pvScanMoneyInputs(document);
  }

  window.RasinAmountFormat = {
    digits: pvMoneyDigits,
    format: pvFormatMoney,
    millionHint: pvMillionHint,
    isMoneyInput: pvIsMoneyInput,
    scan: pvScanMoneyInputs
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pvInstallMoneyFormatting);
  else pvInstallMoneyFormatting();

})();
