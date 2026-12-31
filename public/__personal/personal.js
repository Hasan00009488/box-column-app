/* Owner-Only Personal Ledger Module (v82)
 * Served ONLY to the authenticated primary owner admin via /__personal/personal.js.
 * Memory-only state: NEVER persisted to localStorage, IndexedDB, or offline queue.
 */
(function () {
  if (window.__rasinPersonalLoaded) return;
  window.__rasinPersonalLoaded = true;

  var FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  function toFa(s) { return String(s == null ? '' : s).replace(/[0-9]/g, function (d) { return FA_DIGITS[+d]; }); }
  function toEn(s) {
    return String(s == null ? '' : s)
      .replace(/[\u06F0-\u06F9]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); })
      .replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function fmtInt(n) {
    var v = Math.trunc(Number(n) || 0);
    var neg = v < 0;
    var abs = Math.abs(v);
    var g = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, '\u066C');
    return (neg ? '\u2212' : '') + toFa(g);
  }
  function parseAmt(raw) {
    var s = toEn(raw).replace(/[^0-9]/g, '');
    if (!s) return NaN;
    return Number(s);
  }
  function cleanName(raw) {
    return String(raw == null ? '' : raw)
      .replace(/\u064A/g, '\u06CC')
      .replace(/\u0643/g, '\u06A9')
      .replace(/[\u00A0\s]+/g, ' ')
      .trim();
  }
  function normName(raw) {
    return toEn(cleanName(raw)).replace(/\u200C/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function fmtDate(d) {
    if (!d) return '—';
    var parts = toEn(String(d)).split('-');
    if (parts.length !== 3) return toFa(d);
    return '\u2066' + toFa(parts[0]) + '/' + toFa(parts[1]) + '/' + toFa(parts[2]) + '\u2069';
  }
  function money(n) {
    return '<span class="pl-money"><bdi>' + esc(maskVal(fmtInt(n))) + '</bdi> <small>تومان</small></span>';
  }
  function todayJalali() {
    try {
      var parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(new Date());
      var y = toEn((parts.find(function (p) { return p.type === 'year'; }) || {}).value || '1405');
      var m = toEn((parts.find(function (p) { return p.type === 'month'; }) || {}).value || '01').padStart(2, '0');
      var d = toEn((parts.find(function (p) { return p.type === 'day'; }) || {}).value || '01').padStart(2, '0');
      return y + '-' + m + '-' + d;
    } catch (e) {
      return '1405-10-09';
    }
  }

  var ICONS = {
    wallet: '<path d="M20 7H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/><path d="M21 12H17a2 2 0 0 0 0 4h4v-4z"/>',
    back: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'
  };
  function ic(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  var KIND_META = {
    receivable: { label: 'طلبکار شدم', badge: 'pl-badge-ok' },
    debt: { label: 'بدهکار شدم', badge: 'pl-badge-danger' },
    received: { label: 'پول گرفتم', badge: 'pl-badge-info' },
    paid: { label: 'پول دادم', badge: 'pl-badge-warn' }
  };

  // Memory-only state
  var st = {
    open: false,
    view: 'main', // 'main' | 'person'
    tab: 'dashboard', // 'dashboard' | 'people' | 'accounts' | 'stream' | 'report'
    dashboard: null,
    financeTx: [],
    months: 6,
    activePersonId: null,
    hideAmounts: false,
    loading: false,
    summary: null,
    personDetail: null,
    report: null,
    backups: [],
    search: '',
    filter: 'all', // 'all' | 'receivable' | 'debt' | 'overdue' | 'settled'
    reportFilters: { from: '', to: '', person_id: '' },
    modal: null, // null | { kind: 'entry', ... } | { kind: 'person', ... } | { kind: 'confirm', ... }
    submitting: false
  };

  function isOwnerSession() {
    return typeof window.__rasinIsPrimaryOwner === 'function' && !!window.__rasinIsPrimaryOwner();
  }

  function isAuthScreen() {
    return !!document.querySelector('#pinAuthForm, #authUsername, #loginProgressBar');
  }

  function notify(msg, type) {
    try {
      if (typeof window.toast === 'function') { window.toast(msg, type === 'error' ? 'err' : 'ok'); return; }
    } catch (e) {}
    var el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'plToast';
      el.className = 'pl-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    } else if (el.id === 'toast' && !el.isConnected) return;
    el.textContent = msg;
    el.style.display = 'block';
    setTimeout(function () { el.style.display = 'none'; }, 2800);
  }

  function maskVal(text) {
    return st.hideAmounts ? '•••••' : text;
  }

  function statusSentence(name, balance) {
    var b = Math.trunc(Number(balance) || 0);
    var nm = cleanName(name) || 'طرف حساب';
    if (b > 0) return maskVal(fmtInt(b) + ' تومان') + ' از ' + nm + ' طلب دارم';
    if (b < 0) return maskVal(fmtInt(-b) + ' تومان') + ' به ' + nm + ' بدهکارم';
    return 'حسابم با ' + nm + ' تسویه است';
  }

  async function api(path, opts) {
    var o = Object.assign({ credentials: 'same-origin' }, opts || {});
    o.headers = Object.assign({ 'x-box-app': '1' }, o.headers || {});
    if (o.body && typeof o.body !== 'string') {
      o.headers['content-type'] = 'application/json';
      o.body = JSON.stringify(o.body);
    }
    var res = await fetch(path, o);
    var data = await res.json().catch(function () { return null; });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) cleanupOnLogout();
      throw new Error((data && data.error) ? data.error : ('خطای سرور (' + res.status + ')'));
    }
    return data;
  }

  async function refreshSummary(silent) {
    if (!isOwnerSession()) return;
    if (!silent) { st.loading = true; render(); }
    try {
      st.summary = await api('/api/personal/summary');
      try { st.dashboard = await api('/api/personal/dashboard?months=' + st.months); } catch (e2) { st.dashboard = null; }
      if (st.view === 'person' && st.activePersonId) {
        st.personDetail = await api('/api/personal/people/' + encodeURIComponent(st.activePersonId));
      }
      if (st.tab === 'report') {
        await loadReport();
        try { st.catReport = await api('/api/personal/category-report'); } catch (e3) { st.catReport = null; }
      }
    } catch (err) {
      if (!silent) notify(err.message || 'خطا در دریافت حساب شخصی', 'error');
    } finally {
      st.loading = false;
      if (st.open) render();
    }
  }

  async function loadReport() {
    var qs = new URLSearchParams();
    if (st.reportFilters.from) qs.set('from', st.reportFilters.from);
    if (st.reportFilters.to) qs.set('to', st.reportFilters.to);
    if (st.reportFilters.person_id) qs.set('person_id', st.reportFilters.person_id);
    var [rep, bks] = await Promise.all([
      api('/api/personal/report' + (qs.toString() ? '?' + qs.toString() : '')),
      api('/api/personal/backups')
    ]);
    st.report = rep;
    st.backups = (bks && bks.backups) || [];
  }

  function syncChrome() {
    var open = !!(st.open && isOwnerSession() && !isAuthScreen());
    document.documentElement.classList.toggle('pl-section-open', open);
    if (document.body) document.body.classList.toggle('pl-section-open', open);
  }

  function cleanupOnLogout() {
    st.open = false;
    st.view = 'main';
    st.activePersonId = null;
    st.summary = null;
    st.personDetail = null;
    st.report = null;
    st.backups = [];
    st.modal = null;
    renderModal();
    syncChrome();
    var cards = document.querySelectorAll('[data-pl-home-card="1"]');
    for (var i = 0; i < cards.length; i++) cards[i].remove();
    if (location.hash && location.hash.indexOf('#personal') === 0) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    }
  }
  window.__rasinPersonal = { cleanup: cleanupOnLogout, openMain: openMain };

  function ensureHomeCard() {
    syncChrome();
    var grid = document.querySelector('#app .home-tools-grid');
    var shouldShow = isOwnerSession() && !st.open && !isAuthScreen() && !!grid;
    var existing = document.querySelectorAll('[data-pl-home-card="1"]');
    if (!shouldShow) {
      for (var i = 0; i < existing.length; i++) existing[i].remove();
      return;
    }
    if (existing.length === 1 && existing[0].parentNode === grid) return;
    if (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.ownerLayout === 'bento') {
      // Owner luxury shell: app.js renders the personal entry inside
      // .owner-lux-actions; never relocate it into the tools grid.
      for (var k = 1; k < existing.length; k++) existing[k].remove();
      return;
    }
    if (existing.length) {
      var keepCard = existing[0];
      for (var j = 1; j < existing.length; j++) existing[j].remove();
      grid.appendChild(keepCard); // move the existing node; never swap its style/identity
      return;
    }
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pl-home-card';
    btn.setAttribute('data-pl-home-card', '1');
    btn.setAttribute('aria-label', 'حساب شخصی');
    btn.innerHTML =
      '<span class="pl-home-ic" aria-hidden="true">' + ic('wallet') + '</span>' +
      '<span class="pl-home-txt"><b>حساب شخصی</b><span>فقط برای شما</span></span>';
    grid.appendChild(btn);
  }

  function openMain(pushHash) {
    if (!isOwnerSession()) return;
    st.open = true;
    st.view = 'main';
    st.activePersonId = null;
    if (window.__rasinSaveRoute) window.__rasinSaveRoute('#personal');
    if (pushHash !== false && location.hash !== '#personal') {
      try { history.pushState(null, '', '#personal'); } catch (e) { location.hash = '#personal'; }
    }
    render();
    refreshSummary(false);
  }

  function openPerson(personId, pushHash) {
    if (!isOwnerSession()) return;
    st.open = true;
    st.view = 'person';
    st.activePersonId = personId;
    st.personDetail = null;
    var h = '#personal/person/' + encodeURIComponent(personId);
    if (window.__rasinSaveRoute) window.__rasinSaveRoute(h);
    if (pushHash !== false && location.hash !== h) {
      try { history.pushState(null, '', h); } catch (e) { location.hash = h; }
    }
    render();
    (async function () {
      try {
        if (!st.summary) st.summary = await api('/api/personal/summary');
        st.personDetail = await api('/api/personal/people/' + encodeURIComponent(personId));
        if (st.open && st.view === 'person' && st.activePersonId === personId) render();
      } catch (err) {
        notify(err.message || 'خطا در دریافت اطلاعات شخص', 'error');
      }
    })();
  }

  function exitToHome() {
    st.open = false;
    st.modal = null;
    renderModal();
    syncChrome();
    if (location.hash.indexOf('#personal') === 0) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    }
    if (window.__rasinSaveRoute) window.__rasinSaveRoute('#home');
    var homeBtn = document.querySelector('#bottomNav button[data-nav-id="home"], #bottomNav button:first-child');
    if (homeBtn) homeBtn.click();
    else if (typeof window.go === 'function') window.go('home');
  }

  function renderMainView() {
    var sum = st.summary || { totals: { total_receivables: 0, total_debts: 0, net_balance: 0, overdue_count: 0 }, people: [], recent_entries: [] };
    var t = sum.totals || {};
    var net = Number(t.net_balance || 0);
    var netDesc = net > 0 ? 'در مجموع طلبکارید' : (net < 0 ? 'در مجموع بدهکارید' : 'حساب‌های شخصی تسویه است');

    var headerHtml =
      '<div class="pl-header">' +
        '<div class="pl-header-start">' +
          '<button type="button" class="pl-btn" data-pl-action="exit-home">' + ic('back') + '<span>بازگشت</span></button>' +
          '<div class="pl-title-wrap"><h1 class="pl-title">حساب شخصی</h1><span class="pl-sub">دفتر خصوصی طلب و بدهی (فقط برای شما)</span></div>' +
        '</div>' +
        '<div class="pl-header-actions">' +
          '<span class="or-lock-badge pl-owner-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="13" height="13" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><span>فقط مالک</span></span>' +
          '<button type="button" class="pl-btn pl-btn-icon" data-pl-action="toggle-mask" aria-label="' + (st.hideAmounts ? 'نمایش مبالغ' : 'پنهان کردن مبالغ') + '" title="' + (st.hideAmounts ? 'نمایش مبالغ' : 'پنهان کردن مبالغ') + '">' + ic(st.hideAmounts ? 'eyeOff' : 'eye') + '</button>' +
        '</div>' +
      '</div>';

    var summaryHtml =
      '<section class="pl-summary-card" aria-label="خلاصه حساب شخصی">' +
        '<span class="pl-net-label">مانده کل</span>' +
        '<div class="pl-net-val"><bdi dir="ltr">' + esc(maskVal(fmtInt(Math.abs(net)))) + '</bdi> <small>تومان</small></div>' +
        '<div class="pl-net-desc">' + esc(netDesc) + (t.overdue_count ? ' • <span class="pl-badge pl-badge-danger">' + esc(toFa(t.overdue_count)) + ' سررسید گذشته</span>' : '') + '</div>' +
        '<div class="pl-summary-split">' +
          '<div class="pl-split-box is-pos"><span>جمع طلب من</span><b>' + esc(maskVal(fmtInt(t.total_receivables || 0) + ' تومان')) + '</b></div>' +
          '<div class="pl-split-box is-neg"><span>جمع بدهی من</span><b>' + esc(maskVal(fmtInt(t.total_debts || 0) + ' تومان')) + '</b></div>' +
        '</div>' +
      '</section>';

    var actionsHtml =
      '<div class="pl-action-bar">' +
        '<button type="button" class="pl-btn pl-btn-primary" data-pl-action="open-new-entry">' + ic('plus') + ' ثبت جدید</button>' +
        '<button type="button" class="pl-btn" data-pl-action="open-add-person">' + ic('plus') + ' افزودن شخص</button>' +
      '</div>';

    var tabDefs = [['dashboard', 'داشبورد'], ['people', 'اشخاص'], ['accounts', 'حساب‌ها'], ['stream', 'گردش'], ['report', 'گزارش']];
    var tabsHtml =
      '<div class="pl-tabs" role="tablist">' +
        tabDefs.map(function (td) {
          return '<button type="button" role="tab" aria-selected="' + (st.tab === td[0]) + '" class="pl-tab' + (st.tab === td[0] ? ' is-active' : '') + '" data-pl-tab="' + td[0] + '">' + td[1] + '</button>';
        }).join('') +
      '</div>';

    var bodyHtml = '';
    if (st.tab === 'dashboard') bodyHtml = renderDashboard();
    else if (st.tab === 'people') bodyHtml = renderPeopleTab(sum.people || []);
    else if (st.tab === 'accounts') bodyHtml = renderAccountsTab();
    else if (st.tab === 'stream') bodyHtml = renderStreamTab(sum.recent_entries || []);
    else bodyHtml = renderReportTab();

    var sideHtml =
      '<aside class="pl-sidebar" aria-label="منوی حساب شخصی">' +
        '<div class="pl-side-brand">' + ic('wallet') + '<b>حساب شخصی</b></div>' +
        '<nav class="pl-side-nav">' +
          tabDefs.map(function (td) {
            return '<button type="button" class="pl-side-link' + (st.tab === td[0] ? ' is-active' : '') + '" data-pl-tab="' + td[0] + '">' + td[1] + '</button>';
          }).join('') +
        '</nav>' +
        '<button type="button" class="pl-btn pl-side-exit" data-pl-action="exit-home">' + ic('back') + '<span>بازگشت به خانه</span></button>' +
      '</aside>';

    return '<div class="pl-layout">' + sideHtml + '<div class="pl-shell">' + headerHtml +
      (st.tab === 'dashboard' ? '' : summaryHtml + actionsHtml) + tabsHtml + bodyHtml + '</div></div>';
  }


  var MONTH_NAMES = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
  var FIN_KIND = {
    income: { label: 'درآمد', cls: 'is-income', arrow: 'down' },
    expense: { label: 'هزینه', cls: 'is-expense', arrow: 'up' },
    transfer: { label: 'انتقال', cls: 'is-transfer', arrow: 'swap' },
    receivable: { label: 'طلبکار شدم', cls: 'is-income', arrow: 'up' },
    debt: { label: 'بدهکار شدم', cls: 'is-expense', arrow: 'down' },
    received: { label: 'پول گرفتم', cls: 'is-income', arrow: 'down' },
    paid: { label: 'پول دادم', cls: 'is-expense', arrow: 'up' }
  };
  var CHART_COLORS = ['var(--accent)', 'var(--danger-text)', 'var(--warn-text)', 'var(--info-text)', 'var(--ok-text)', 'var(--muted)'];

  function arrowIcon(dir) {
    var path = dir === 'down' ? '<path d="M12 4v14"/><path d="M6 12l6 6 6-6"/>'
      : dir === 'up' ? '<path d="M12 20V6"/><path d="M6 12l6-6 6 6"/>'
      : '<path d="M4 8h14"/><path d="M14 4l4 4-4 4"/><path d="M20 16H6"/><path d="M10 12l-4 4 4 4"/>';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  }

  function monthLabel(ym) {
    var m = Number(String(ym).slice(5, 7));
    return MONTH_NAMES[m - 1] || ym;
  }

  function areaChart(trend) {
    var w = 640, h = 230, padL = 16, padR = 16, padT = 18, padB = 34;
    var max = 0;
    trend.forEach(function (t) { max = Math.max(max, t.income, t.expense); });
    if (max <= 0) {
      return '<div class="pl-chart-empty"><p>هنوز درآمد یا هزینه‌ای ثبت نشده است.</p><span>با ثبت درآمد و هزینه، روند ۶ ماه اینجا نمایش داده می‌شود.</span></div>';
    }
    var n = trend.length;
    var x = function (i) { return padR + (n === 1 ? 0 : (w - padL - padR) * (n - 1 - i) / (n - 1)); }; // RTL: oldest on right
    var y = function (v) { return padT + (h - padT - padB) * (1 - v / max); };
    function smooth(key) {
      var pts = trend.map(function (t, i) { return [x(i), y(t[key])]; });
      var d = 'M' + pts[0][0] + ' ' + pts[0][1];
      for (var i = 1; i < pts.length; i++) {
        var p0 = pts[i - 1], p1 = pts[i];
        var cx = (p0[0] + p1[0]) / 2;
        d += ' C' + cx + ' ' + p0[1] + ' ' + cx + ' ' + p1[1] + ' ' + p1[0] + ' ' + p1[1];
      }
      return { d: d, pts: pts };
    }
    var inc = smooth('income'), exp = smooth('expense');
    var base = h - padB;
    var areaInc = inc.d + ' L' + inc.pts[inc.pts.length - 1][0] + ' ' + base + ' L' + inc.pts[0][0] + ' ' + base + ' Z';
    var areaExp = exp.d + ' L' + exp.pts[exp.pts.length - 1][0] + ' ' + base + ' L' + exp.pts[0][0] + ' ' + base + ' Z';
    var labels = trend.map(function (t, i) {
      return '<text x="' + x(i) + '" y="' + (h - 10) + '" text-anchor="middle" class="pl-chart-label">' + esc(monthLabel(t.month)) + '</text>';
    }).join('');
    var dots = inc.pts.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.5" class="pl-dot-income"/>'; }).join('') +
      exp.pts.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.5" class="pl-dot-expense"/>'; }).join('');
    return '<svg class="pl-area" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="روند درآمد و هزینه">' +
      '<line x1="' + padR + '" x2="' + (w - padL) + '" y1="' + base + '" y2="' + base + '" class="pl-chart-axis"/>' +
      '<path d="' + areaInc + '" class="pl-area-income"/><path d="' + areaExp + '" class="pl-area-expense"/>' +
      '<path d="' + inc.d + '" class="pl-line-income"/><path d="' + exp.d + '" class="pl-line-expense"/>' +
      dots + labels + '</svg>';
  }

  function donut(items, centerTop, centerBottom, emptyText) {
    var total = items.reduce(function (a, b) { return a + Math.max(0, b.value); }, 0);
    var r = 54, c = 2 * Math.PI * r;
    var svg = '<svg class="pl-donut" viewBox="0 0 140 140" role="img" aria-label="' + esc(centerBottom) + '">';
    svg += '<circle cx="70" cy="70" r="' + r + '" class="pl-donut-track"/>';
    if (total > 0) {
      var off = 0;
      items.forEach(function (it, i) {
        var v = Math.max(0, it.value);
        if (!v) return;
        var len = c * v / total;
        svg += '<circle cx="70" cy="70" r="' + r + '" class="pl-donut-seg" style="stroke:' + (it.color || CHART_COLORS[i % CHART_COLORS.length]) + '" stroke-dasharray="' + len + ' ' + (c - len) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 70 70)"/>';
        off += len;
      });
    }
    svg += '</svg>';
    var legend = total > 0
      ? '<ul class="pl-legend">' + items.filter(function (it) { return it.value > 0; }).map(function (it, i) {
          var pct = Math.round(it.value * 1000 / total) / 10;
          return '<li><span class="pl-legend-dot" style="background:' + (it.color || CHART_COLORS[i % CHART_COLORS.length]) + '"></span><span class="pl-legend-name">' + esc(it.name) + '</span><span class="pl-legend-val">' + esc(toFa(pct)) + '٪ • ' + money(it.value) + '</span></li>';
        }).join('') + '</ul>'
      : '<p class="pl-entry-sub pl-donut-empty">' + esc(emptyText) + '</p>';
    return '<div class="pl-donut-wrap"><div class="pl-donut-box">' + svg +
      '<div class="pl-donut-center"><b>' + esc(maskVal(fmtInt(centerTop))) + '</b><span>' + esc(centerBottom) + '</span></div></div>' + legend + '</div>';
  }

  function txRow(t) {
    var k = FIN_KIND[t.kind] || { label: t.kind, cls: 'is-transfer', arrow: 'swap' };
    var title = t.note || (t.person_name ? k.label + ' • ' + t.person_name : (t.kind === 'transfer' ? (t.account_name || '') + ' ← ' + (t.to_account_name || '') : k.label));
    var pill = t.category_name || (t.person_name ? t.person_name : (t.kind === 'transfer' ? 'انتقال' : (t.account_name || k.label)));
    var sign = (t.kind === 'income' || t.kind === 'received') ? '+' : ((t.kind === 'expense' || t.kind === 'paid') ? '−' : '');
    if (t.account_id && t.kind === 'receivable') sign = '−';
    if (t.account_id && t.kind === 'debt') sign = '+';
    var signWord = sign === '+' ? 'واریز' : (sign === '−' ? 'برداشت' : 'جابه‌جایی');
    var editable = !t.personal_entry_id && t.kind !== 'opening';
    return '<div class="pl-tx-row">' +
      '<span class="pl-tx-ic ' + k.cls + '">' + arrowIcon(k.arrow) + '</span>' +
      '<div class="pl-tx-main"><b>' + esc(title) + '</b><span>' + esc(fmtDate(t.tx_date)) + (t.account_name && t.kind !== 'transfer' ? ' • ' + esc(t.account_name) : '') + '</span></div>' +
      '<span class="pl-tx-pill">' + esc(pill) + '</span>' +
      '<span class="pl-tx-amt ' + k.cls + '"><span class="pl-sr">' + signWord + ' </span><bdi dir="ltr" class="pl-signed">' + sign + '</bdi>' + money(t.amount) + '</span>' +
      (editable ? '<button type="button" class="pl-btn pl-btn-sm" data-pl-edit-fin="' + esc(t.id) + '" aria-label="ویرایش">' + ic('edit') + '</button>' : '') +
    '</div>';
  }

  function progressRow(name, sub, pct, valueHtml, cls) {
    var p = Math.max(0, Math.min(100, Number(pct) || 0));
    return '<div class="pl-prog">' +
      '<div class="pl-prog-top"><b>' + esc(name) + '</b><span>' + valueHtml + '</span></div>' +
      '<div class="pl-prog-bar" role="progressbar" aria-valuenow="' + p + '" aria-valuemin="0" aria-valuemax="100"><span class="' + (cls || '') + '" style="width:' + p + '%"></span></div>' +
      '<div class="pl-prog-sub">' + esc(sub) + '</div>' +
    '</div>';
  }

  function svgBuildingCrane() {
    return '<svg viewBox="0 0 150 92" fill="none" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="plBldGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fcd34d"/><stop offset="100%" stop-color="#d97706"/></linearGradient>' +
        '<linearGradient id="plBldFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1e3a5f" stop-opacity="0.88"/><stop offset="100%" stop-color="#0b1628" stop-opacity="0.95"/></linearGradient>' +
      '</defs>' +
      '<path d="M52 10h68M78 10v72M78 10L56 26M78 18l32-8M112 10v24" stroke="url(#plBldGold)" stroke-width="2" stroke-linecap="round"/>' +
      '<rect x="14" y="42" width="26" height="40" rx="2" fill="url(#plBldFill)" stroke="url(#plBldGold)" stroke-opacity="0.65"/>' +
      '<rect x="44" y="28" width="32" height="54" rx="2" fill="url(#plBldFill)" stroke="url(#plBldGold)" stroke-opacity="0.8"/>' +
      '<rect x="82" y="38" width="30" height="44" rx="2" fill="url(#plBldFill)" stroke="#2dd4bf" stroke-opacity="0.6"/>' +
      '<path d="M20 50h14M20 58h14M20 66h14M50 36h20M50 44h20M50 52h20M50 60h20M88 46h18M88 54h18M88 62h18" stroke="#f6c453" stroke-opacity="0.45" stroke-width="1.6"/>' +
      '<ellipse cx="64" cy="84" rx="58" ry="5" fill="#f6c453" opacity="0.24"/>' +
    '</svg>';
  }

  function renderDashboard() {
    var d = st.dashboard;
    if (!d) return '<div class="pl-empty"><p>در حال بارگذاری داشبورد...</p></div>';
    var k = d.kpi || {};
    var periodPills =
      '<div class="pl-period pl-v83-periods" role="group" aria-label="بازه نمودار">' +
        [3, 6, 12].map(function (m) {
          return '<button type="button" class="pl-period-btn' + (Number(d.months) === m ? ' is-active' : '') + '" data-pl-months="' + m + '">' + toFa(m) + ' ماه</button>';
        }).join('') +
      '</div>';

    var periodHtml = '';

    var heroMobile =
      '<section class="pl-hero pl-v83-hero" aria-label="ارزش خالص">' +
        '<div class="pl-v83-hero-row">' +
          '<div class="pl-v83-hero-txt">' +
            '<span class="pl-hero-label">ارزش خالص</span>' +
            '<div class="pl-hero-val">' + money(k.net_worth || 0) + '</div>' +
            periodPills +
          '</div>' +
          '<div class="pl-v83-hero-art">' + svgBuildingCrane() + '</div>' +
        '</div>' +
      '</section>';
    var quickLater =
      '<div class="pl-quick pl-quick-compact">' +
        '<button type="button" data-pl-fin="income"><span class="pl-quick-ic is-income">' + arrowIcon('down') + '</span>درآمد</button>' +
        '<button type="button" data-pl-fin="expense"><span class="pl-quick-ic is-expense">' + arrowIcon('up') + '</span>هزینه</button>' +
        '<button type="button" data-pl-fin="transfer"><span class="pl-quick-ic is-transfer">' + arrowIcon('swap') + '</span>انتقال</button>' +
        '<button type="button" data-pl-action="open-new-entry"><span class="pl-quick-ic is-person">' + ic('plus') + '</span>طلب/بدهی</button>' +
      '</div>';

    function delta(cur, prev) {
      if (!prev) return cur ? 'اولین ثبت این ماه' : 'بدون تغییر';
      var pct = Math.round(((cur - prev) / prev) * 1000) / 10;
      return (pct > 0 ? '+' : (pct < 0 ? '−' : '')) + toFa(Math.abs(pct)) + '٪ نسبت به ماه قبل';
    }
    var rate = k.savings_rate == null ? '—' : toFa(k.savings_rate) + '٪';
    var kpis =
      '<div class="pl-kpis">' +
        '<article class="pl-kpi is-filled"><span>ارزش خالص</span><b>' + money(k.net_worth || 0) + '</b><small>حساب‌ها ' + esc(maskVal(fmtInt(k.accounts_total || 0))) + ' + طلب − بدهی</small>' +
          (k.overdue_count ? '<em class="pl-kpi-badge">' + toFa(k.overdue_count) + ' سررسید گذشته</em>' : '') + '</article>' +
        '<article class="pl-kpi is-income"><span>درآمد این ماه</span><b>' + money(k.month_income || 0) + '</b><small>' + esc(delta(k.month_income || 0, k.prev_month_income || 0)) + '</small></article>' +
        '<article class="pl-kpi is-expense"><span>هزینه این ماه</span><b>' + money(k.month_expense || 0) + '</b><small>' + esc(delta(k.month_expense || 0, k.prev_month_expense || 0)) + '</small></article>' +
        '<article class="pl-kpi is-savings"><span>پس‌انداز این ماه</span><b>' + money(k.savings || 0) + '</b><small>نرخ پس‌انداز: ' + esc(rate) + '</small></article>' +
      '</div>';

    var stats2 =
      '<div class="pl-stat2">' +
        '<div class="pl-stat-card is-income"><span>درآمد این ماه</span><b>' + money(k.month_income || 0) + '</b><small>' + esc(delta(k.month_income || 0, k.prev_month_income || 0)) + '</small></div>' +
        '<div class="pl-stat-card is-expense"><span>هزینه این ماه</span><b>' + money(k.month_expense || 0) + '</b><small>' + esc(delta(k.month_expense || 0, k.prev_month_expense || 0)) + '</small></div>' +
        '<div class="pl-stat-card is-savings"><span>پس‌انداز این ماه</span><b>' + money(k.savings || 0) + '</b><small>نرخ پس‌انداز: ' + esc(rate) + '</small></div>' +
        '<div class="pl-stat-card is-balance"><span>موجودی حساب‌ها</span><b>' + money(k.accounts_total || 0) + '</b><small>طلب ' + esc(maskVal(fmtInt(k.receivables || 0))) + ' • بدهی ' + esc(maskVal(fmtInt(k.debts || 0))) + '</small></div>' +
      '</div>';

    var charts =
      '<div class="pl-charts">' +
        '<section class="pl-card pl-chart-card"><div class="pl-card-head"><h2>درآمد و هزینه (' + toFa(d.months) + ' ماه)</h2>' +
          '<div class="pl-legend-inline"><span><i class="is-income"></i>درآمد</span><span><i class="is-expense"></i>هزینه</span></div></div>' +
          areaChart(d.trend || []) + '</section>' +
        '<section class="pl-card pl-donut-card"><div class="pl-card-head"><h2>هزینه بر اساس دسته (این ماه)</h2></div>' +
          donut((d.expense_by_category || []).map(function (c) { return { name: c.name, value: c.amount }; }), d.expense_total || 0, 'تومان هزینه', 'این ماه هزینه‌ای ثبت نشده است.') + '</section>' +
      '</div>';

    var dist =
      '<section class="pl-card"><div class="pl-card-head"><h2>توزیع موجودی حساب‌ها</h2><button type="button" class="pl-btn pl-btn-sm" data-pl-tab="accounts">مدیریت حساب‌ها</button></div>' +
        donut((d.account_distribution || []).map(function (a) { return { name: a.name, value: a.balance }; }), k.accounts_total || 0, 'تومان', 'هنوز حسابی ثبت نشده است. از تب «حساب‌ها» بانک، صندوق یا کیف پول اضافه کنید.') +
      '</section>';

    var recent = d.recent || [];
    var recentHtml =
      '<section class="pl-card pl-recent"><div class="pl-card-head"><h2>تراکنش‌های اخیر</h2><button type="button" class="pl-btn pl-btn-sm" data-pl-tab="stream">گردش اشخاص</button></div>' +
        (recent.length ? '<div class="pl-tx-list">' + recent.map(txRow).join('') + '</div>' : '<div class="pl-chart-empty"><p>هنوز تراکنشی ثبت نشده است.</p><span>درآمد، هزینه، انتقال یا طلب و بدهی را ثبت کنید.</span></div>') +
      '</section>';

    var accItems = d.account_distribution || [];
    var people = d.people_progress || [];
    var side =
      '<section class="pl-card pl-side-panel"><div class="pl-card-head"><h2>حساب‌ها و اشخاص</h2></div>' +
        '<h3 class="pl-side-h">سهم هر حساب</h3>' +
        (accItems.length ? accItems.map(function (a) { return progressRow(a.name, toFa(a.pct) + '٪ از موجودی مثبت', a.pct, money(a.balance), 'is-balance'); }).join('') : '<p class="pl-entry-sub">حسابی ثبت نشده است.</p>') +
        '<h3 class="pl-side-h">پیشرفت تسویه اشخاص</h3>' +
        (people.length ? people.slice(0, 6).map(function (p) {
          return '<button type="button" class="pl-prog-btn" data-pl-open-person="' + esc(p.id) + '">' + progressRow(p.name, p.status_text + (p.is_overdue ? ' • سررسید گذشته' : ''), p.progress_pct, toFa(p.progress_pct) + '٪', p.balance > 0 ? 'is-income' : 'is-expense') + '</button>';
        }).join('') : '<p class="pl-entry-sub">حساب باز با اشخاص ندارید.</p>') +
      '</section>';

    var deskActions =
      '<div class="pl-action-bar pl-desk-actions">' +
        '<button type="button" class="pl-btn pl-btn-primary" data-pl-action="open-new-entry">' + ic('plus') + ' ثبت جدید</button>' +
        '<button type="button" class="pl-btn" data-pl-fin="income">درآمد</button>' +
        '<button type="button" class="pl-btn" data-pl-fin="expense">هزینه</button>' +
        '<button type="button" class="pl-btn" data-pl-fin="transfer">انتقال</button>' +
        '<button type="button" class="pl-btn" data-pl-action="open-add-person">افزودن شخص</button>' +
      '</div>';

    var accKindBuckets = [
      { kind: 'bank', label: 'بانک', ic: '🏦' },
      { kind: 'cash', label: 'صندوق', ic: '🗃️' },
      { kind: 'wallet', label: 'کیف پول', ic: '👛' }
    ];
    var allAccs = d.accounts || [];
    var accCardsHtml =
      '<section class="pl-card pl-v83-acc-sec"><div class="pl-card-head"><h2>حساب‌های من</h2><button type="button" class="pl-btn pl-btn-sm" data-pl-tab="accounts">مدیریت حساب‌ها</button></div>' +
      '<div class="pl-v83-acc-grid">' +
      accKindBuckets.map(function (bk) {
        var sum = allAccs.filter(function (a) { return a.kind === bk.kind; }).reduce(function (s, a) { return s + (Number(a.balance) || 0); }, 0);
        return '<button type="button" class="pl-v83-acc-tile" data-pl-tab="accounts">' +
          '<span class="pl-v83-acc-ic">' + bk.ic + '</span>' +
          '<span class="pl-v83-acc-info"><b>' + bk.label + '</b><span>' + money(sum) + '</span></span>' +
        '</button>';
      }).join('') +
      '</div></section>';

    var settleRowsHtml =
      '<section class="pl-card pl-v83-settle"><div class="pl-card-head"><h2>تسویه حساب افراد</h2><button type="button" class="pl-btn pl-btn-sm" data-pl-tab="people">اشخاص</button></div>' +
      (people.length ? people.slice(0, 4).map(function (p) {
        var isRec = p.balance >= 0;
        var pillLbl = isRec ? 'پول گرفتم' : 'پول دادم';
        var pillCls = isRec ? 'is-teal' : 'is-gold';
        var pct = Math.max(8, Math.min(100, Number(p.progress_pct) || 50));
        var due = p.next_due_date ? '<span class="pl-v83-due' + (p.is_overdue ? ' is-overdue' : '') + '">تا ' + esc(fmtDate(p.next_due_date)) + '</span>' : '<span class="pl-v83-settle-name">' + esc(p.name) + '</span>';
        return '<button type="button" class="pl-v83-settle-row" data-pl-open-person="' + esc(p.id) + '" title="' + esc(p.name) + '">' +
          '<span class="pl-v83-pill ' + pillCls + '">' + pillLbl + '</span>' +
          due +
          '<span class="pl-v83-bar"><i class="' + pillCls + '" style="width:' + pct + '%"></i></span>' +
          '<b class="pl-v83-settle-amt">' + money(Math.abs(p.balance || 0)) + '</b>' +
          '<span class="pl-v83-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" width="14" height="14"><path d="m15 6-6 6 6 6"/></svg></span>' +
        '</button>';
      }).join('') : '<p class="pl-entry-sub">حساب باز با اشخاص ندارید.</p>') +
      '</section>';

    var pf = d.portfolio || { total_value: 0, total_profit: 0, growth_pct: 0, mix: [] };
    var pfMix = (pf.mix || []).map(function (m) { return { name: m.label, value: m.value }; });
    var pfCardHtml =
      '<section class="or-inv-link-card" data-pl-open-portfolio="1" role="button" tabindex="0">' +
        '<div class="pl-card-head" style="margin-bottom:8px"><h2 style="margin:0;font-size:15px">سرمایه‌گذاری شخصی من</h2><span class="or-lock-badge">فقط مالک</span></div>' +
        '<div style="font-size:12px;color:var(--or-muted,var(--muted));margin:-2px 0 10px">خرید طلا، دلار و صندوق — فقط داخل حساب شخصی شما</div>' +
        '<div class="pl-v83-pf-grid">' +
          '<div>' +
            '<div style="font-size:12px;color:var(--or-muted,var(--muted))">سود من</div>' +
            '<div style="font-size:24px;font-weight:900;color:var(--or-teal,var(--ok-text))">' + money(pf.total_profit || 0) + '</div>' +
            '<div style="font-size:12px;color:var(--or-text-2,var(--text-2));margin-top:4px">ارزش پرتفوی: <b>' + money(pf.total_value || 0) + '</b></div>' +
          '</div>' +
          '<div>' + donut(pfMix, pf.total_value || 0, 'پرتفوی', 'برای ثبت طلا، دلار یا صندوق کلیک کنید') + '</div>' +
        '</div>' +
      '</section>';

    var incomeChart =
      '<section class="pl-card pl-chart-card"><div class="pl-card-head"><h2>درآمد و هزینه (' + toFa(d.months) + ' ماه)</h2>' +
        '<div class="pl-legend-inline"><span><i class="is-income"></i>درآمد</span><span><i class="is-expense"></i>هزینه</span></div></div>' +
        areaChart(d.trend || []) + '</section>';
    var catDonut =
      '<section class="pl-card pl-donut-card"><div class="pl-card-head"><h2>هزینه بر اساس دسته (این ماه)</h2></div>' +
        donut((d.expense_by_category || []).map(function (c) { return { name: c.name, value: c.amount }; }), d.expense_total || 0, 'تومان هزینه', 'این ماه هزینه‌ای ثبت نشده است.') + '</section>';

    return '<div class="pl-dash">' + periodHtml + heroMobile + incomeChart + settleRowsHtml + accCardsHtml + pfCardHtml + quickLater + catDonut + kpis + deskActions + stats2 +
      '<div class="pl-bottom-grid">' + recentHtml + '<div class="pl-side-stack">' + dist + side + '</div></div></div>';
  }

  function renderAccountsTab() {
    var d = st.dashboard || { accounts: [], categories: [] };
    var accs = d.accounts || [];
    var kindName = { bank: 'بانک', cash: 'صندوق', wallet: 'کیف پول' };
    var html = '<div class="pl-card"><div class="pl-card-head"><h2>حساب‌های من</h2><button type="button" class="pl-btn pl-btn-primary pl-btn-sm" data-pl-action="open-account">' + ic('plus') + ' حساب جدید</button></div>';
    html += accs.length ? '<div class="pl-table-wrap"><table class="pl-table"><thead><tr><th>حساب</th><th>نوع</th><th>مانده اولیه</th><th>مانده فعلی</th><th></th></tr></thead><tbody>' +
      accs.map(function (a) {
        return '<tr><td><b>' + esc(a.name) + '</b></td><td>' + esc(kindName[a.kind] || a.kind) + '</td><td>' + money(a.opening_balance) + '</td><td>' + money(a.balance) + '</td>' +
          '<td><button type="button" class="pl-btn pl-btn-sm" data-pl-edit-account="' + esc(a.id) + '">ویرایش</button></td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="pl-chart-empty"><p>هنوز حسابی ندارید.</p><span>بانک، صندوق یا کیف پول را با مانده اولیه اضافه کنید.</span></div>';
    html += '</div>';
    var cats = d.categories || [];
    html += '<div class="pl-card"><div class="pl-card-head"><h2>دسته‌بندی‌ها</h2><button type="button" class="pl-btn pl-btn-sm" data-pl-action="open-category">' + ic('plus') + ' دسته جدید</button></div>' +
      '<div class="pl-cat-cols"><div><h3 class="pl-side-h">درآمد</h3><div class="pl-suggest-row">' + cats.filter(function (c) { return c.kind === 'income'; }).map(function (c) { return '<button type="button" class="pl-suggest-chip" data-pl-edit-cat="' + esc(c.id) + '">' + esc(c.name) + '</button>'; }).join('') + '</div></div>' +
      '<div><h3 class="pl-side-h">هزینه</h3><div class="pl-suggest-row">' + cats.filter(function (c) { return c.kind === 'expense'; }).map(function (c) { return '<button type="button" class="pl-suggest-chip" data-pl-edit-cat="' + esc(c.id) + '">' + esc(c.name) + '</button>'; }).join('') + '</div></div></div></div>';
    return html;
  }

  function renderPeopleTab(people) {
    var q = normName(st.search);
    var filtered = people.filter(function (p) {
      if (q && normName(p.name).indexOf(q) < 0) return false;
      if (st.filter === 'receivable') return p.balance > 0;
      if (st.filter === 'debt') return p.balance < 0;
      if (st.filter === 'overdue') return !!p.is_overdue;
      if (st.filter === 'settled') return p.balance === 0;
      return true;
    });

    var filters = [
      ['all', 'همه'],
      ['receivable', 'طلب دارم'],
      ['debt', 'بدهکارم'],
      ['overdue', 'سررسید گذشته'],
      ['settled', 'تسویه']
    ];
    var toolbar =
      '<div class="pl-toolbar">' +
        '<input type="search" class="pl-input" id="plSearchInput" value="' + esc(st.search) + '" placeholder="جستجوی نام طرف حساب...">' +
        '<div class="pl-pills">' +
          filters.map(function (f) {
            return '<button type="button" class="pl-pill' + (st.filter === f[0] ? ' is-active' : '') + '" data-pl-filter="' + f[0] + '">' + f[1] + '</button>';
          }).join('') +
        '</div>' +
      '</div>';

    if (!filtered.length) {
      return toolbar +
        '<div class="pl-empty"><p style="margin:0 0 12px;font-weight:700">' + (people.length ? 'موردی با این فیلتر پیدا نشد.' : 'هنوز حساب شخصی ثبت نکرده‌اید.') + '</p>' +
        '<button type="button" class="pl-btn pl-btn-primary" data-pl-action="open-new-entry">' + ic('plus') + ' ثبت اولین مورد</button></div>';
    }

    var cards = filtered.map(function (p) {
      var stCls = p.balance > 0 ? 'is-pos' : (p.balance < 0 ? 'is-neg' : 'is-zero');
      return '<article class="pl-person-card' + (p.is_overdue ? ' is-overdue' : '') + '">' +
        '<div class="pl-person-top" data-pl-open-person="' + esc(p.id) + '">' +
          '<div>' +
            '<h3 class="pl-person-name">' + esc(p.name) + '</h3>' +
            '<div class="pl-person-status ' + stCls + '">' + esc(statusSentence(p.name, p.balance)) + '</div>' +
          '</div>' +
          '<div class="pl-person-meta">' +
            (p.is_overdue ? '<span class="pl-badge pl-badge-danger">سررسید گذشته: ' + esc(fmtDate(p.next_due_date)) + '</span>' : (p.next_due_date ? '<span class="pl-badge pl-badge-info">سررسید: ' + esc(fmtDate(p.next_due_date)) + '</span>' : '')) +
          '</div>' +
        '</div>' +
        '<div class="pl-person-foot">' +
          '<span class="pl-entry-sub">' + esc(toFa(p.entry_count || 0)) + ' ثبت' + (p.last_entry_date ? ' • آخرین: ' + esc(fmtDate(p.last_entry_date)) : '') + '</span>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
            '<button type="button" class="pl-btn pl-btn-ok pl-btn-sm" data-pl-quick="received" data-person-id="' + esc(p.id) + '">پول گرفتم</button>' +
            '<button type="button" class="pl-btn pl-btn-sm" data-pl-quick="paid" data-person-id="' + esc(p.id) + '">پول دادم</button>' +
            '<button type="button" class="pl-btn pl-btn-sm" data-pl-open-person="' + esc(p.id) + '">جزئیات</button>' +
            '<button type="button" class="pl-btn pl-btn-danger pl-btn-sm" data-pl-del-person="' + esc(p.id) + '" aria-label="حذف شخص">' + ic('trash') + '</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    return toolbar + '<div class="pl-list">' + cards + '</div>';
  }

  function renderEntryRow(e, showRunning) {
    var km = KIND_META[e.kind] || { label: e.kind, badge: 'pl-badge-info' };
    return '<div class="pl-entry-row">' +
      '<div class="pl-entry-main">' +
        '<div class="pl-entry-top">' +
          '<span class="pl-badge ' + km.badge + '">' + esc(km.label) + '</span>' +
          (e.person_name ? '<span>' + esc(e.person_name) + '</span>' : '') +
        '</div>' +
        '<div class="pl-entry-sub">' + esc(fmtDate(e.entry_date)) +
          (e.due_date ? ' • سررسید: ' + esc(fmtDate(e.due_date)) : '') +
          (e.note ? ' — ' + esc(e.note) : '') +
        '</div>' +
        (showRunning && e.running_balance != null ? '<div class="pl-entry-sub">مانده پس از این ثبت: <b>' + esc(statusSentence(e.person_name || (st.personDetail && st.personDetail.person && st.personDetail.person.name) || '', e.running_balance)) + '</b></div>' : '') +
      '</div>' +
      '<div class="pl-entry-right">' +
        '<span class="pl-entry-amt">' + esc(maskVal(fmtInt(e.amount) + ' تومان')) + '</span>' +
        '<button type="button" class="pl-btn pl-btn-sm" data-pl-edit-entry="' + esc(e.id) + '" aria-label="ویرایش">' + ic('edit') + '</button>' +
        '<button type="button" class="pl-btn pl-btn-danger pl-btn-sm" data-pl-del-entry="' + esc(e.id) + '" aria-label="حذف">' + ic('trash') + '</button>' +
      '</div>' +
    '</div>';
  }

  function renderStreamTab(entries) {
    if (!entries.length) {
      return '<div class="pl-empty"><p style="margin:0">هنوز گردشی ثبت نشده است.</p></div>';
    }
    return '<div class="pl-list">' + entries.map(function (e) { return renderEntryRow(e, false); }).join('') + '</div>';
  }

  function renderReportTab() {
    var r = st.report;
    var peopleList = (st.summary && st.summary.people) || [];
    var filterCard =
      '<div class="pl-card">' +
        '<h2>فیلتر گزارش</h2>' +
        '<div class="pl-form-row2" style="margin-bottom:10px">' +
          '<div class="pl-field"><label class="pl-label" for="plRepFrom">از تاریخ (شمسی)</label><input type="text" dir="ltr" class="pl-input" id="plRepFrom" value="' + esc(st.reportFilters.from) + '" placeholder="مثلاً ۱۴۰۵/۱۰/۰۱"></div>' +
          '<div class="pl-field"><label class="pl-label" for="plRepTo">تا تاریخ (شمسی)</label><input type="text" dir="ltr" class="pl-input" id="plRepTo" value="' + esc(st.reportFilters.to) + '" placeholder="مثلاً ۱۴۰۵/۱۰/۳۰"></div>' +
        '</div>' +
        '<div class="pl-field" style="margin-bottom:10px"><label class="pl-label" for="plRepPerson">شخص</label>' +
          '<select class="pl-select" id="plRepPerson"><option value="">همه اشخاص</option>' +
            peopleList.map(function (p) { return '<option value="' + esc(p.id) + '"' + (st.reportFilters.person_id === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') +
          '</select></div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="pl-btn pl-btn-primary pl-btn-sm" data-pl-action="apply-report">اعمال گزارش</button>' +
          '<button type="button" class="pl-btn pl-btn-sm" data-pl-action="report-this-month">این ماه</button>' +
          '<button type="button" class="pl-btn pl-btn-sm" data-pl-action="export-csv">' + ic('download') + ' خروجی CSV</button>' +
          '<button type="button" class="pl-btn pl-btn-sm" data-pl-action="copy-report">' + ic('copy') + ' کپی متن صورت‌حساب</button>' +
        '</div>' +
      '</div>';

    var body = '';
    if (r) {
      var per = r.period || {};
      var over = r.overdue || [];
      body +=
        '<div class="pl-card">' +
          '<h2>خلاصه دریافت و پرداخت دوره</h2>' +
          '<div class="pl-kpi-grid">' +
            '<div class="pl-kpi-box"><span>جمع پول گرفته‌شده</span><b style="color:var(--ok-text)">' + esc(maskVal(fmtInt(per.received || 0) + ' تومان')) + '</b></div>' +
            '<div class="pl-kpi-box"><span>جمع پول داده‌شده</span><b style="color:var(--danger-text)">' + esc(maskVal(fmtInt(per.paid || 0) + ' تومان')) + '</b></div>' +
            '<div class="pl-kpi-box"><span>خالص جریان نقدی</span><b><bdi dir="ltr">' + esc(maskVal(fmtInt(per.net_cashflow || 0))) + '</bdi></b></div>' +
            '<div class="pl-kpi-box"><span>موارد سررسید گذشته</span><b style="color:var(--danger-text)">' + esc(toFa(over.length)) + '</b></div>' +
          '</div>' +
          '<div class="pl-table-wrap"><table class="pl-table"><thead><tr><th>طرف حساب</th><th>وضعیت حساب</th><th class="num">تعداد ثبت</th></tr></thead><tbody>' +
            (r.people || []).map(function (p) {
              return '<tr><td><b>' + esc(p.name) + '</b></td><td>' + esc(statusSentence(p.name, p.balance)) + '</td><td class="num">' + esc(toFa(p.entry_count || 0)) + '</td></tr>';
            }).join('') +
          '</tbody></table></div>' +
        '</div>';
    }

    var backupCard =
      '<div class="pl-card">' +
        '<h2>پشتیبان و بازیابی خصوصی (فقط مدیر اصلی)</h2>' +
        '<p class="pl-entry-sub" style="margin:0 0 10px">پشتیبان حساب شخصی کاملاً جدا از پشتیبان شرکت نگهداری می‌شود و هیچ مدیر یا کاربر دیگری به آن دسترسی ندارد.</p>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">' +
          '<button type="button" class="pl-btn pl-btn-primary pl-btn-sm" data-pl-action="download-backup">' + ic('download') + ' دانلود پشتیبان JSON</button>' +
          '<label class="pl-btn pl-btn-sm" style="cursor:pointer">بازیابی از فایل JSON<input type="file" id="plRestoreFile" accept="application/json,.json" style="display:none"></label>' +
        '</div>' +
        (st.backups.length
          ? '<div class="pl-list">' + st.backups.slice(0, 5).map(function (b) {
              return '<div class="pl-entry-row"><div class="pl-entry-main"><div class="pl-entry-top"><span>نسخه ' + (b.reason === 'manual' ? 'دستی' : (b.reason === 'pre-restore' ? 'قبل از بازیابی' : 'خودکار')) + '</span></div>' +
                '<div class="pl-entry-sub">' + esc(toFa(b.people_count)) + ' شخص • ' + esc(toFa(b.entries_count)) + ' ثبت</div></div>' +
                '<button type="button" class="pl-btn pl-btn-sm" data-pl-restore-id="' + esc(b.id) + '">بازیابی</button></div>';
            }).join('') + '</div>'
          : '<p class="pl-entry-sub" style="margin:0">با ثبت اولین مورد، پشتیبان خودکار خصوصی ذخیره می‌شود.</p>') +
      '</div>';

    var catHtml = '';
    var dd = st.dashboard;
    if (dd) {
      var catRows = function (list, cls) {
        return (list || []).length ? list.map(function (c) { return '<div class="pl-prog-top"><span>' + esc(c.name) + '</span><b class="' + cls + '">' + money(c.amount) + '</b></div>'; }).join('') : '<p class="pl-entry-sub">موردی نیست.</p>';
      };
      var incL = (dd.expense_by_category, null);
      catHtml = '<div class="pl-card"><h2>درآمد و هزینه ماه جاری بر اساس دسته (' + esc(toFa(String(dd.today || '').slice(0, 7)).replace('-', '/')) + ')</h2>' +
        '<div class="pl-cat-cols"><div><h3 class="pl-side-h">درآمد</h3>' + catRows(st.catReport && st.catReport.income, 'pl-c-income') + '</div>' +
        '<div><h3 class="pl-side-h">هزینه</h3>' + catRows((st.catReport && st.catReport.expense) || dd.expense_by_category, 'pl-c-expense') + '</div></div></div>';
    }
    return filterCard + body + catHtml + backupCard;
  }

  function renderPersonView() {
    var pd = st.personDetail;
    var p = pd && pd.person ? pd.person : null;
    if (!p) {
      return '<div class="pl-shell"><div class="pl-header"><div class="pl-header-start"><button type="button" class="pl-btn" data-pl-action="back-main">' + ic('back') + '<span>بازگشت</span></button><h1 class="pl-title">در حال بارگذاری...</h1></div></div></div>';
    }
    var stCls = p.balance > 0 ? 'is-pos' : (p.balance < 0 ? 'is-neg' : 'is-zero');
    return '<div class="pl-shell">' +
      '<div class="pl-header">' +
        '<div class="pl-header-start">' +
          '<button type="button" class="pl-btn" data-pl-action="back-main">' + ic('back') + '<span>بازگشت</span></button>' +
          '<div class="pl-title-wrap"><h1 class="pl-title">' + esc(p.name) + '</h1><span class="pl-sub">صفحه اختصاصی طرف حساب</span></div>' +
        '</div>' +
        '<div class="pl-header-actions">' +
          '<button type="button" class="pl-btn pl-btn-sm" data-pl-action="rename-person">' + ic('edit') + ' تغییر نام</button>' +
          '<button type="button" class="pl-btn pl-btn-icon" data-pl-action="toggle-mask" aria-label="پنهان کردن مبالغ">' + ic(st.hideAmounts ? 'eyeOff' : 'eye') + '</button>' +
        '</div>' +
      '</div>' +

      '<section class="pl-summary-card">' +
        '<span class="pl-net-label">وضعیت فعلی حساب</span>' +
        '<div class="pl-person-status ' + stCls + '" style="font-size:19px;margin:6px 0 10px">' + esc(statusSentence(p.name, p.balance)) + '</div>' +
        (p.is_overdue ? '<div style="margin-bottom:10px"><span class="pl-badge pl-badge-danger">سررسید گذشته: ' + esc(fmtDate(p.next_due_date)) + '</span></div>' : '') +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="pl-btn pl-btn-ok" data-pl-quick="received" data-person-id="' + esc(p.id) + '">پول گرفتم</button>' +
          '<button type="button" class="pl-btn pl-btn-primary" data-pl-quick="paid" data-person-id="' + esc(p.id) + '">پول دادم</button>' +
          '<button type="button" class="pl-btn" data-pl-quick="receivable" data-person-id="' + esc(p.id) + '">ثبت جدید</button>' +
          '<button type="button" class="pl-btn" data-pl-action="copy-person-statement">' + ic('copy') + ' کپی صورت‌حساب</button>' +
          '<button type="button" class="pl-btn pl-btn-danger" data-pl-action="delete-person">' + ic('trash') + ' حذف شخص</button>' +
        '</div>' +
      '</section>' +

      '<div class="pl-card">' +
        '<h2>تاریخچه گردش (' + esc(toFa((p.entries || []).length)) + ' ثبت)</h2>' +
        ((p.entries || []).length
          ? '<div class="pl-list">' + p.entries.map(function (e) { return renderEntryRow(Object.assign({ person_name: p.name }, e), true); }).join('') + '</div>'
          : '<p class="pl-entry-sub" style="margin:0">هنوز تراکنشی برای این شخص ثبت نشده است.</p>') +
      '</div>' +
    '</div>';
  }

  function findPersonByNameOrId(id, name) {
    var list = (st.summary && st.summary.people) || [];
    if (id) {
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    }
    var n = normName(name);
    if (!n) return null;
    for (var j = 0; j < list.length; j++) if (normName(list[j].name) === n) return list[j];
    return null;
  }

  function updateEntryPreview() {
    var box = document.getElementById('plResultPreview');
    var settleBtn = document.getElementById('plFullSettleBtn');
    var newHint = document.getElementById('plNewPersonHint');
    if (!box) return;
    var nameInp = document.getElementById('plPersonName');
    var amtInp = document.getElementById('plEntryAmt');
    var kindInp = document.getElementById('plEntryKind');
    var pName = cleanName(nameInp ? nameInp.value : '') || 'طرف حساب';
    var kind = kindInp ? kindInp.value : 'receivable';
    var amt = parseAmt(amtInp ? amtInp.value : '');
    var existing = findPersonByNameOrId(null, pName);
    var curBal = existing ? Number(existing.balance || 0) : 0;

    // If editing an existing entry, remove its prior delta first
    if (st.modal && st.modal.editEntry) {
      var oe = st.modal.editEntry;
      var oldDelta = (oe.kind === 'receivable' || oe.kind === 'paid') ? Number(oe.amount) : -Number(oe.amount);
      if (existing && existing.id === oe.person_id) curBal -= oldDelta;
    }

    if (newHint) {
      newHint.textContent = (!existing && cleanName(nameInp ? nameInp.value : ''))
        ? 'شخص جدید «' + pName + '» هنگام ذخیره به‌صورت خودکار ایجاد می‌شود.'
        : (existing ? 'مانده فعلی: ' + statusSentence(existing.name, curBal) : '');
    }

    if (settleBtn) {
      if (existing && curBal !== 0) {
        settleBtn.hidden = false;
        settleBtn.setAttribute('data-settle-amt', String(Math.abs(curBal)));
        settleBtn.setAttribute('data-settle-kind', curBal > 0 ? 'received' : 'paid');
      } else {
        settleBtn.hidden = true;
      }
    }

    var delta = Number.isFinite(amt) && amt > 0 ? ((kind === 'receivable' || kind === 'paid') ? amt : -amt) : 0;
    var nextBal = curBal + delta;
    box.textContent = 'مانده پس از ثبت: ' + statusSentence(pName, nextBal);

    // Update kind subtitles with live name
    var kOpts = document.querySelectorAll('[data-pl-pick-kind]');
    for (var i = 0; i < kOpts.length; i++) {
      var k = kOpts[i].getAttribute('data-pl-pick-kind');
      var sp = kOpts[i].querySelector('span');
      if (sp && k === 'receivable') sp.textContent = 'مثلاً قرض دادم • ' + pName + ' باید به من بدهد';
      if (sp && k === 'debt') sp.textContent = 'مثلاً قرض گرفتم • من باید به ' + pName + ' بدهم';
    }
  }

  function renderModal() {
    var old = document.getElementById('plModalHost');
    if (old) old.remove();
    if (!st.modal) return;
    var host = document.createElement('div');
    host.id = 'plModalHost';
    host.className = 'pl-backdrop';

    if (st.modal.kind === 'confirm') {
      host.innerHTML =
        '<div class="pl-sheet" role="dialog" aria-modal="true">' +
          '<div class="pl-sheet-head"><h2>' + esc(st.modal.title) + '</h2><button type="button" class="pl-btn pl-btn-icon" data-pl-action="close-modal">' + ic('close') + '</button></div>' +
          '<div class="pl-sheet-body"><p style="margin:0;line-height:1.7">' + esc(st.modal.message) + '</p></div>' +
          '<div class="pl-sheet-foot">' +
            '<button type="button" class="pl-btn" data-pl-action="close-modal">انصراف</button>' +
            '<button type="button" class="pl-btn pl-btn-danger" data-pl-action="confirm-ok">' + esc(st.modal.confirmLabel || 'تأیید') + '</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(host);
      return;
    }

    if (st.modal.kind === 'finance') {
      var fk = st.modal.finKind;
      var ft = st.modal.tx || null;
      var dsh = st.dashboard || { accounts: [], categories: [] };
      var accOpts = function (sel) {
        return (dsh.accounts || []).map(function (a) { return '<option value="' + esc(a.id) + '"' + (sel === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('');
      };
      var titleMap = { income: 'ثبت درآمد', expense: 'ثبت هزینه', transfer: 'انتقال بین حساب‌ها' };
      var catSel = fk === 'transfer' ? '' :
        '<div class="pl-field"><label class="pl-label" for="plFinCat">دسته‌بندی *</label><select class="pl-select" id="plFinCat" name="category_id" required><option value="">انتخاب کنید...</option>' +
        (dsh.categories || []).filter(function (c) { return c.kind === fk; }).map(function (c) { return '<option value="' + esc(c.id) + '"' + (ft && ft.category_id === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') +
        '</select></div>';
      var toSel = fk !== 'transfer' ? '' :
        '<div class="pl-field"><label class="pl-label" for="plFinTo">حساب مقصد *</label><select class="pl-select" id="plFinTo" name="to_account_id" required><option value="">انتخاب کنید...</option>' + accOpts(ft ? ft.to_account_id : '') + '</select></div>';
      host.innerHTML =
        '<form class="pl-sheet" data-pl-form="finance" role="dialog" aria-modal="true">' +
          '<div class="pl-sheet-head"><h2>' + (ft ? 'ویرایش ' : '') + titleMap[fk] + '</h2><button type="button" class="pl-btn pl-btn-icon" data-pl-action="close-modal">' + ic('close') + '</button></div>' +
          '<div class="pl-sheet-body">' +
            (!(dsh.accounts || []).length ? '<p class="pl-warn-box">ابتدا از تب «حساب‌ها» یک حساب (بانک، صندوق یا کیف پول) بسازید.</p>' : '') +
            '<div class="pl-field"><label class="pl-label" for="plFinAcc">' + (fk === 'transfer' ? 'حساب مبدأ *' : 'حساب *') + '</label><select class="pl-select" id="plFinAcc" name="account_id" required><option value="">انتخاب کنید...</option>' + accOpts(ft ? ft.account_id : '') + '</select></div>' +
            toSel + catSel +
            '<div class="pl-field"><label class="pl-label" for="plFinAmt">مبلغ (تومان) *</label><input type="text" inputmode="numeric" class="pl-input" id="plFinAmt" name="amount" required value="' + esc(ft ? ft.amount : '') + '" placeholder="مثلاً ۲٬۵۰۰٬۰۰۰"></div>' +
            '<div class="pl-field"><label class="pl-label" for="plFinDate">تاریخ (شمسی) *</label><input type="text" class="pl-input" id="plFinDate" name="tx_date" required value="' + esc(ft ? ft.tx_date : todayJalali()) + '"></div>' +
            '<div class="pl-field"><label class="pl-label" for="plFinNote">توضیحات (اختیاری)</label><input type="text" class="pl-input" id="plFinNote" name="note" value="' + esc(ft ? (ft.note || '') : '') + '"></div>' +
          '</div>' +
          '<div class="pl-sheet-foot">' +
            (ft ? '<button type="button" class="pl-btn pl-btn-danger" data-pl-del-fin="' + esc(ft.id) + '">حذف</button>' : '') +
            '<button type="button" class="pl-btn" data-pl-action="close-modal">انصراف</button>' +
            '<button type="submit" class="pl-btn pl-btn-primary">ذخیره</button>' +
          '</div>' +
        '</form>';
      document.body.appendChild(host);
      return;
    }

    if (st.modal.kind === 'account') {
      var ea = st.modal.account || null;
      host.innerHTML =
        '<form class="pl-sheet" data-pl-form="account" role="dialog" aria-modal="true">' +
          '<div class="pl-sheet-head"><h2>' + (ea ? 'ویرایش حساب' : 'حساب جدید') + '</h2><button type="button" class="pl-btn pl-btn-icon" data-pl-action="close-modal">' + ic('close') + '</button></div>' +
          '<div class="pl-sheet-body">' +
            '<div class="pl-field"><label class="pl-label" for="plAccName">نام حساب *</label><input type="text" class="pl-input" id="plAccName" name="name" required value="' + esc(ea ? ea.name : '') + '" placeholder="مثلاً بانک ملت، صندوق خانه"></div>' +
            '<div class="pl-field"><label class="pl-label" for="plAccKind">نوع</label><select class="pl-select" id="plAccKind" name="kind">' +
              [['bank', 'بانک'], ['cash', 'صندوق'], ['wallet', 'کیف پول']].map(function (o) { return '<option value="' + o[0] + '"' + (ea && ea.kind === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
            '</select></div>' +
            '<div class="pl-field"><label class="pl-label" for="plAccOpen">مانده اولیه (تومان)</label><input type="text" inputmode="numeric" class="pl-input" id="plAccOpen" name="opening_balance" value="' + esc(ea ? ea.opening_balance : '') + '" placeholder="۰"></div>' +
          '</div>' +
          '<div class="pl-sheet-foot">' +
            (ea ? '<button type="button" class="pl-btn pl-btn-danger" data-pl-del-account="' + esc(ea.id) + '">حذف حساب</button>' : '') +
            '<button type="button" class="pl-btn" data-pl-action="close-modal">انصراف</button><button type="submit" class="pl-btn pl-btn-primary">ذخیره</button></div>' +
        '</form>';
      document.body.appendChild(host);
      return;
    }

    if (st.modal.kind === 'category') {
      var ec = st.modal.category || null;
      host.innerHTML =
        '<form class="pl-sheet" data-pl-form="category" role="dialog" aria-modal="true">' +
          '<div class="pl-sheet-head"><h2>' + (ec ? 'ویرایش دسته‌بندی' : 'دسته‌بندی جدید') + '</h2><button type="button" class="pl-btn pl-btn-icon" data-pl-action="close-modal">' + ic('close') + '</button></div>' +
          '<div class="pl-sheet-body">' +
            '<div class="pl-field"><label class="pl-label" for="plCatName">نام دسته *</label><input type="text" class="pl-input" id="plCatName" name="name" required value="' + esc(ec ? ec.name : '') + '"></div>' +
            (ec ? '' : '<div class="pl-field"><label class="pl-label" for="plCatKind">نوع</label><select class="pl-select" id="plCatKind" name="kind"><option value="expense">هزینه</option><option value="income">درآمد</option></select></div>') +
          '</div>' +
          '<div class="pl-sheet-foot">' +
            (ec ? '<button type="button" class="pl-btn pl-btn-danger" data-pl-del-cat="' + esc(ec.id) + '">حذف دسته</button>' : '') +
            '<button type="button" class="pl-btn" data-pl-action="close-modal">انصراف</button><button type="submit" class="pl-btn pl-btn-primary">ذخیره</button></div>' +
        '</form>';
      document.body.appendChild(host);
      return;
    }

    if (st.modal.kind === 'person') {
      var editP = st.modal.person || null;
      host.innerHTML =
        '<form class="pl-sheet" data-pl-form="person" role="dialog" aria-modal="true">' +
          '<div class="pl-sheet-head"><h2>' + (editP ? 'تغییر نام طرف حساب' : 'افزودن شخص جدید') + '</h2><button type="button" class="pl-btn pl-btn-icon" data-pl-action="close-modal">' + ic('close') + '</button></div>' +
          '<div class="pl-sheet-body">' +
            '<div class="pl-field"><label class="pl-label" for="plNewPersonName">نام طرف حساب *</label><input type="text" class="pl-input" id="plNewPersonName" name="name" required value="' + esc(editP ? editP.name : '') + '" placeholder="هر نامی (مستقل از کاربران اپ)"></div>' +
            '<div class="pl-field"><label class="pl-label" for="plNewPersonNote">یادداشت (اختیاری)</label><input type="text" class="pl-input" id="plNewPersonNote" name="note" value="' + esc(editP ? (editP.note || '') : '') + '"></div>' +
          '</div>' +
          '<div class="pl-sheet-foot"><button type="button" class="pl-btn" data-pl-action="close-modal">انصراف</button><button type="submit" class="pl-btn pl-btn-primary">' + (editP ? 'ذخیره نام' : 'افزودن شخص') + '</button></div>' +
        '</form>';
      document.body.appendChild(host);
      return;
    }

    if (st.modal.kind === 'entry') {
      var ed = st.modal.editEntry || null;
      var defKind = ed ? ed.kind : (st.modal.defaultKind || 'receivable');
      var defName = st.modal.defaultPersonName || (ed ? ed.person_name : '') || '';
      var people = (st.summary && st.summary.people) || [];
      var kinds = [
        ['receivable', 'طلبکار شدم', 'مثلاً قرض دادم'],
        ['debt', 'بدهکار شدم', 'مثلاً قرض گرفتم'],
        ['received', 'پول گرفتم', 'پس گرفتن طلب'],
        ['paid', 'پول دادم', 'پرداخت بدهی']
      ];
      host.innerHTML =
        '<form class="pl-sheet" data-pl-form="entry" role="dialog" aria-modal="true">' +
          '<div class="pl-sheet-head"><h2>' + (ed ? 'ویرایش ثبت' : 'ثبت جدید در حساب شخصی') + '</h2><button type="button" class="pl-btn pl-btn-icon" data-pl-action="close-modal">' + ic('close') + '</button></div>' +
          '<div class="pl-sheet-body">' +
            '<div class="pl-field">' +
              '<label class="pl-label" for="plPersonName">نام طرف حساب * (نام جدید خودکار ثبت می‌شود)</label>' +
              '<input type="text" class="pl-input" id="plPersonName" name="person_name" list="plPeopleDatalist" required autocomplete="off" value="' + esc(defName) + '" placeholder="نام شخص را بنویسید یا انتخاب کنید...">' +
              '<datalist id="plPeopleDatalist">' + people.map(function (p) { return '<option value="' + esc(p.name) + '"></option>'; }).join('') + '</datalist>' +
              (people.length ? '<div class="pl-suggest-row">' + people.slice(0, 6).map(function (p) { return '<button type="button" class="pl-suggest-chip" data-pl-pick-person="' + esc(p.name) + '">' + esc(p.name) + '</button>'; }).join('') + '</div>' : '') +
              '<span class="pl-entry-sub" id="plNewPersonHint"></span>' +
            '</div>' +
            '<input type="hidden" id="plEntryKind" name="kind" value="' + esc(defKind) + '">' +
            '<div class="pl-kind-grid">' +
              kinds.map(function (k) {
                return '<button type="button" class="pl-kind-opt' + (defKind === k[0] ? ' is-active' : '') + '" data-pl-pick-kind="' + k[0] + '"><b>' + k[1] + '</b><span>' + esc(k[2]) + '</span></button>';
              }).join('') +
            '</div>' +
            '<div class="pl-field">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px">' +
                '<label class="pl-label" for="plEntryAmt">مبلغ (تومان) *</label>' +
                '<button type="button" class="pl-btn pl-btn-ok pl-btn-sm" id="plFullSettleBtn" data-pl-action="full-settle" hidden>تسویه کامل</button>' +
              '</div>' +
              '<input type="text" inputmode="numeric" class="pl-input" id="plEntryAmt" name="amount" required value="' + esc(ed ? ed.amount : '') + '" placeholder="مثلاً ۲٬۵۰۰٬۰۰۰">' +
            '</div>' +
            '<div class="pl-preview-box" id="plResultPreview"></div>' +
            '<div class="pl-form-row2">' +
              '<div class="pl-field"><label class="pl-label" for="plEntryDate">تاریخ (شمسی) *</label><input type="text" dir="ltr" class="pl-input" id="plEntryDate" name="entry_date" required value="' + esc(ed ? ed.entry_date : todayJalali()) + '"></div>' +
              '<div class="pl-field"><label class="pl-label" for="plDueDate">سررسید (اختیاری)</label><input type="text" dir="ltr" class="pl-input" id="plDueDate" name="due_date" value="' + esc(ed && ed.due_date ? ed.due_date : '') + '" placeholder="مثلاً ۱۴۰۵/۱۱/۱۵"></div>' +
            '</div>' +
            '<div class="pl-field"><label class="pl-label" for="plEntryAccount">حساب (اختیاری)</label><select class="pl-select" id="plEntryAccount" name="account_id"><option value="">بدون حساب (فقط ثبت طلب/بدهی)</option>' +
                (((st.dashboard && st.dashboard.accounts) || []).map(function (a) { return '<option value="' + esc(a.id) + '"' + (ed && ed.account_id === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('')) +
              '</select></div>' +
            '<div class="pl-field"><label class="pl-label" for="plEntryNote">توضیحات (اختیاری)</label><textarea class="pl-textarea" id="plEntryNote" name="note" placeholder="توضیح کوتاه...">' + esc(ed ? (ed.note || '') : '') + '</textarea></div>' +
          '</div>' +
          '<div class="pl-sheet-foot">' +
            '<button type="button" class="pl-btn" data-pl-action="close-modal">انصراف</button>' +
            '<button type="submit" class="pl-btn pl-btn-primary">' + (ed ? 'ذخیره تغییرات' : 'ذخیره ثبت') + '</button>' +
          '</div>' +
        '</form>';
      document.body.appendChild(host);
      updateEntryPreview();
      return;
    }
  }

  function render() {
    syncChrome();
    if (!st.open) return;
    var app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = st.view === 'person' ? renderPersonView() : renderMainView();
    renderModal();
  }

  function buildStatementText(peopleList, title) {
    var lines = [title || 'صورت‌حساب شخصی', 'تاریخ گزارش: ' + toFa(todayJalali()), ''];
    for (var i = 0; i < peopleList.length; i++) {
      var p = peopleList[i];
      lines.push('• ' + statusSentence(p.name, p.balance) + (p.is_overdue ? ' (سررسید گذشته: ' + toFa(p.next_due_date) + ')' : ''));
    }
    return lines.join('\n');
  }

  async function copyText(txt) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(txt);
      } else {
        var ta = document.createElement('textarea');
        ta.value = txt;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      notify('متن صورت‌حساب کپی شد', 'ok');
    } catch (e) {
      notify('کپی در کلیپ‌بورد انجام نشد', 'error');
    }
  }

  function askDeletePerson(personId, personName, entryCount) {
    var cnt = Number(entryCount) || 0;
    st.modal = {
      kind: 'confirm',
      title: 'حذف شخص',
      message: '«' + personName + '» حذف می‌شود.' + (cnt > 0
        ? ' این شخص ' + toFa(cnt) + ' ثبت فعال دارد و تا وقتی ثبت‌هایش حذف نشده باشد، حذف نمی‌شود؛ ابتدا ثبت‌هایش را حذف کنید.'
        : ' ثبت فعالی برای این شخص ثبت نشده است.'),
      confirmLabel: 'حذف شخص',
      onConfirm: async function () {
        await api('/api/personal/people/' + encodeURIComponent(personId), { method: 'DELETE' });
        st.modal = null;
        st.view = 'main';
        st.activePersonId = null;
        st.personDetail = null;
        if (window.__rasinSaveRoute) window.__rasinSaveRoute('#personal');
        if (location.hash !== '#personal') {
          try { history.pushState(null, '', '#personal'); } catch (e) { location.hash = '#personal'; }
        }
        await refreshSummary(true);
        notify('شخص حذف شد', 'ok');
        render();
      }
    };
    renderModal();
  }

  // Event delegation
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    if (t.closest('[data-pl-home-card="1"]')) {
      openMain(true);
      return;
    }
    if (!st.open) return;

    var tabBtn = t.closest('[data-pl-tab]');
    if (tabBtn) {
      st.tab = tabBtn.getAttribute('data-pl-tab') || 'people';
      render();
      if (st.tab === 'report') {
        loadReport().then(function () { if (st.open && st.tab === 'report') render(); }).catch(function () {});
      }
      return;
    }

    var filtBtn = t.closest('[data-pl-filter]');
    if (filtBtn) {
      st.filter = filtBtn.getAttribute('data-pl-filter') || 'all';
      render();
      return;
    }

    var openPf = t.closest('[data-pl-open-portfolio]');
    if (openPf) {
      if (window.__rasinOwnerUI && window.__rasinOwnerUI.openPortfolio) {
        st.open = false;
        syncChrome();
        var pr = document.getElementById('plRoot');
        if (pr) pr.innerHTML = '';
        window.__rasinOwnerUI.openPortfolio(true);
      }
      return;
    }
    var delPersonBtn = t.closest('[data-pl-del-person]');
    if (delPersonBtn) {
      var dpid2 = delPersonBtn.getAttribute('data-pl-del-person');
      var dper = findPersonByNameOrId(dpid2, null);
      if (dper) askDeletePerson(dper.id, dper.name, dper.entry_count || 0);
      return;
    }

    var openP = t.closest('[data-pl-open-person]');
    if (openP) {
      openPerson(openP.getAttribute('data-pl-open-person'), true);
      return;
    }

    var quickBtn = t.closest('[data-pl-quick]');
    if (quickBtn) {
      var qKind = quickBtn.getAttribute('data-pl-quick');
      var qPid = quickBtn.getAttribute('data-person-id');
      var person = findPersonByNameOrId(qPid, null) || (st.personDetail && st.personDetail.person);
      st.modal = {
        kind: 'entry',
        defaultKind: qKind,
        defaultPersonName: person ? person.name : '',
        idemKey: 'pl-ui-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
      };
      renderModal();
      return;
    }

    var pickKind = t.closest('[data-pl-pick-kind]');
    if (pickKind) {
      var nk = pickKind.getAttribute('data-pl-pick-kind');
      var ki = document.getElementById('plEntryKind');
      if (ki) ki.value = nk;
      var allK = document.querySelectorAll('[data-pl-pick-kind]');
      for (var i = 0; i < allK.length; i++) allK[i].classList.toggle('is-active', allK[i].getAttribute('data-pl-pick-kind') === nk);
      updateEntryPreview();
      return;
    }

    var pickP = t.closest('[data-pl-pick-person]');
    if (pickP) {
      var pi = document.getElementById('plPersonName');
      if (pi) pi.value = pickP.getAttribute('data-pl-pick-person') || '';
      updateEntryPreview();
      return;
    }

    var editEntryBtn = t.closest('[data-pl-edit-entry]');
    if (editEntryBtn) {
      var eid = editEntryBtn.getAttribute('data-pl-edit-entry');
      var list = (st.view === 'person' && st.personDetail && st.personDetail.person) ? (st.personDetail.person.entries || []) : ((st.summary && st.summary.recent_entries) || []);
      var found = null;
      for (var j = 0; j < list.length; j++) if (list[j].id === eid) { found = list[j]; break; }
      if (found) {
        var pObj = findPersonByNameOrId(found.person_id, null);
        st.modal = { kind: 'entry', editEntry: Object.assign({ person_name: pObj ? pObj.name : (found.person_name || '') }, found) };
        renderModal();
      }
      return;
    }

    var delEntryBtn = t.closest('[data-pl-del-entry]');
    if (delEntryBtn) {
      var did = delEntryBtn.getAttribute('data-pl-del-entry');
      st.modal = {
        kind: 'confirm',
        title: 'حذف ثبت از حساب شخصی',
        message: 'این ثبت به‌صورت نرم (Soft Delete) حذف می‌شود و سابقه آن در تاریخچه خصوصی نگهداری می‌گردد. ادامه می‌دهید؟',
        confirmLabel: 'حذف ثبت',
        onConfirm: async function () {
          await api('/api/personal/entries/' + encodeURIComponent(did), { method: 'DELETE' });
          st.modal = null;
          await refreshSummary(true);
          notify('ثبت حذف شد', 'ok');
          render();
        }
      };
      renderModal();
      return;
    }

    var restoreIdBtn = t.closest('[data-pl-restore-id]');
    if (restoreIdBtn) {
      var bid = restoreIdBtn.getAttribute('data-pl-restore-id');
      st.modal = {
        kind: 'confirm',
        title: 'بازیابی پشتیبان خصوصی',
        message: 'اطلاعات فعلی حساب شخصی با این نسخه پشتیبان جایگزین می‌شود (قبل از بازیابی یک نسخه پشتیبان خودکار گرفته می‌شود). داده‌های شرکت تغییری نمی‌کند.',
        confirmLabel: 'بازیابی',
        onConfirm: async function () {
          await api('/api/personal/restore', { method: 'POST', body: { backup_id: bid } });
          st.modal = null;
          await refreshSummary(true);
          notify('حساب شخصی بازیابی شد', 'ok');
          render();
        }
      };
      renderModal();
      return;
    }

    var finBtn = t.closest('[data-pl-fin]');
    if (finBtn) {
      st.modal = { kind: 'finance', finKind: finBtn.getAttribute('data-pl-fin'), tx: null, idemKey: 'pl-fin-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) };
      renderModal();
      return;
    }
    var monthsBtn = t.closest('[data-pl-months]');
    if (monthsBtn) {
      st.months = Number(monthsBtn.getAttribute('data-pl-months')) || 6;
      api('/api/personal/dashboard?months=' + st.months).then(function (d) { st.dashboard = d; render(); }).catch(function (err) { notify(err.message, 'error'); });
      return;
    }
    var editFin = t.closest('[data-pl-edit-fin]');
    if (editFin) {
      var fid = editFin.getAttribute('data-pl-edit-fin');
      var listF = ((st.dashboard && st.dashboard.recent) || []).concat(st.financeTx || []);
      var foundF = null;
      for (var fi = 0; fi < listF.length; fi++) if (listF[fi].id === fid) { foundF = listF[fi]; break; }
      if (foundF) { st.modal = { kind: 'finance', finKind: foundF.kind, tx: foundF }; renderModal(); }
      return;
    }
    var delFin = t.closest('[data-pl-del-fin]');
    if (delFin) {
      var dfid = delFin.getAttribute('data-pl-del-fin');
      st.modal = { kind: 'confirm', title: 'حذف تراکنش', message: 'این تراکنش حذف می‌شود و سند حسابداری آن برگشت می‌خورد. ادامه می‌دهید؟', confirmLabel: 'حذف',
        onConfirm: async function () { await api('/api/personal/finance/' + encodeURIComponent(dfid), { method: 'DELETE' }); st.modal = null; await refreshSummary(true); notify('تراکنش حذف شد', 'ok'); render(); } };
      renderModal();
      return;
    }
    var editAcc = t.closest('[data-pl-edit-account]');
    if (editAcc) {
      var aid = editAcc.getAttribute('data-pl-edit-account');
      var acc = ((st.dashboard && st.dashboard.accounts) || []).filter(function (a) { return a.id === aid; })[0];
      if (acc) { st.modal = { kind: 'account', account: acc }; renderModal(); }
      return;
    }
    var delAcc = t.closest('[data-pl-del-account]');
    if (delAcc) {
      var daid = delAcc.getAttribute('data-pl-del-account');
      st.modal = { kind: 'confirm', title: 'حذف حساب', message: 'اگر این حساب تراکنشی داشته باشد حذف نمی‌شود. ادامه می‌دهید؟', confirmLabel: 'حذف حساب',
        onConfirm: async function () { await api('/api/personal/accounts/' + encodeURIComponent(daid), { method: 'DELETE' }); st.modal = null; await refreshSummary(true); notify('حساب حذف شد', 'ok'); render(); } };
      renderModal();
      return;
    }
    var editCat = t.closest('[data-pl-edit-cat]');
    if (editCat) {
      var cid = editCat.getAttribute('data-pl-edit-cat');
      var cat = ((st.dashboard && st.dashboard.categories) || []).filter(function (c) { return c.id === cid; })[0];
      if (cat) { st.modal = { kind: 'category', category: cat }; renderModal(); }
      return;
    }
    var delCat = t.closest('[data-pl-del-cat]');
    if (delCat) {
      var dcid = delCat.getAttribute('data-pl-del-cat');
      st.modal = { kind: 'confirm', title: 'حذف دسته‌بندی', message: 'این دسته‌بندی از فهرست انتخاب حذف می‌شود؛ تراکنش‌های قبلی حفظ می‌شوند. ادامه می‌دهید؟', confirmLabel: 'حذف دسته',
        onConfirm: async function () { await api('/api/personal/categories/' + encodeURIComponent(dcid), { method: 'DELETE' }); st.modal = null; await refreshSummary(true); render(); } };
      renderModal();
      return;
    }

    var actEl = t.closest('[data-pl-action]');
    if (!actEl) return;
    var act = actEl.getAttribute('data-pl-action');
    if (act === 'exit-home') exitToHome();
    else if (act === 'back-main') openMain(true);
    else if (act === 'toggle-mask') { st.hideAmounts = !st.hideAmounts; render(); }
    else if (act === 'close-modal') { st.modal = null; renderModal(); }
    else if (act === 'confirm-ok' && st.modal && typeof st.modal.onConfirm === 'function') {
      actEl.disabled = true;
      st.modal.onConfirm().catch(function (err) { notify(err.message || 'خطا', 'error'); actEl.disabled = false; });
    }
    else if (act === 'open-new-entry') {
      st.modal = { kind: 'entry', defaultKind: 'receivable', defaultPersonName: '', idemKey: 'pl-ui-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) };
      renderModal();
    }
    else if (act === 'open-add-person') { st.modal = { kind: 'person', person: null }; renderModal(); }
    else if (act === 'open-account') { st.modal = { kind: 'account', account: null }; renderModal(); }
    else if (act === 'open-category') { st.modal = { kind: 'category', category: null }; renderModal(); }
    else if (act === 'rename-person' && st.personDetail && st.personDetail.person) {
      st.modal = { kind: 'person', person: st.personDetail.person };
      renderModal();
    }
    else if (act === 'delete-person' && st.personDetail && st.personDetail.person) {
      var dpp = st.personDetail.person;
      askDeletePerson(dpp.id, dpp.name, (dpp.entries || []).length);
    }
    else if (act === 'full-settle') {
      var sAmt = actEl.getAttribute('data-settle-amt');
      var sKind = actEl.getAttribute('data-settle-kind');
      var aInp = document.getElementById('plEntryAmt');
      var kInp = document.getElementById('plEntryKind');
      if (kInp && sKind) {
        kInp.value = sKind;
        var allK2 = document.querySelectorAll('[data-pl-pick-kind]');
        for (var k2 = 0; k2 < allK2.length; k2++) allK2[k2].classList.toggle('is-active', allK2[k2].getAttribute('data-pl-pick-kind') === sKind);
      }
      if (aInp && sAmt) {
        aInp.value = sAmt;
        aInp.dispatchEvent(new Event('input', { bubbles: true }));
      }
      updateEntryPreview();
    }
    else if (act === 'apply-report') {
      st.reportFilters.from = toEn((document.getElementById('plRepFrom') || {}).value || '').trim();
      st.reportFilters.to = toEn((document.getElementById('plRepTo') || {}).value || '').trim();
      st.reportFilters.person_id = (document.getElementById('plRepPerson') || {}).value || '';
      loadReport().then(function () { render(); }).catch(function (err) { notify(err.message, 'error'); });
    }
    else if (act === 'report-this-month') {
      var ym = todayJalali().slice(0, 7);
      st.reportFilters.from = ym + '-01';
      st.reportFilters.to = ym + '-31';
      loadReport().then(function () { render(); }).catch(function (err) { notify(err.message, 'error'); });
    }
    else if (act === 'export-csv') {
      var qs = new URLSearchParams();
      if (st.reportFilters.from) qs.set('from', st.reportFilters.from);
      if (st.reportFilters.to) qs.set('to', st.reportFilters.to);
      if (st.reportFilters.person_id) qs.set('person_id', st.reportFilters.person_id);
      window.location.href = '/api/personal/report.csv' + (qs.toString() ? '?' + qs.toString() : '');
    }
    else if (act === 'copy-report') {
      var repPeople = (st.report && st.report.people) || (st.summary && st.summary.people) || [];
      copyText(buildStatementText(repPeople, 'گزارش حساب شخصی'));
    }
    else if (act === 'copy-person-statement' && st.personDetail && st.personDetail.person) {
      copyText(buildStatementText([st.personDetail.person], 'صورت‌حساب ' + st.personDetail.person.name));
    }
    else if (act === 'download-backup') {
      window.location.href = '/api/personal/backup';
    }
  });

  document.addEventListener('input', function (e) {
    if (!st.open) return;
    var t = e.target;
    if (!t) return;
    if (t.id === 'plSearchInput') {
      st.search = t.value;
      render();
      var el = document.getElementById('plSearchInput');
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    } else if (t.id === 'plPersonName' || t.id === 'plEntryAmt') {
      updateEntryPreview();
    }
  });

  document.addEventListener('change', function (e) {
    if (!st.open) return;
    var t = e.target;
    if (t && t.id === 'plRestoreFile' && t.files && t.files[0]) {
      var file = t.files[0];
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || '');
        st.modal = {
          kind: 'confirm',
          title: 'بازیابی از فایل پشتیبان',
          message: 'اطلاعات فعلی حساب شخصی با محتوای فایل انتخاب‌شده جایگزین می‌شود. ادامه می‌دهید؟',
          confirmLabel: 'بازیابی فایل',
          onConfirm: async function () {
            await api('/api/personal/restore', { method: 'POST', body: { payload: text } });
            st.modal = null;
            await refreshSummary(true);
            notify('فایل پشتیبان بازیابی شد', 'ok');
            render();
          }
        };
        renderModal();
      };
      reader.readAsText(file);
    }
  });

  document.addEventListener('submit', function (e) {
    if (!st.open) return;
    var form = e.target;
    if (!form || !form.getAttribute) return;
    var fk = form.getAttribute('data-pl-form');
    if (!fk) return;
    e.preventDefault();
    if (st.submitting) return;
    st.submitting = true;
    var btn = form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;

    var pendingEntry = null;
    (async function () {
      try {
        var fd = new FormData(form);
        if (fk === 'finance') {
          var ftx = st.modal && st.modal.tx;
          var fpay = {
            kind: st.modal.finKind,
            amount: parseAmt(String(fd.get('amount') || '')),
            account_id: String(fd.get('account_id') || ''),
            to_account_id: fd.get('to_account_id') ? String(fd.get('to_account_id')) : undefined,
            category_id: fd.get('category_id') ? String(fd.get('category_id')) : undefined,
            tx_date: toEn(String(fd.get('tx_date') || '')).trim() || todayJalali(),
            note: String(fd.get('note') || '').trim()
          };
          if (ftx) await api('/api/personal/finance/' + encodeURIComponent(ftx.id), { method: 'PUT', body: fpay });
          else { fpay.idempotency_key = st.modal.idemKey || ('pl-fin-' + Date.now()); await api('/api/personal/finance', { method: 'POST', body: fpay }); }
          st.modal = null;
          await refreshSummary(true);
          notify('ذخیره شد', 'ok');
          render();
          return;
        }
        if (fk === 'account') {
          var eacc = st.modal && st.modal.account;
          var rawOpen = toEn(String(fd.get('opening_balance') || '')).trim();
          var negOpen = /^[-\u2212]/.test(rawOpen);
          var openNum = parseAmt(rawOpen);
          var apay = { name: String(fd.get('name') || '').trim(), kind: String(fd.get('kind') || 'cash'), opening_balance: (Number.isFinite(openNum) ? openNum : 0) * (negOpen ? -1 : 1) };
          if (eacc) await api('/api/personal/accounts/' + encodeURIComponent(eacc.id), { method: 'PUT', body: apay });
          else await api('/api/personal/accounts', { method: 'POST', body: apay });
          st.modal = null;
          await refreshSummary(true);
          notify('حساب ذخیره شد', 'ok');
          render();
          return;
        }
        if (fk === 'category') {
          var ecat = st.modal && st.modal.category;
          var cpay = { name: String(fd.get('name') || '').trim(), kind: String(fd.get('kind') || 'expense') };
          if (ecat) await api('/api/personal/categories/' + encodeURIComponent(ecat.id), { method: 'PUT', body: cpay });
          else await api('/api/personal/categories', { method: 'POST', body: cpay });
          st.modal = null;
          await refreshSummary(true);
          render();
          return;
        }
        if (fk === 'person') {
          var editP = st.modal && st.modal.person;
          var payloadP = { name: String(fd.get('name') || '').trim(), note: String(fd.get('note') || '').trim() };
          if (editP) {
            await api('/api/personal/people/' + encodeURIComponent(editP.id), { method: 'PUT', body: payloadP });
            notify('نام طرف حساب به‌روزرسانی شد', 'ok');
          } else {
            await api('/api/personal/people', { method: 'POST', body: payloadP });
            notify('شخص جدید اضافه شد', 'ok');
          }
          st.modal = null;
          await refreshSummary(true);
          render();
        } else if (fk === 'entry') {
          var amt = parseAmt(fd.get('amount'));
          if (!Number.isFinite(amt) || amt <= 0) throw new Error('مبلغ معتبر وارد کنید');
          var payloadE = {
            person_name: String(fd.get('person_name') || '').trim(),
            kind: String(fd.get('kind') || 'receivable'),
            amount: amt,
            entry_date: toEn(String(fd.get('entry_date') || '').trim()) || todayJalali(),
            due_date: toEn(String(fd.get('due_date') || '').trim()) || null,
            note: String(fd.get('note') || '').trim(),
            account_id: String(fd.get('account_id') || '') || null
          };
          if (st.modal && st.modal.confirmUnusual) payloadE.confirm_unusual = true;
          var ed = st.modal && st.modal.editEntry;
          pendingEntry = { payload: payloadE, editId: ed ? ed.id : null };
          if (ed) {
            await api('/api/personal/entries/' + encodeURIComponent(ed.id), { method: 'PUT', body: payloadE });
            notify('تغییرات ذخیره شد', 'ok');
          } else {
            payloadE.idempotency_key = (st.modal && st.modal.idemKey) || ('pl-ui-' + Date.now());
            await api('/api/personal/entries', { method: 'POST', body: payloadE });
            notify('با موفقیت ثبت شد', 'ok');
          }
          st.modal = null;
          await refreshSummary(true);
          render();
        }
      } catch (err) {
        if (fk === 'entry' && /بیشتر است|طلبی ندارید|بدهی ندارید/.test(err.message || '') && pendingEntry) {
          var warnMsg = err.message;
          var pe = pendingEntry;
          st.modal = {
            kind: 'confirm',
            title: 'تأیید ثبت غیرمعمول',
            message: warnMsg + ' آیا مطمئن هستید؟',
            confirmLabel: 'بله، ثبت شود',
            onConfirm: async function () {
              pe.payload.confirm_unusual = true;
              if (pe.editId) await api('/api/personal/entries/' + encodeURIComponent(pe.editId), { method: 'PUT', body: pe.payload });
              else await api('/api/personal/entries', { method: 'POST', body: pe.payload });
              st.modal = null;
              await refreshSummary(true);
              notify('با موفقیت ثبت شد', 'ok');
              render();
            }
          };
          renderModal();
        } else {
          notify(err.message || 'خطا در ذخیره اطلاعات', 'error');
        }
      } finally {
        st.submitting = false;
        if (btn) btn.disabled = false;
      }
    })();
  });

  function syncFromHash() {
    var h = location.hash || '';
    if (h === '#personal') {
      openMain(false);
    } else if (h.indexOf('#personal/person/') === 0) {
      var pid = decodeURIComponent(h.slice('#personal/person/'.length));
      if (pid) openPerson(pid, false);
    } else if (st.open) {
      st.open = false;
      st.modal = null;
      renderModal();
      syncChrome();
    }
  }
  window.addEventListener('hashchange', syncFromHash);

  // Keep home card stable across home re-renders without flickering
  var mo = new MutationObserver(function () { ensureHomeCard(); });
  if (document.body) mo.observe(document.body, { childList: true, subtree: true });
  ensureHomeCard();
  syncFromHash();
})();
