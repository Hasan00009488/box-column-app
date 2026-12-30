// Rasin Saze — Investment Assets Module (Preview Channel Only)
// Pure addEventListener / event delegation, zero inline handlers, zero emojis,
// memory-only state, BigInt Largest Remainder math matching backend.
(function () {
  'use strict';
  if (window.__rasinInvestments) return;

  if (typeof document === 'undefined' || !document.documentElement) return;
  if (document.documentElement.getAttribute('data-channel') !== 'preview') return;

  // ---------------------------------------------------------------------------
  // Formatting & Digit Helpers
  // ---------------------------------------------------------------------------
  var FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  function toFa(s) {
    return String(s == null ? '' : s).replace(/[0-9]/g, function (d) { return FA_DIGITS[+d]; });
  }
  function toEn(s) {
    return String(s == null ? '' : s)
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function fmtInt(n) {
    var v = Number(n || 0);
    if (!Number.isFinite(v)) v = 0;
    var neg = v < 0;
    var abs = Math.round(Math.abs(v));
    var grouped = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, '\u066C');
    return (neg && abs > 0 ? '\u2212' : '') + toFa(grouped);
  }
  function fmtSigned(n) {
    var v = Number(n || 0);
    if (!Number.isFinite(v) || v === 0) return toFa('0');
    var sign = v > 0 ? '+' : '\u2212';
    var abs = Math.round(Math.abs(v));
    var grouped = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, '\u066C');
    return sign + toFa(grouped);
  }
  function fmtPct(n) {
    var v = Number(n || 0);
    if (!Number.isFinite(v)) v = 0;
    var s = (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, '');
    return toFa(s.replace('.', '\u066B')) + '٪';
  }
  function parseAmountInput(raw) {
    var norm = toEn(String(raw == null ? '' : raw)).trim();
    if (!norm) return 0;
    var clean = norm.replace(/[\s,\u066C\u060C]/g, '');
    if (!/^\d+$/.test(clean)) return NaN;
    var n = Number(clean);
    return Number.isSafeInteger(n) ? n : NaN;
  }
  function getTodayJalali() {
    try {
      if (typeof window.todayJalali === 'function') return window.todayJalali();
    } catch (e) {}
    var d = new Date();
    var gy = d.getFullYear(), gm = d.getMonth() + 1, gd = d.getDate();
    var g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    var gy2 = gm > 2 ? gy + 1 : gy;
    var days = 355666 + 365 * gy + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + g_d_m[gm - 1];
    var jy = -1595 + 33 * Math.floor(days / 12053);
    days %= 12053;
    jy += 4 * Math.floor(days / 1461);
    days %= 1461;
    if (days > 365) { jy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
    var jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
    var jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
    return jy + '-' + String(jm).padStart(2, '0') + '-' + String(jd).padStart(2, '0');
  }
  function notify(msg, type) {
    try {
      if (typeof window.toast === 'function') {
        window.toast(msg, type || 'info');
        return;
      }
    } catch (e) {}
    var el = document.getElementById('invToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'invToast';
      el.style.cssText = 'position:fixed;bottom:84px;left:50%;transform:translateX(-50%);z-index:999;padding:10px 16px;border-radius:12px;font-size:13px;font-weight:700;background:#111827;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.28);';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.hidden = true; }, 3200);
  }

  // ---------------------------------------------------------------------------
  // Exact BigInt Largest Remainder Math (matches backend computeInvestmentSaleSnapshot)
  // ---------------------------------------------------------------------------
  function splitProportionalBigInt(netProfit, capitals) {
    var caps = [BigInt(capitals[0] || 0), BigInt(capitals[1] || 0), BigInt(capitals[2] || 0)];
    var totalC = caps[0] + caps[1] + caps[2];
    if (totalC <= 0n) return [0, 0, 0];
    var np = BigInt(Math.round(Number(netProfit || 0)));
    var sign = np < 0n ? -1n : 1n;
    var absP = np < 0n ? -np : np;

    var items = caps.map(function (ci, idx) {
      if (ci <= 0n) return { idx: idx, ci: 0n, base: 0n, rem: -1n };
      var num = absP * ci;
      return { idx: idx, ci: ci, base: num / totalC, rem: num % totalC };
    });
    var sumBase = items.reduce(function (a, x) { return a + x.base; }, 0n);
    var leftover = Number(absP - sumBase);

    var active = items.filter(function (x) { return x.ci > 0n; }).sort(function (a, b) {
      if (b.rem !== a.rem) return b.rem > a.rem ? 1 : -1;
      if (b.ci !== a.ci) return b.ci > a.ci ? 1 : -1;
      return a.idx - b.idx;
    });
    for (var i = 0; i < leftover && i < active.length; i++) active[i].base += 1n;
    return items.map(function (x) { return x.ci > 0n ? Number(sign * x.base) : 0; });
  }

  function computeSalePreview(salePrice, saleFees, capitals, poolExpenses) {
    var caps = [Number(capitals[0] || 0), Number(capitals[1] || 0), Number(capitals[2] || 0)];
    var totalCapital = caps[0] + caps[1] + caps[2];
    var pool = Number(poolExpenses || 0);
    var costBasis = totalCapital + pool;
    var netProceeds = Number(salePrice || 0) - Number(saleFees || 0) - pool;
    var netProfit = netProceeds - totalCapital;
    var profitShares = splitProportionalBigInt(netProfit, caps);
    var settlements = caps.map(function (c, i) { return c + profitShares[i]; });
    var roiPct = costBasis > 0 ? Math.round((netProfit / costBasis) * 10000) / 100 : 0;
    return {
      sale_price: Number(salePrice || 0),
      sale_fees: Number(saleFees || 0),
      pool_expenses: pool,
      total_capital: totalCapital,
      cost_basis: costBasis,
      net_proceeds: netProceeds,
      net_profit: netProfit,
      roi_pct: roiPct,
      capitals: caps,
      profit_shares: profitShares,
      settlements: settlements
    };
  }

  // ---------------------------------------------------------------------------
  // Inline SVG Icons (Zero Emojis)
  // ---------------------------------------------------------------------------
  var ICONS = {
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/>',
    car: '<path d="M5 17h14v-5l-2-5H7l-2 5v5z"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/><path d="M5 12h14"/>',
    mapPin: '<path d="M12 21s7-5.3 7-11a7 7 0 1 0-14 0c0 5.7 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    layers: '<polygon points="12 3 21 8 12 13 3 8 12 3"/><polyline points="3 12 12 17 21 12"/><polyline points="3 16 12 21 21 16"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    receipt: '<path d="M4 3h16v18l-3-2-3 2-2-2-2 2-3-2-3 2V3z"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    trendingUp: '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
    chevronLeft: '<polyline points="15 18 9 12 15 6"/>',
    back: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>',
    printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'
  };
  function svg(name, cls) {
    return '<svg class="inv-ic ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.layers) + '</svg>';
  }

  // ---------------------------------------------------------------------------
  // Asset Type Schemas (Extensible)
  // ---------------------------------------------------------------------------
  var ASSET_TYPES = [
    { id: 'car', label: 'ماشین', icon: 'car' },
    { id: 'land', label: 'زمین', icon: 'mapPin' },
    { id: 'other', label: 'سایر', icon: 'layers' }
  ];
  var STATUS_LABELS = { active: 'فعال', sold: 'فروخته‌شده', archived: 'آرشیو' };
  var SPEC_LABELS = {
    brand: 'برند',
    model: 'مدل / تیپ',
    year: 'سال ساخت',
    mileage: 'کارکرد (کیلومتر)',
    color: 'رنگ',
    plate: 'شماره پلاک',
    gearbox: 'گیربکس',
    fuel: 'سوخت',
    area_sqm: 'متراژ (مترمربع)',
    location: 'موقعیت / آدرس',
    usage_type: 'کاربری',
    deed_status: 'وضعیت سند',
    registry_no: 'پلاک ثبتی',
    dimensions: 'ابعاد',
    custom_type_label: 'نوع دارایی'
  };

  function typeInfo(id) {
    for (var i = 0; i < ASSET_TYPES.length; i++) if (ASSET_TYPES[i].id === id) return ASSET_TYPES[i];
    return ASSET_TYPES[2];
  }

  // ---------------------------------------------------------------------------
  // Module State (Memory-only — NEVER persisted to browser storage)
  // ---------------------------------------------------------------------------
  var formSeq = 0;
  var st = {
    open: false,
    view: 'list', // 'list' | 'detail'
    activeId: null,
    activeTab: 'partners', // 'partners' | 'expenses' | 'photos' | 'sale'
    loading: false,
    loadedOnce: false,
    assets: [],
    dashboard: null,
    partnerNames: { 1: 'شریک ۱', 2: 'شریک ۲', 3: 'شریک ۳' },
    filters: { q: '', type: 'all', status: 'all', partner: 'all' },
    modal: null, // null | { kind: 'asset-form', editAsset } | { kind: 'confirm', title, message, confirmLabel, danger, onConfirm }
    lightbox: null // null | { url, caption }
  };

  function pName(slot) {
    return st.partnerNames[slot] || ('شریک ' + toFa(slot));
  }

  // ---------------------------------------------------------------------------
  // API Client
  // ---------------------------------------------------------------------------
  async function api(path, opts) {
    var o = Object.assign({ credentials: 'same-origin' }, opts || {});
    o.headers = Object.assign({ 'x-box-app': '1' }, o.headers || {});
    if (o.body && typeof o.body !== 'string') {
      o.headers['content-type'] = 'application/json';
      o.body = JSON.stringify(o.body);
    }
    var res = await fetch(path, o);
    var data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      var msg = (data && data.error) ? data.error : ('خطای سرور (' + res.status + ')');
      throw new Error(msg);
    }
    return data;
  }

  async function refreshAll(silent) {
    if (!silent) { st.loading = true; renderView(); }
    try {
      var data = await api('/api/investments');
      st.assets = Array.isArray(data.assets) ? data.assets : [];
      st.dashboard = data.dashboard || null;
      if (data.partnerNames) st.partnerNames = data.partnerNames;
      st.loadedOnce = true;
      updateHomeCardSubtitle();
    } catch (err) {
      if (!silent) notify(err.message || 'خطا در دریافت اطلاعات دارایی‌ها', 'error');
    } finally {
      st.loading = false;
      if (st.open) renderView();
    }
  }

  function upsertAsset(asset) {
    if (!asset || !asset.id) return;
    var found = false;
    for (var i = 0; i < st.assets.length; i++) {
      if (st.assets[i].id === asset.id) { st.assets[i] = asset; found = true; break; }
    }
    if (!found) st.assets.unshift(asset);
    recomputeDashboardLocal();
    updateHomeCardSubtitle();
  }

  function recomputeDashboardLocal() {
    var engaged = 0, realized = 0, activeCount = 0, soldCount = 0, archivedCount = 0;
    var perPartner = [1, 2, 3].map(function (slot) {
      return { partner_slot: slot, engaged_capital: 0, realized_profit: 0, settlement_total: 0, active_assets_count: 0, sold_assets_count: 0 };
    });
    for (var i = 0; i < st.assets.length; i++) {
      var a = st.assets[i], s = a.summary || {};
      var caps = s.capitals || [0, 0, 0];
      if (a.status === 'active') {
        activeCount++;
        engaged += Number(s.total_capital || 0);
        for (var p = 0; p < 3; p++) {
          if (caps[p] > 0) { perPartner[p].engaged_capital += caps[p]; perPartner[p].active_assets_count++; }
        }
      } else if (a.status === 'sold') {
        soldCount++;
        var ss = s.sale_summary;
        if (ss) {
          realized += Number(ss.net_profit || 0);
          for (var q = 0; q < 3; q++) {
            perPartner[q].realized_profit += Number((ss.profit_shares && ss.profit_shares[q]) || 0);
            perPartner[q].settlement_total += Number((ss.settlements && ss.settlements[q]) || 0);
          }
        }
      } else if (a.status === 'archived') {
        archivedCount++;
      }
    }
    st.dashboard = {
      engaged_capital: engaged,
      realized_profit: realized,
      active_count: activeCount,
      sold_count: soldCount,
      archived_count: archivedCount,
      total_count: st.assets.length,
      per_partner: perPartner
    };
  }

  function getActiveAsset() {
    for (var i = 0; i < st.assets.length; i++) if (st.assets[i].id === st.activeId) return st.assets[i];
    return null;
  }

  // ---------------------------------------------------------------------------
  // Image Compression (Client-side <= 850KB)
  // ---------------------------------------------------------------------------
  var TARGET_PHOTO_BYTES = 850 * 1024;
  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result || '')); };
      r.onerror = function () { reject(new Error('خطا در خواندن فایل عکس')); };
      r.readAsDataURL(file);
    });
  }
  function loadImageEl(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('فرمت فایل عکس قابل پردازش نیست')); };
      img.src = src;
    });
  }
  async function preparePhotoBase64(file) {
    var allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (file.type && allowed.indexOf(file.type) === -1) {
      throw new Error('فقط فایل‌های JPG، PNG یا WebP مجاز هستند');
    }
    var rawUrl = await readFileAsDataUrl(file);
    if (file.size <= TARGET_PHOTO_BYTES && allowed.indexOf(file.type) !== -1) {
      return rawUrl;
    }
    var img = await loadImageEl(rawUrl);
    var maxSide = 1600;
    var w = img.naturalWidth || img.width || 800;
    var h = img.naturalHeight || img.height || 600;
    if (w > maxSide || h > maxSide) {
      if (w >= h) { h = Math.round((h * maxSide) / w); w = maxSide; }
      else { w = Math.round((w * maxSide) / h); h = maxSide; }
    }
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    var quality = 0.82;
    var out = canvas.toDataURL('image/jpeg', quality);
    while (out.length * 0.75 > TARGET_PHOTO_BYTES && quality > 0.35) {
      quality -= 0.12;
      out = canvas.toDataURL('image/jpeg', quality);
    }
    if (out.length * 0.75 > 940 * 1024) {
      throw new Error('حجم عکس حتی پس از فشرده‌سازی بیش از حد مجاز است');
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Filtering Helpers
  // ---------------------------------------------------------------------------
  function getFilteredAssets() {
    var q = toEn(st.filters.q || '').trim().toLowerCase();
    return st.assets.filter(function (a) {
      if (st.filters.type !== 'all' && a.asset_type !== st.filters.type) return false;
      if (st.filters.status !== 'all' && a.status !== st.filters.status) return false;
      if (st.filters.partner !== 'all') {
        var idx = Number(st.filters.partner) - 1;
        var caps = (a.summary && a.summary.capitals) || [0, 0, 0];
        if (!(caps[idx] > 0)) return false;
      }
      if (q) {
        var hay = [a.title, a.seller, a.buyer, a.note, a.purchase_note, a.sale_note, a.purchase_date, a.sale_date];
        var m = a.meta || {};
        Object.keys(m).forEach(function (k) {
          if (k === 'custom_fields' && Array.isArray(m[k])) {
            m[k].forEach(function (cf) { hay.push(cf.label, cf.value); });
          } else {
            hay.push(m[k]);
          }
        });
        var joined = toEn(hay.filter(Boolean).join(' ')).toLowerCase();
        if (joined.indexOf(q) === -1) return false;
      }
      return true;
    });
  }
  function hasActiveFilters() {
    return !!(st.filters.q.trim() || st.filters.type !== 'all' || st.filters.status !== 'all' || st.filters.partner !== 'all');
  }

  // ---------------------------------------------------------------------------
  // Rendering: Dashboard & List View
  // ---------------------------------------------------------------------------
  function renderAssetSubtitle(a) {
    var parts = [];
    var m = a.meta || {};
    if (a.asset_type === 'car') {
      if (m.brand || m.model) parts.push([m.brand, m.model].filter(Boolean).join(' '));
      if (m.year) parts.push(toFa(m.year));
      if (m.mileage != null && m.mileage !== '') parts.push(fmtInt(m.mileage) + ' کیلومتر');
    } else if (a.asset_type === 'land') {
      if (m.area_sqm) parts.push(fmtInt(m.area_sqm) + ' مترمربع');
      if (m.location) parts.push(m.location);
      if (m.deed_status) parts.push(m.deed_status);
    } else if (m.custom_type_label) {
      parts.push(m.custom_type_label);
    }
    if (a.purchase_date) parts.push('<bdi dir="ltr">' + esc(toFa(a.purchase_date)) + '</bdi>');
    return parts.map(function (p) { return p.indexOf('<bdi') === 0 ? p : esc(p); }).join(' • ');
  }

  function renderPartnerChips(a) {
    var s = a.summary || {};
    var caps = s.capitals || [0, 0, 0];
    var pcts = s.shares_pct || [0, 0, 0];
    var chips = [];
    for (var i = 0; i < 3; i++) {
      if (caps[i] > 0) {
        chips.push('<span class="inv-p-chip">' + esc(pName(i + 1)) + ' ' + esc(fmtPct(pcts[i])) + '</span>');
      }
    }
    if (!chips.length) return '<span class="inv-p-chip txt-muted">بدون سرمایه ثبت‌شده</span>';
    return chips.join('');
  }

  function renderProfitCell(a) {
    var s = a.summary || {};
    if (a.status === 'sold' && s.sale_summary) {
      var np = s.sale_summary.net_profit;
      var cls = np > 0 ? 'txt-ok' : (np < 0 ? 'txt-danger' : 'txt-muted');
      return '<bdi dir="ltr" class="' + cls + '">' + esc(fmtSigned(np)) + '</bdi> <small class="txt-muted">(' + esc(fmtPct(s.sale_summary.roi_pct)) + ')</small>';
    }
    return '<span class="txt-muted">در حال نگهداری</span>';
  }


  function partnerBlock(name, lines) {
    return '<div class="inv-partner-block"><b class="inv-partner-block-name">' + esc(name) + '</b><div class="inv-partner-block-lines">' +
      lines.map(function (ln) {
        return '<span class="inv-partner-block-line"><span>' + esc(ln[0]) + '</span><b class="' + (ln[2] || '') + '">' + ln[1] + '</b></span>';
      }).join('') + '</div></div>';
  }

  function partnerBlocksDashboard(d) {
    var html = '<div class="inv-partner-blocks">';
    for (var slot = 1; slot <= 3; slot++) {
      var row = (d.per_partner || [])[slot - 1] || { engaged_capital: 0, realized_profit: 0, settlement_total: 0 };
      var pCls = row.realized_profit > 0 ? 'txt-ok' : (row.realized_profit < 0 ? 'txt-danger' : '');
      html += partnerBlock(pName(slot), [
        ['سرمایه درگیر', esc(fmtInt(row.engaged_capital))],
        ['سود / زیان', '<bdi dir="ltr">' + esc(fmtSigned(row.realized_profit)) + '</bdi>', pCls],
        ['سهم تسویه', esc(fmtInt(row.settlement_total))]
      ]);
    }
    return html + '</div>';
  }

  function renderListView() {
    var d = st.dashboard || { engaged_capital: 0, realized_profit: 0, active_count: 0, sold_count: 0, per_partner: [] };
    var totalSoldCost = st.assets.reduce(function (acc, a) {
      return a.status === 'sold' && a.summary && a.summary.sale_summary ? acc + Number(a.summary.sale_summary.cost_basis || 0) : acc;
    }, 0);
    var overallRoi = totalSoldCost > 0 ? (d.realized_profit / totalSoldCost) * 100 : 0;
    var profitCls = d.realized_profit > 0 ? 'is-profit' : (d.realized_profit < 0 ? 'is-loss' : '');
    var filtered = getFilteredAssets();

    var partnerRows = [1, 2, 3].map(function (slot) {
      var row = (d.per_partner || [])[slot - 1] || { engaged_capital: 0, realized_profit: 0, settlement_total: 0 };
      var pCls = row.realized_profit > 0 ? 'txt-ok' : (row.realized_profit < 0 ? 'txt-danger' : 'txt-muted');
      return '<tr>' +
        '<td>' + esc(pName(slot)) + '</td>' +
        '<td class="num">' + esc(fmtInt(row.engaged_capital)) + '</td>' +
        '<td class="num ' + pCls + '"><bdi dir="ltr">' + esc(fmtSigned(row.realized_profit)) + '</bdi></td>' +
        '<td class="num">' + esc(fmtInt(row.settlement_total)) + '</td>' +
        '</tr>';
    }).join('');

    var typePills = '<button type="button" class="inv-type-pill ' + (st.filters.type === 'all' ? 'active' : '') + '" data-inv-filter-type="all">همه (' + esc(toFa(st.assets.length)) + ')</button>' +
      ASSET_TYPES.map(function (t) {
        var cnt = st.assets.filter(function (a) { return a.asset_type === t.id; }).length;
        return '<button type="button" class="inv-type-pill ' + (st.filters.type === t.id ? 'active' : '') + '" data-inv-filter-type="' + esc(t.id) + '">' + svg(t.icon) + ' ' + esc(t.label) + ' (' + esc(toFa(cnt)) + ')</button>';
      }).join('');

    var listHtml = '';
    if (st.loading && !st.loadedOnce) {
      listHtml = '<div class="inv-card" style="text-align:center;padding:28px"><span class="txt-muted">در حال بارگذاری دارایی‌ها...</span></div>';
    } else if (!filtered.length) {
      listHtml = '<div class="inv-empty-state">' +
        '<div class="inv-empty-ic">' + svg('briefcase') + '</div>' +
        '<h3 class="inv-empty-title">' + (hasActiveFilters() ? 'دارایی با این فیلترها پیدا نشد' : 'هنوز دارایی سرمایه‌گذاری ثبت نشده است') + '</h3>' +
        '<p class="inv-empty-sub">' + (hasActiveFilters() ? 'فیلترها یا عبارت جستجو را تغییر دهید.' : 'ماشین، زمین یا هر دارایی سرمایه‌گذاری جدید را ثبت کنید و سهم شرکا، هزینه‌ها و سود/زیان را دقیق مدیریت کنید.') + '</p>' +
        (hasActiveFilters()
          ? '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="clear-filters">پاک کردن فیلترها</button>'
          : '<button type="button" class="inv-btn inv-btn-primary" data-inv-action="open-create">' + svg('plus') + ' ثبت اولین دارایی</button>') +
        '</div>';
    } else {
      var cards = filtered.map(function (a) {
        var ti = typeInfo(a.asset_type);
        var s = a.summary || {};
        var thumb = s.cover_photo_id
          ? '<img src="/api/investments/photos/' + encodeURIComponent(s.cover_photo_id) + '" alt="' + esc(a.title) + '" loading="lazy">'
          : svg(ti.icon);
        return '<article class="inv-asset-card" data-inv-open="' + esc(a.id) + '" tabindex="0" role="button">' +
          '<div class="inv-card-head">' +
            '<div class="inv-thumb-wrap">' + thumb + '</div>' +
            '<div class="inv-card-title-wrap">' +
              '<div class="inv-card-badges">' +
                '<span class="inv-pill inv-pill-type">' + esc(ti.label) + '</span>' +
                '<span class="inv-pill inv-pill-' + esc(a.status) + '">' + esc(STATUS_LABELS[a.status] || a.status) + '</span>' +
              '</div>' +
              '<h3 class="inv-card-title">' + esc(a.title) + '</h3>' +
              '<span class="inv-card-meta">' + renderAssetSubtitle(a) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="inv-spec-grid">' +
            '<div class="inv-spec-item"><span class="inv-spec-k">بهای تمام‌شده</span><b class="inv-spec-v">' + esc(fmtInt(s.cost_basis || 0)) + ' تومان</b></div>' +
            '<div class="inv-spec-item"><span class="inv-spec-k">وضعیت سود / زیان</span><b class="inv-spec-v">' + renderProfitCell(a) + '</b></div>' +
          '</div>' +
          '<div class="inv-card-foot">' +
            '<div class="inv-partner-chips">' + renderPartnerChips(a) + '</div>' +
            '<span class="inv-card-arrow">' + svg('chevronLeft') + '</span>' +
          '</div>' +
        '</article>';
      }).join('');

      var rows = filtered.map(function (a) {
        var ti = typeInfo(a.asset_type);
        var s = a.summary || {};
        var thumb = s.cover_photo_id
          ? '<img src="/api/investments/photos/' + encodeURIComponent(s.cover_photo_id) + '" alt="' + esc(a.title) + '" loading="lazy">'
          : svg(ti.icon);
        return '<tr data-inv-open="' + esc(a.id) + '">' +
          '<td><div class="inv-td-title"><div class="inv-thumb-wrap" style="width:40px;height:40px;flex-basis:40px;border-radius:10px">' + thumb + '</div><div><b>' + esc(a.title) + '</b><div class="inv-card-meta">' + esc(ti.label) + (a.meta && a.meta.location ? ' • ' + esc(a.meta.location) : (a.meta && a.meta.model ? ' • ' + esc(a.meta.model) : '')) + '</div></div></div></td>' +
          '<td><span class="inv-pill inv-pill-' + esc(a.status) + '">' + esc(STATUS_LABELS[a.status] || a.status) + '</span></td>' +
          '<td><bdi dir="ltr">' + esc(a.purchase_date ? toFa(a.purchase_date) : '—') + '</bdi></td>' +
          '<td class="num"><b>' + esc(fmtInt(s.cost_basis || 0)) + '</b></td>' +
          '<td><div class="inv-partner-chips">' + renderPartnerChips(a) + '</div></td>' +
          '<td class="num">' + renderProfitCell(a) + '</td>' +
          '<td><button type="button" class="inv-btn inv-btn-ghost inv-btn-sm" data-inv-open="' + esc(a.id) + '">مشاهده</button></td>' +
        '</tr>';
      }).join('');

      listHtml = '<div class="inv-mobile-cards">' + cards + '</div>' +
        '<div class="inv-desktop-table-wrap"><table class="inv-desktop-table"><thead><tr>' +
          '<th>عنوان و نوع</th><th>وضعیت</th><th>تاریخ خرید</th><th class="num">بهای تمام‌شده (تومان)</th><th>شرکا</th><th class="num">سود / زیان</th><th>جزئیات</th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>';
    }

    return '<div class="inv-shell">' +
      '<div class="inv-page-header">' +
        '<div class="inv-header-start">' +
          '<button type="button" class="inv-btn inv-btn-back inv-btn-ghost" data-inv-action="exit-home" aria-label="بازگشت به خانه">' + svg('back') + '<span>بازگشت</span></button>' +
          '<div class="inv-header-title-wrap">' +
            '<h1 class="inv-page-title">دارایی‌های سرمایه‌گذاری</h1>' +
            '<span class="inv-page-sub">مدیریت ماشین، زمین، سرمایه شرکا و تسویه سود/زیان</span>' +
          '</div>' +
        '</div>' +
        '<div class="inv-header-actions">' +
          '<button type="button" class="inv-btn inv-btn-primary" data-inv-action="open-create">' + svg('plus') + ' دارایی جدید</button>' +
        '</div>' +
      '</div>' +

      '<section class="inv-summary" aria-label="خلاصه سرمایه‌گذاری">' +
        '<div class="inv-summary-card ' + profitCls + '">' +
          '<span class="inv-summary-label">سرمایه درگیر فعلی</span>' +
          '<b class="inv-summary-engaged">' + esc(fmtInt(d.engaged_capital)) + ' <small>تومان</small></b>' +
          '<span class="inv-summary-sub">' + esc(toFa(d.active_count)) + ' دارایی فعال</span>' +
          '<div class="inv-summary-profit">' +
            '<span class="inv-summary-label">سود / زیان محقق‌شده</span>' +
            '<b class="inv-summary-profit-val ' + (d.realized_profit > 0 ? 'is-profit' : (d.realized_profit < 0 ? 'is-loss' : '')) + '"><bdi dir="ltr">' + esc(fmtSigned(d.realized_profit)) + '</bdi> <small>تومان</small></b>' +
            '<span class="inv-summary-sub">بازده کل: ' + esc(fmtPct(overallRoi)) + ' (' + esc(toFa(d.sold_count)) + ' فروش)</span>' +
          '</div>' +
        '</div>' +
        '<div class="inv-card inv-kpi-partners">' +
          '<span class="inv-kpi-label">وضعیت تفکیک‌شده شرکا (تومان)</span>' +
          '<div class="inv-table-scroll inv-partner-table"><table class="inv-mini-table">' +
            '<thead><tr><th>شریک</th><th class="num">سرمایه درگیر</th><th class="num">سود / زیان</th><th class="num">سهم تسویه</th></tr></thead>' +
            '<tbody>' + partnerRows + '</tbody>' +
          '</table></div>' +
          partnerBlocksDashboard(d) +
        '</div>' +
      '</section>' +

      '<section class="inv-toolbar" aria-label="جستجو و فیلتر دارایی‌ها">' +
        '<input type="search" class="inv-input" id="invSearchInput" value="' + esc(st.filters.q) + '" placeholder="جستجوی نام، مدل، پلاک، موقعیت، فروشنده یا یادداشت...">' +
        '<div class="inv-type-pills" role="group" aria-label="فیلتر نوع دارایی">' + typePills + '</div>' +
        '<div class="inv-filter-row">' +
          '<select class="inv-select" id="invFilterStatus" aria-label="فیلتر وضعیت">' +
            '<option value="all"' + (st.filters.status === 'all' ? ' selected' : '') + '>همه وضعیت‌ها</option>' +
            '<option value="active"' + (st.filters.status === 'active' ? ' selected' : '') + '>فعال</option>' +
            '<option value="sold"' + (st.filters.status === 'sold' ? ' selected' : '') + '>فروخته‌شده</option>' +
            '<option value="archived"' + (st.filters.status === 'archived' ? ' selected' : '') + '>آرشیو</option>' +
          '</select>' +
          '<select class="inv-select" id="invFilterPartner" aria-label="فیلتر شریک">' +
            '<option value="all"' + (st.filters.partner === 'all' ? ' selected' : '') + '>همه شرکا</option>' +
            '<option value="1"' + (st.filters.partner === '1' ? ' selected' : '') + '>' + esc(pName(1)) + '</option>' +
            '<option value="2"' + (st.filters.partner === '2' ? ' selected' : '') + '>' + esc(pName(2)) + '</option>' +
            '<option value="3"' + (st.filters.partner === '3' ? ' selected' : '') + '>' + esc(pName(3)) + '</option>' +
          '</select>' +
        '</div>' +
        (hasActiveFilters()
          ? '<div class="inv-active-bar" aria-live="polite"><span>نمایش ' + esc(toFa(filtered.length)) + ' از ' + esc(toFa(st.assets.length)) + ' دارایی</span><button type="button" class="inv-btn inv-btn-ghost inv-btn-sm" data-inv-action="clear-filters">پاک کردن فیلترها</button></div>'
          : '') +
      '</section>' +

      listHtml +
    '</div>';
  }

  // ---------------------------------------------------------------------------
  // Rendering: Detail View
  // ---------------------------------------------------------------------------
  function renderSpecsHtml(a) {
    var m = a.meta || {};
    var items = [];
    Object.keys(SPEC_LABELS).forEach(function (k) {
      if (m[k] != null && m[k] !== '') {
        var val = (k === 'mileage' || k === 'area_sqm') ? fmtInt(m[k]) : (k === 'year' ? toFa(m[k]) : String(m[k]));
        var rendered = k === 'plate' ? '<bdi dir="ltr">' + esc(val) + '</bdi>' : esc(val);
        items.push('<div class="inv-meta-item"><span>' + esc(SPEC_LABELS[k]) + '</span><b>' + rendered + '</b></div>');
      }
    });
    if (Array.isArray(m.custom_fields)) {
      m.custom_fields.forEach(function (cf) {
        items.push('<div class="inv-meta-item"><span>' + esc(cf.label) + '</span><b>' + esc(cf.value) + '</b></div>');
      });
    }
    if (a.seller) items.push('<div class="inv-meta-item"><span>فروشنده</span><b>' + esc(a.seller) + '</b></div>');
    if (a.purchase_date) items.push('<div class="inv-meta-item"><span>تاریخ خرید</span><b><bdi dir="ltr">' + esc(toFa(a.purchase_date)) + '</bdi></b></div>');
    if (a.note) items.push('<div class="inv-meta-item" style="grid-column:1/-1"><span>یادداشت</span><b>' + esc(a.note) + '</b></div>');
    if (!items.length) return '<p class="inv-hint">مشخصات اختصاصی ثبت نشده است.</p>';
    return '<div class="inv-meta-list">' + items.join('') + '</div>';
  }

  function renderPartnersTab(a) {
    var s = a.summary || {};
    var sold = a.status === 'sold';
    var cards = [1, 2, 3].map(function (slot) {
      var idx = slot - 1;
      var cap = Number((s.capitals && s.capitals[idx]) || 0);
      var dep = Number((s.deposits && s.deposits[idx]) || 0);
      var wd = Number((s.withdrawals && s.withdrawals[idx]) || 0);
      var pExp = Number((s.partner_expenses && s.partner_expenses[idx]) || 0);
      var pct = Number((s.shares_pct && s.shares_pct[idx]) || 0);
      return '<div class="inv-partner-card">' +
        '<div class="inv-partner-top">' +
          '<span class="inv-partner-name">' + esc(pName(slot)) + '</span>' +
          '<span class="inv-partner-pct">' + (cap > 0 ? esc(fmtPct(pct)) : '<span class="txt-muted">بدون مشارکت (۰٪)</span>') + '</span>' +
        '</div>' +
        '<div class="inv-progress-track"><div class="inv-progress-fill" style="width:' + Math.max(0, Math.min(100, pct)) + '%"></div></div>' +
        '<div class="inv-partner-nums">' +
          '<div>واریز: <b>' + esc(fmtInt(dep)) + '</b></div>' +
          '<div>هزینه شخصی: <b>' + esc(fmtInt(pExp)) + '</b></div>' +
          '<div>برداشت: <b>' + esc(fmtInt(wd)) + '</b></div>' +
          '<div>سرمایه خالص: <b>' + esc(fmtInt(cap)) + ' تومان</b></div>' +
        '</div>' +
      '</div>';
    }).join('');

    var formHtml = sold
      ? '<div class="inv-lock-banner">' + svg('lock') + '<span>دارایی فروخته‌شده قفل است. برای ثبت یا حذف واریز/برداشت ابتدا فروش را لغو کنید.</span></div>'
      : '<form class="inv-card inv-no-print" data-inv-form="txn" id="invTxnForm_' + (++formSeq) + '">' +
          '<h3 class="inv-card-h">ثبت واریز یا برداشت شریک</h3>' +
          '<div class="inv-form-grid">' +
            '<div class="inv-field"><label class="inv-label" for="invTxnKind">نوع تراکنش</label>' +
              '<select class="inv-select" id="invTxnKind" name="kind"><option value="deposit">واریز سرمایه</option><option value="withdrawal">برداشت سرمایه</option></select></div>' +
            '<div class="inv-field"><label class="inv-label" for="invTxnSlot">شریک</label>' +
              '<select class="inv-select" id="invTxnSlot" name="partner_slot">' +
                '<option value="1">' + esc(pName(1)) + '</option><option value="2">' + esc(pName(2)) + '</option><option value="3">' + esc(pName(3)) + '</option>' +
              '</select></div>' +
            '<div class="inv-field"><label class="inv-label" for="invTxnAmt">مبلغ (تومان)</label>' +
              '<input type="text" inputmode="numeric" class="inv-input" id="invTxnAmt" name="amount" required placeholder="مثلاً ۵۰٬۰۰۰٬۰۰۰">' +
              '<span class="inv-hint" id="invTxnAmtHint"></span></div>' +
            '<div class="inv-field"><label class="inv-label" for="invTxnDate">تاریخ (شمسی)</label>' +
              '<input type="text" dir="ltr" class="inv-input" id="invTxnDate" name="txn_date" required value="' + esc(getTodayJalali()) + '" placeholder="1405-10-07"></div>' +
            '<div class="inv-field inv-field-full"><label class="inv-label" for="invTxnNote">توضیح (اختیاری)</label>' +
              '<input type="text" class="inv-input" id="invTxnNote" name="note" placeholder="شرح واریز یا برداشت"></div>' +
          '</div>' +
          '<div id="invTxnWarn" class="inv-hint txt-warn" style="margin-top:8px" aria-live="polite"></div>' +
          '<div style="margin-top:10px;display:flex;justify-content:flex-end">' +
            '<button type="submit" class="inv-btn inv-btn-primary">' + svg('plus') + ' ثبت تراکنش</button>' +
          '</div>' +
        '</form>';

    var txns = a.txns || [];
    var listHtml = !txns.length
      ? '<p class="inv-hint">هنوز واریز یا برداشتی ثبت نشده است.</p>'
      : txns.map(function (t) {
          var isDep = t.kind === 'deposit';
          return '<div class="inv-row-item">' +
            '<div class="inv-row-main">' +
              '<div class="inv-row-title">' +
                '<span class="inv-pill ' + (isDep ? 'inv-pill-active' : 'inv-pill-archived') + '">' + (isDep ? 'واریز' : 'برداشت') + '</span>' +
                '<span>' + esc(pName(t.partner_slot)) + '</span>' +
              '</div>' +
              '<div class="inv-row-meta"><bdi dir="ltr">' + esc(toFa(t.txn_date)) + '</bdi>' + (t.note ? ' • ' + esc(t.note) : '') + '</div>' +
            '</div>' +
            '<div class="inv-row-end">' +
              '<span class="inv-row-amt ' + (isDep ? 'txt-ok' : 'txt-danger') + '"><bdi dir="ltr">' + esc(isDep ? '+' + fmtInt(t.amount) : '\u2212' + fmtInt(t.amount)) + '</bdi></span>' +
              (!sold ? '<button type="button" class="inv-btn inv-btn-icon inv-btn-danger inv-no-print" data-inv-del-txn="' + esc(t.id) + '" aria-label="حذف تراکنش">' + svg('trash') + '</button>' : '') +
            '</div>' +
          '</div>';
        }).join('');

    return '<div class="inv-card"><h3 class="inv-card-h">سرمایه و درصد مشارکت شرکا</h3>' + cards + '</div>' +
      formHtml +
      '<div class="inv-card"><h3 class="inv-card-h">تاریخچه واریز و برداشت (' + esc(toFa(txns.length)) + ')</h3>' + listHtml + '</div>';
  }

  function payerLabel(payer) {
    if (payer === 'partner1') return pName(1) + ' (شخصی)';
    if (payer === 'partner2') return pName(2) + ' (شخصی)';
    if (payer === 'partner3') return pName(3) + ' (شخصی)';
    if (payer === 'company') return 'شرکت / صندوق دارایی';
    return 'محل فروش/دارایی (خارج از واریز شرکا)';
  }

  function renderExpensesTab(a) {
    var sold = a.status === 'sold';
    var s = a.summary || {};
    var formHtml = sold
      ? '<div class="inv-lock-banner">' + svg('lock') + '<span>دارایی فروخته‌شده قفل است. برای ثبت یا حذف هزینه ابتدا فروش را لغو کنید.</span></div>'
      : '<form class="inv-card inv-no-print" data-inv-form="exp" id="invExpForm_' + (++formSeq) + '">' +
          '<h3 class="inv-card-h">ثبت هزینه جدید برای دارایی</h3>' +
          '<div class="inv-form-grid">' +
            '<div class="inv-field"><label class="inv-label" for="invExpCat">دسته‌بندی</label>' +
              '<input type="text" class="inv-input" id="invExpCat" name="category" placeholder="تعمیر، بیمه، محضر، مالیات..."></div>' +
            '<div class="inv-field"><label class="inv-label" for="invExpAmt">مبلغ (تومان)</label>' +
              '<input type="text" inputmode="numeric" class="inv-input" id="invExpAmt" name="amount" required placeholder="مثلاً ۱۵٬۰۰۰٬۰۰۰"></div>' +
            '<div class="inv-field"><label class="inv-label" for="invExpDate">تاریخ (شمسی)</label>' +
              '<input type="text" dir="ltr" class="inv-input" id="invExpDate" name="exp_date" required value="' + esc(getTodayJalali()) + '"></div>' +
            '<div class="inv-field"><label class="inv-label" for="invExpPayer">پرداخت‌کننده</label>' +
              '<select class="inv-select" id="invExpPayer" name="payer">' +
                '<option value="partner1">' + esc(pName(1)) + ' (پرداخت شخصی — به سرمایه اضافه می‌شود)</option>' +
                '<option value="partner2">' + esc(pName(2)) + ' (پرداخت شخصی — به سرمایه اضافه می‌شود)</option>' +
                '<option value="partner3">' + esc(pName(3)) + ' (پرداخت شخصی — به سرمایه اضافه می‌شود)</option>' +
                '<option value="shared">کسر از محل فروش/دارایی (خارج از واریز شرکا)</option>' +
              '</select></div>' +
            '<div class="inv-field inv-field-full"><label class="inv-label" for="invExpDesc">شرح هزینه</label>' +
              '<input type="text" class="inv-input" id="invExpDesc" name="description" placeholder="توضیحات هزینه"></div>' +
          '</div>' +
          '<p class="inv-hint" style="margin:8px 0 0">اگر هزینه را یکی از شرکا از جیب خود پرداخت کرده، نام همان شریک را انتخاب کنید تا به سرمایه خالص او اضافه شود و دوبارشماری رخ ندهد.</p>' +
          '<div style="margin-top:10px;display:flex;justify-content:flex-end">' +
            '<button type="submit" class="inv-btn inv-btn-primary">' + svg('plus') + ' ثبت هزینه</button>' +
          '</div>' +
        '</form>';

    var exps = a.expenses || [];
    var listHtml = !exps.length
      ? '<p class="inv-hint">هنوز هزینه‌ای ثبت نشده است.</p>'
      : exps.map(function (e) {
          return '<div class="inv-row-item">' +
            '<div class="inv-row-main">' +
              '<div class="inv-row-title">' +
                '<span>' + esc(e.category || 'هزینه') + '</span>' +
                '<span class="inv-pill inv-pill-type">' + esc(payerLabel(e.payer)) + '</span>' +
              '</div>' +
              '<div class="inv-row-meta"><bdi dir="ltr">' + esc(toFa(e.exp_date)) + '</bdi>' + (e.description ? ' • ' + esc(e.description) : '') + '</div>' +
            '</div>' +
            '<div class="inv-row-end">' +
              '<span class="inv-row-amt">' + esc(fmtInt(e.amount)) + ' تومان</span>' +
              (!sold ? '<button type="button" class="inv-btn inv-btn-icon inv-btn-danger inv-no-print" data-inv-del-exp="' + esc(e.id) + '" aria-label="حذف هزینه">' + svg('trash') + '</button>' : '') +
            '</div>' +
          '</div>';
        }).join('');

    return '<div class="inv-card">' +
        '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:13px">' +
          '<span>جمع هزینه‌ها: <b>' + esc(fmtInt(s.total_expenses || 0)) + ' تومان</b></span>' +
          '<span>پرداخت شخصی شرکا: <b>' + esc(fmtInt(s.partner_expenses_total || 0)) + '</b> | صندوق دارایی: <b>' + esc(fmtInt(s.pool_expenses || 0)) + '</b></span>' +
        '</div>' +
      '</div>' +
      formHtml +
      '<div class="inv-card"><h3 class="inv-card-h">لیست هزینه‌ها (' + esc(toFa(exps.length)) + ')</h3>' + listHtml + '</div>';
  }

  function renderPhotosTab(a) {
    var sold = a.status === 'sold';
    var photos = a.photos || [];
    var uploadHtml = sold
      ? '<div class="inv-lock-banner">' + svg('lock') + '<span>دارایی فروخته‌شده قفل است. برای افزودن یا حذف عکس ابتدا فروش را لغو کنید.</span></div>'
      : '<form class="inv-card inv-no-print" data-inv-form="photo" id="invPhotoForm_' + (++formSeq) + '">' +
          '<h3 class="inv-card-h">افزودن عکس و مدارک (' + esc(toFa(photos.length)) + ' از ۱۰)</h3>' +
          '<div class="inv-form-grid">' +
            '<div class="inv-field inv-field-full"><label class="inv-label" for="invPhotoInput">انتخاب عکس (JPG، PNG یا WebP — فشرده‌سازی خودکار زیر ۸۵۰ کیلوبایت)</label>' +
              '<input type="file" class="inv-input" id="invPhotoInput" accept="image/jpeg,image/png,image/webp" multiple></div>' +
            '<div class="inv-field inv-field-full"><label class="inv-label" for="invPhotoCaption">برچسب / توضیح (اختیاری)</label>' +
              '<input type="text" class="inv-input" id="invPhotoCaption" placeholder="مثلاً نمای جلو، سند تک‌برگ، قولنامه"></div>' +
          '</div>' +
          '<div style="margin-top:10px;display:flex;justify-content:flex-end">' +
            '<button type="submit" class="inv-btn inv-btn-primary"' + (photos.length >= 10 ? ' disabled' : '') + '>' + svg('camera') + ' آپلود عکس</button>' +
          '</div>' +
        '</form>';

    var gridHtml = !photos.length
      ? '<p class="inv-hint">هنوز عکسی برای این دارایی ثبت نشده است.</p>'
      : '<div class="inv-photo-grid">' + photos.map(function (ph) {
          return '<div class="inv-photo-tile">' +
            '<img src="' + esc(ph.url) + '" alt="' + esc(ph.caption || a.title) + '" data-inv-lightbox-url="' + esc(ph.url) + '" data-inv-lightbox-cap="' + esc(ph.caption || '') + '" loading="lazy">' +
            (ph.is_cover ? '<span class="inv-photo-cover-badge">کاور</span>' : '') +
            (!sold ? '<button type="button" class="inv-photo-del-btn inv-no-print" data-inv-del-photo="' + esc(ph.id) + '" aria-label="حذف عکس">' + svg('trash') + '</button>' : '') +
          '</div>';
        }).join('') + '</div>';

    return uploadHtml + '<div class="inv-card"><h3 class="inv-card-h">گالری عکس‌ها و مدارک</h3>' + gridHtml + '</div>';
  }


  function partnerBlocksPreview(preview) {
    var html = '<div class="inv-partner-blocks">';
    for (var slot = 1; slot <= 3; slot++) {
      var i = slot - 1;
      var cap = preview.capitals[i];
      var pct = preview.total_capital > 0 ? (cap / preview.total_capital) * 100 : 0;
      var ps = preview.profit_shares[i];
      var set = preview.settlements[i];
      var pCls = ps > 0 ? 'txt-ok' : (ps < 0 ? 'txt-danger' : '');
      html += partnerBlock(pName(slot), [
        ['سهم', cap > 0 ? esc(fmtPct(pct)) : '۰٪'],
        ['سود / زیان', '<bdi dir="ltr">' + esc(fmtSigned(ps)) + '</bdi>', pCls],
        ['دریافتی نهایی', '<bdi dir="ltr">' + esc(fmtInt(set)) + '</bdi>', set < 0 ? 'txt-danger' : '']
      ]);
    }
    return html + '</div>';
  }

  function partnerBlocksSettlement(ss) {
    var html = '<div class="inv-partner-blocks">';
    for (var slot = 1; slot <= 3; slot++) {
      var i = slot - 1;
      var cap = Number((ss.capitals && ss.capitals[i]) || 0);
      var ps = Number((ss.profit_shares && ss.profit_shares[i]) || 0);
      var set = Number((ss.settlements && ss.settlements[i]) || 0);
      var pCls = ps > 0 ? 'txt-ok' : (ps < 0 ? 'txt-danger' : '');
      html += partnerBlock(pName(slot), [
        ['سرمایه', esc(fmtInt(cap))],
        ['سهم سود/زیان', '<bdi dir="ltr">' + esc(fmtSigned(ps)) + '</bdi>', pCls],
        ['دریافتی نهایی', '<bdi dir="ltr">' + esc(fmtInt(set)) + '</bdi>']
      ]);
    }
    return html + '</div>';
  }

  function renderSalePreviewHtml(preview) {
    var cls = preview.net_profit > 0 ? 'is-profit' : (preview.net_profit < 0 ? 'is-loss' : '');
    var netCls = preview.net_profit > 0 ? 'txt-ok' : (preview.net_profit < 0 ? 'txt-danger' : '');
    var rows = [1, 2, 3].map(function (slot) {
      var i = slot - 1;
      var cap = preview.capitals[i];
      var pct = preview.total_capital > 0 ? (cap / preview.total_capital) * 100 : 0;
      var ps = preview.profit_shares[i];
      var set = preview.settlements[i];
      var pCls = ps > 0 ? 'txt-ok' : (ps < 0 ? 'txt-danger' : 'txt-muted');
      var sCls = set < 0 ? 'txt-danger' : '';
      return '<tr>' +
        '<td>' + esc(pName(slot)) + '</td>' +
        '<td class="num">' + (cap > 0 ? esc(fmtPct(pct)) : '۰٪') + '</td>' +
        '<td class="num ' + pCls + '"><bdi dir="ltr">' + esc(fmtSigned(ps)) + '</bdi></td>' +
        '<td class="num ' + sCls + '"><b><bdi dir="ltr">' + esc(fmtInt(set)) + '</bdi></b></td>' +
      '</tr>';
    }).join('');

    return '<div class="sale-preview-card ' + cls + '" id="invSalePreviewCard" aria-live="polite">' +
      '<div class="sale-preview-head">' +
        '<span>پیش‌نمایش زنده سود / زیان و تسویه شرکا</span>' +
        '<b class="' + netCls + '"><bdi dir="ltr">' + esc(fmtPct(preview.roi_pct)) + '</bdi> بازده</b>' +
      '</div>' +
      '<div class="sale-preview-totals">' +
        '<div><span>خالص فروش (پس از کارمزد و هزینه صندوق)</span><b><bdi dir="ltr">' + esc(fmtInt(preview.net_proceeds)) + '</bdi> تومان</b></div>' +
        '<div><span>بهای تمام‌شده کل</span><b>' + esc(fmtInt(preview.cost_basis)) + ' تومان</b></div>' +
        '<div class="sale-net-row"><span>سود / زیان خالص کل</span><b class="' + netCls + '"><bdi dir="ltr">' + esc(fmtSigned(preview.net_profit)) + '</bdi> تومان</b></div>' +
      '</div>' +
      (preview.net_proceeds < 0 ? '<div class="inv-lock-banner" style="margin-bottom:8px">هشدار: خالص فروش منفی است و شرکا باید کسری را پوشش دهند.</div>' : '') +
      '<div class="inv-table-scroll inv-partner-table"><table class="inv-mini-table">' +
        '<thead><tr><th>شریک</th><th class="num">سهم</th><th class="num">سود / زیان</th><th class="num">دریافتی نهایی</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table></div>' +
      partnerBlocksPreview(preview) +
    '</div>';
  }

  function renderSaleTab(a) {
    var s = a.summary || {};
    if (a.status === 'sold' && s.sale_summary) {
      var ss = s.sale_summary;
      var cls = ss.net_profit > 0 ? 'is-profit' : (ss.net_profit < 0 ? 'is-loss' : '');
      var netCls = ss.net_profit > 0 ? 'txt-ok' : (ss.net_profit < 0 ? 'txt-danger' : '');
      var rows = [1, 2, 3].map(function (slot) {
        var i = slot - 1;
        var cap = Number((ss.capitals && ss.capitals[i]) || 0);
        var ps = Number((ss.profit_shares && ss.profit_shares[i]) || 0);
        var set = Number((ss.settlements && ss.settlements[i]) || 0);
        var pCls = ps > 0 ? 'txt-ok' : (ps < 0 ? 'txt-danger' : 'txt-muted');
        return '<tr>' +
          '<td>' + esc(pName(slot)) + '</td>' +
          '<td class="num">' + esc(fmtInt(cap)) + '</td>' +
          '<td class="num ' + pCls + '"><bdi dir="ltr">' + esc(fmtSigned(ps)) + '</bdi></td>' +
          '<td class="num"><b><bdi dir="ltr">' + esc(fmtInt(set)) + '</bdi></b></td>' +
        '</tr>';
      }).join('');

      return '<div class="inv-card">' +
        '<div class="inv-lock-banner">' + svg('lock') + '<span>این دارایی در تاریخ <bdi dir="ltr">' + esc(toFa(a.sale_date || '')) + '</bdi> فروخته شده و اسنپ‌شات تسویه آن قفل شده است.</span></div>' +
        '<div class="sale-preview-card ' + cls + '" style="margin-top:0">' +
          '<div class="sale-preview-head"><span>گزارش قطعی فروش و تسویه</span><b class="' + netCls + '"><bdi dir="ltr">' + esc(fmtPct(ss.roi_pct)) + '</bdi> بازده</b></div>' +
          '<div class="sale-preview-totals">' +
            '<div><span>قیمت فروش</span><b>' + esc(fmtInt(ss.sale_price)) + ' تومان</b></div>' +
            '<div><span>کارمزد / هزینه فروش</span><b>' + esc(fmtInt(ss.sale_fees)) + ' تومان</b></div>' +
            '<div><span>بهای تمام‌شده کل</span><b>' + esc(fmtInt(ss.cost_basis)) + ' تومان</b></div>' +
            '<div class="sale-net-row"><span>سود / زیان خالص</span><b class="' + netCls + '"><bdi dir="ltr">' + esc(fmtSigned(ss.net_profit)) + '</bdi> تومان</b></div>' +
            (a.buyer ? '<div><span>خریدار</span><b>' + esc(a.buyer) + '</b></div>' : '') +
            (a.sale_note ? '<div><span>توضیحات فروش</span><b>' + esc(a.sale_note) + '</b></div>' : '') +
          '</div>' +
          '<div class="inv-table-scroll inv-partner-table"><table class="inv-mini-table">' +
            '<thead><tr><th>شریک</th><th class="num">سرمایه</th><th class="num">سهم سود/زیان</th><th class="num">دریافتی نهایی</th></tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
          '</table></div>' +
          partnerBlocksSettlement(ss) +
        '</div>' +
        '<div class="inv-no-print" style="margin-top:12px;display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between">' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="copy-settlement">' + svg('copy') + ' کپی متن تسویه</button>' +
            '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="print">' + svg('printer') + ' چاپ گزارش</button>' +
          '</div>' +
          '<button type="button" class="inv-btn inv-btn-danger" data-inv-action="cancel-sale">لغو فروش و بازگشایی دارایی</button>' +
        '</div>' +
      '</div>';
    }

    if (Number(s.total_capital || 0) <= 0) {
      return '<div class="inv-card"><div class="inv-lock-banner">برای ثبت فروش، ابتدا باید حداقل یک شریک در این دارایی سرمایه (واریز) ثبت کرده باشد.</div></div>';
    }

    var initPreview = computeSalePreview(a.purchase_price || s.cost_basis || 0, 0, s.capitals || [0, 0, 0], s.pool_expenses || 0);
    return '<form class="inv-card inv-no-print" data-inv-form="sale" id="invSaleForm_' + (++formSeq) + '">' +
      '<h3 class="inv-card-h">ثبت فروش و محاسبه تسویه</h3>' +
      '<div class="inv-form-grid">' +
        '<div class="inv-field"><label class="inv-label" for="invSalePrice">قیمت فروش (تومان)</label>' +
          '<input type="text" inputmode="numeric" class="inv-input" id="invSalePrice" name="sale_price" required value="' + esc(a.purchase_price || s.cost_basis || '') + '" placeholder="مثلاً ۱٬۲۵۰٬۰۰۰٬۰۰۰"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invSaleFees">کارمزد / هزینه فروش (تومان)</label>' +
          '<input type="text" inputmode="numeric" class="inv-input" id="invSaleFees" name="sale_fees" value="0" placeholder="۰"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invSaleDate">تاریخ فروش (شمسی)</label>' +
          '<input type="text" dir="ltr" class="inv-input" id="invSaleDate" name="sale_date" required value="' + esc(getTodayJalali()) + '"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invSaleBuyer">نام خریدار (اختیاری)</label>' +
          '<input type="text" class="inv-input" id="invSaleBuyer" name="buyer" placeholder="نام خریدار"></div>' +
        '<div class="inv-field inv-field-full"><label class="inv-label" for="invSaleNote">توضیحات فروش (اختیاری)</label>' +
          '<input type="text" class="inv-input" id="invSaleNote" name="sale_note" placeholder="شماره مبایعه‌نامه یا توضیحات"></div>' +
      '</div>' +
      '<div id="invSalePreviewWrap">' + renderSalePreviewHtml(initPreview) + '</div>' +
      '<div style="margin-top:12px;display:flex;justify-content:flex-end">' +
        '<button type="submit" class="inv-btn inv-btn-primary">' + svg('trendingUp') + ' ثبت قطعی فروش و بستن دارایی</button>' +
      '</div>' +
    '</form>';
  }

  function renderDetailView() {
    var a = getActiveAsset();
    if (!a) {
      return '<div class="inv-shell"><div class="inv-card"><p>دارایی پیدا نشد.</p><button type="button" class="inv-btn" data-inv-action="back-list">بازگشت به لیست</button></div></div>';
    }
    var ti = typeInfo(a.asset_type);
    var s = a.summary || {};
    var sold = a.status === 'sold';

    var tabContent = '';
    if (st.activeTab === 'partners') tabContent = renderPartnersTab(a);
    else if (st.activeTab === 'expenses') tabContent = renderExpensesTab(a);
    else if (st.activeTab === 'photos') tabContent = renderPhotosTab(a);
    else tabContent = renderSaleTab(a);

    var asidePartnerRows = [1, 2, 3].map(function (slot) {
      var idx = slot - 1;
      var cap = Number((s.capitals && s.capitals[idx]) || 0);
      var pct = Number((s.shares_pct && s.shares_pct[idx]) || 0);
      return '<tr><td>' + esc(pName(slot)) + '</td><td class="num">' + esc(fmtInt(cap)) + '</td><td class="num">' + (cap > 0 ? esc(fmtPct(pct)) : '۰٪') + '</td></tr>';
    }).join('');

    return '<div class="inv-shell">' +
      '<div class="inv-page-header">' +
        '<div class="inv-header-start">' +
          '<button type="button" class="inv-btn inv-btn-back inv-btn-ghost" data-inv-action="back-list" aria-label="بازگشت به لیست">' + svg('back') + '<span>بازگشت</span></button>' +
          '<div class="inv-header-title-wrap">' +
            '<div class="inv-card-badges">' +
              '<span class="inv-pill inv-pill-type">' + svg(ti.icon) + ' ' + esc(ti.label) + '</span>' +
              '<span class="inv-pill inv-pill-' + esc(a.status) + '">' + esc(STATUS_LABELS[a.status] || a.status) + '</span>' +
            '</div>' +
            '<h1 class="inv-page-title">' + esc(a.title) + '</h1>' +
          '</div>' +
        '</div>' +
        '<div class="inv-header-actions">' +
          '<button type="button" class="inv-btn inv-btn-ghost inv-btn-icon" data-inv-action="print" aria-label="چاپ">' + svg('printer') + '</button>' +
          (!sold ? '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="open-edit">' + svg('edit') + ' ویرایش</button>' : '') +
          (!sold ? '<button type="button" class="inv-btn inv-btn-danger inv-btn-icon" data-inv-action="delete-asset" aria-label="حذف دارایی">' + svg('trash') + '</button>' : '') +
        '</div>' +
      '</div>' +

      '<div class="inv-card">' +
        '<div class="inv-hero-stats">' +
          '<div class="inv-hero-stat"><span>قیمت خرید</span><b>' + (a.purchase_price != null ? esc(fmtInt(a.purchase_price)) + ' تومان' : '—') + '</b></div>' +
          '<div class="inv-hero-stat"><span>جمع هزینه‌ها</span><b>' + esc(fmtInt(s.total_expenses || 0)) + ' تومان</b></div>' +
          '<div class="inv-hero-stat"><span>بهای تمام‌شده کل</span><b>' + esc(fmtInt(s.cost_basis || 0)) + ' تومان</b></div>' +
          '<div class="inv-hero-stat"><span>' + (sold ? 'سود / زیان خالص' : 'کل سرمایه شرکا') + '</span><b>' + (sold ? renderProfitCell(a) : esc(fmtInt(s.total_capital || 0)) + ' تومان') + '</b></div>' +
        '</div>' +
      '</div>' +

      '<div class="inv-detail-layout">' +
        '<div class="inv-detail-main">' +
          '<div class="inv-tablist" role="tablist" aria-label="بخش‌های دارایی">' +
            '<button type="button" role="tab" class="inv-tab-btn" aria-selected="' + (st.activeTab === 'partners') + '" data-inv-tab="partners">' + svg('users') + ' شرکا و مالی <span class="inv-tab-count">' + esc(toFa((a.txns || []).length)) + '</span></button>' +
            '<button type="button" role="tab" class="inv-tab-btn" aria-selected="' + (st.activeTab === 'expenses') + '" data-inv-tab="expenses">' + svg('receipt') + ' هزینه‌ها <span class="inv-tab-count">' + esc(toFa((a.expenses || []).length)) + '</span></button>' +
            '<button type="button" role="tab" class="inv-tab-btn" aria-selected="' + (st.activeTab === 'photos') + '" data-inv-tab="photos">' + svg('camera') + ' عکس‌ها <span class="inv-tab-count">' + esc(toFa((a.photos || []).length)) + '</span></button>' +
            '<button type="button" role="tab" class="inv-tab-btn" aria-selected="' + (st.activeTab === 'sale') + '" data-inv-tab="sale">' + svg('trendingUp') + ' فروش و تسویه</button>' +
          '</div>' +
          tabContent +
        '</div>' +

        '<aside class="inv-detail-aside">' +
          '<div class="inv-card">' +
            '<h3 class="inv-card-h">خلاصه مالکیت شرکا</h3>' +
            '<table class="inv-mini-table"><thead><tr><th>شریک</th><th class="num">سرمایه خالص</th><th class="num">سهم</th></tr></thead><tbody>' + asidePartnerRows + '</tbody></table>' +
          '</div>' +
          '<div class="inv-card">' +
            '<h3 class="inv-card-h">مشخصات دارایی</h3>' +
            renderSpecsHtml(a) +
          '</div>' +
        '</aside>' +
      '</div>' +
    '</div>';
  }

  // ---------------------------------------------------------------------------
  // Rendering: Modals & Lightbox
  // ---------------------------------------------------------------------------
  function renderDynamicSpecInputs(assetType, meta) {
    var m = meta || {};
    var html = '';
    if (assetType === 'car') {
      html = '<div class="inv-form-grid">' +
        '<div class="inv-field"><label class="inv-label" for="invMetaBrand">برند</label><input class="inv-input" id="invMetaBrand" name="meta_brand" value="' + esc(m.brand || '') + '" placeholder="پژو، تویوتا، بنز..."></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaModel">مدل / تیپ</label><input class="inv-input" id="invMetaModel" name="meta_model" value="' + esc(m.model || '') + '" placeholder="۲۰۷ پانوراما اتومات"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaYear">سال ساخت</label><input class="inv-input" inputmode="numeric" id="invMetaYear" name="meta_year" value="' + esc(m.year != null ? m.year : '') + '" placeholder="1402"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaMileage">کارکرد (کیلومتر)</label><input class="inv-input" inputmode="numeric" id="invMetaMileage" name="meta_mileage" value="' + esc(m.mileage != null ? m.mileage : '') + '" placeholder="42000"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaColor">رنگ</label><input class="inv-input" id="invMetaColor" name="meta_color" value="' + esc(m.color || '') + '" placeholder="سفید"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaPlate">شماره پلاک</label><input class="inv-input" dir="ltr" id="invMetaPlate" name="meta_plate" value="' + esc(m.plate || '') + '" placeholder="12-345-A-67"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaGearbox">گیربکس</label><input class="inv-input" id="invMetaGearbox" name="meta_gearbox" value="' + esc(m.gearbox || '') + '" placeholder="اتوماتیک / دنده‌ای"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaFuel">سوخت</label><input class="inv-input" id="invMetaFuel" name="meta_fuel" value="' + esc(m.fuel || '') + '" placeholder="بنزین / هیبرید"></div>' +
      '</div>';
    } else if (assetType === 'land') {
      html = '<div class="inv-form-grid">' +
        '<div class="inv-field"><label class="inv-label" for="invMetaArea">متراژ (مترمربع)</label><input class="inv-input" inputmode="decimal" id="invMetaArea" name="meta_area_sqm" value="' + esc(m.area_sqm != null ? m.area_sqm : '') + '" placeholder="500"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaLocation">موقعیت / آدرس</label><input class="inv-input" id="invMetaLocation" name="meta_location" value="' + esc(m.location || '') + '" placeholder="شهرک صنعتی / منطقه..."></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaUsage">کاربری</label><input class="inv-input" id="invMetaUsage" name="meta_usage_type" value="' + esc(m.usage_type || '') + '" placeholder="مسکونی / صنعتی / تجاری"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaDeed">وضعیت سند</label><input class="inv-input" id="invMetaDeed" name="meta_deed_status" value="' + esc(m.deed_status || '') + '" placeholder="تک‌برگ / قولنامه‌ای"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaRegistry">پلاک ثبتی</label><input class="inv-input" id="invMetaRegistry" name="meta_registry_no" value="' + esc(m.registry_no || '') + '"></div>' +
        '<div class="inv-field"><label class="inv-label" for="invMetaDim">ابعاد</label><input class="inv-input" id="invMetaDim" name="meta_dimensions" value="' + esc(m.dimensions || '') + '" placeholder="20x25"></div>' +
      '</div>';
    } else {
      html = '<div class="inv-form-grid">' +
        '<div class="inv-field inv-field-full"><label class="inv-label" for="invMetaCustomType">عنوان نوع دارایی دلخواه</label>' +
          '<input class="inv-input" id="invMetaCustomType" name="meta_custom_type_label" value="' + esc(m.custom_type_label || '') + '" placeholder="مثلاً مغازه، دستگاه CNC، طلا..."></div>' +
      '</div>';
    }

    var cfs = Array.isArray(m.custom_fields) ? m.custom_fields : [];
    var cfRows = cfs.map(function (cf) {
      return '<div class="inv-cf-row">' +
        '<input type="text" class="inv-input" data-cf-k value="' + esc(cf.label || '') + '" placeholder="نام مشخصه">' +
        '<input type="text" class="inv-input" data-cf-v value="' + esc(cf.value || '') + '" placeholder="مقدار">' +
        '<button type="button" class="inv-btn inv-btn-icon inv-btn-danger" data-inv-remove-cf aria-label="حذف مشخصه">' + svg('close') + '</button>' +
      '</div>';
    }).join('');

    return html +
      '<div class="inv-section-sep"><span>مشخصات سفارشی اضافه (اختیاری)</span><button type="button" class="inv-btn inv-btn-ghost inv-btn-sm" data-inv-action="add-cf">' + svg('plus') + ' افزودن مشخصه</button></div>' +
      '<div id="invCustomFieldsWrap">' + cfRows + '</div>';
  }

  function renderModalOverlay() {
    var existing = document.getElementById('invModalHost');
    if (existing) existing.remove();
    if (!st.modal) return;

    var host = document.createElement('div');
    host.id = 'invModalHost';
    host.className = 'inv-modal-backdrop';

    if (st.modal.kind === 'confirm') {
      host.innerHTML = '<div class="inv-modal" role="dialog" aria-modal="true" style="max-width:440px">' +
        '<div class="inv-modal-head"><h2>' + esc(st.modal.title) + '</h2><button type="button" class="inv-btn inv-btn-icon inv-btn-ghost" data-inv-action="close-modal" aria-label="بستن">' + svg('close') + '</button></div>' +
        '<div class="inv-modal-body"><p style="margin:0;font-size:14px;line-height:1.7">' + esc(st.modal.message) + '</p></div>' +
        '<div class="inv-modal-foot">' +
          '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="close-modal">انصراف</button>' +
          '<button type="button" class="inv-btn ' + (st.modal.danger ? 'inv-btn-danger' : 'inv-btn-primary') + '" data-inv-action="confirm-ok">' + esc(st.modal.confirmLabel || 'تایید') + '</button>' +
        '</div>' +
      '</div>';
      document.body.appendChild(host);
      return;
    }

    var edit = st.modal.editAsset || null;
    var chosenType = st.modal.assetType || (edit ? edit.asset_type : 'car');
    var pickerHtml = ASSET_TYPES.map(function (t) {
      return '<button type="button" role="radio" aria-checked="' + (chosenType === t.id) + '" class="inv-type-opt" data-inv-pick-type="' + esc(t.id) + '">' + svg(t.icon) + '<span>' + esc(t.label) + '</span></button>';
    }).join('');

    var contribHtml = edit ? '' : (
      '<div class="inv-section-sep"><span>آورده اولیه شرکا (اختیاری — ۱، ۲ یا ۳ شریک)</span></div>' +
      '<p class="inv-hint" style="margin:0 0 8px">مبلغ واقعی هر شریک را به تومان وارد کنید. شریکی که مشارکت ندارد را خالی بگذارید.</p>' +
      [1, 2, 3].map(function (slot) {
        return '<div class="inv-contrib-row">' +
          '<label class="inv-label" for="invContrib' + slot + '">' + esc(pName(slot)) + '</label>' +
          '<input type="text" inputmode="numeric" class="inv-input" id="invContrib' + slot + '" data-inv-contrib="' + slot + '" placeholder="۰">' +
          '<span class="inv-contrib-pct" id="invContribPct' + slot + '">۰٪</span>' +
        '</div>';
      }).join('') +
      '<div class="inv-contrib-summary" id="invContribSummary"><span>جمع آورده شرکا</span><b>۰ تومان</b></div>'
    );

    host.innerHTML = '<form class="inv-modal" data-inv-form="asset" id="invAssetForm_' + (++formSeq) + '" role="dialog" aria-modal="true">' +
      '<div class="inv-modal-head">' +
        '<h2>' + (edit ? 'ویرایش دارایی' : 'ثبت دارایی سرمایه‌گذاری جدید') + '</h2>' +
        '<button type="button" class="inv-btn inv-btn-icon inv-btn-ghost" data-inv-action="close-modal" aria-label="بستن">' + svg('close') + '</button>' +
      '</div>' +
      '<div class="inv-modal-body">' +
        '<div class="inv-type-picker" role="radiogroup" aria-label="نوع دارایی">' + pickerHtml + '</div>' +
        '<input type="hidden" name="asset_type" id="invFormType" value="' + esc(chosenType) + '">' +
        '<div class="inv-form-grid">' +
          '<div class="inv-field inv-field-full"><label class="inv-label" for="invFormTitle">عنوان دارایی *</label>' +
            '<input type="text" class="inv-input" id="invFormTitle" name="title" required value="' + esc(edit ? edit.title : '') + '" placeholder="مثلاً پژو ۲۰۷ پانوراما ۱۴۰۲ یا زمین ۵۰۰ متری"></div>' +
          '<div class="inv-field"><label class="inv-label" for="invFormPrice">قیمت خرید (تومان)</label>' +
            '<input type="text" inputmode="numeric" class="inv-input" id="invFormPrice" name="purchase_price" value="' + esc(edit && edit.purchase_price != null ? edit.purchase_price : '') + '" placeholder="مثلاً ۱٬۰۰۰٬۰۰۰٬۰۰۰"></div>' +
          '<div class="inv-field"><label class="inv-label" for="invFormDate">تاریخ خرید (شمسی)</label>' +
            '<input type="text" dir="ltr" class="inv-input" id="invFormDate" name="purchase_date" value="' + esc(edit && edit.purchase_date ? edit.purchase_date : getTodayJalali()) + '"></div>' +
          '<div class="inv-field"><label class="inv-label" for="invFormSeller">فروشنده (اختیاری)</label>' +
            '<input type="text" class="inv-input" id="invFormSeller" name="seller" value="' + esc(edit ? (edit.seller || '') : '') + '"></div>' +
          (edit ? '<div class="inv-field"><label class="inv-label" for="invFormStatus">وضعیت</label>' +
            '<select class="inv-select" id="invFormStatus" name="status">' +
              '<option value="active"' + (edit.status === 'active' ? ' selected' : '') + '>فعال</option>' +
              '<option value="archived"' + (edit.status === 'archived' ? ' selected' : '') + '>آرشیو</option>' +
            '</select></div>' : '') +
          '<div class="inv-field inv-field-full"><label class="inv-label" for="invFormNote">یادداشت (اختیاری)</label>' +
            '<textarea class="inv-textarea" id="invFormNote" name="note">' + esc(edit ? (edit.note || '') : '') + '</textarea></div>' +
        '</div>' +
        '<div class="inv-section-sep"><span>مشخصات اختصاصی ' + esc(typeInfo(chosenType).label) + '</span></div>' +
        '<div id="invDynamicSpecs">' + renderDynamicSpecInputs(chosenType, edit ? edit.meta : {}) + '</div>' +
        contribHtml +
      '</div>' +
      '<div class="inv-modal-foot">' +
        '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="close-modal">انصراف</button>' +
        '<button type="submit" class="inv-btn inv-btn-primary">' + (edit ? 'ذخیره تغییرات' : 'ذخیره دارایی') + '</button>' +
      '</div>' +
    '</form>';

    document.body.appendChild(host);
    updateContribSummary();
  }

  function renderLightboxOverlay() {
    var existing = document.getElementById('invLightboxHost');
    if (existing) existing.remove();
    if (!st.lightbox) return;
    var host = document.createElement('div');
    host.id = 'invLightboxHost';
    host.className = 'inv-lightbox';
    host.innerHTML = '<button type="button" class="inv-btn inv-btn-ghost" data-inv-action="close-lightbox" style="align-self:flex-end">' + svg('close') + ' بستن</button>' +
      '<img src="' + esc(st.lightbox.url) + '" alt="' + esc(st.lightbox.caption || 'عکس دارایی') + '">' +
      (st.lightbox.caption ? '<div class="inv-lightbox-cap">' + esc(st.lightbox.caption) + '</div>' : '');
    document.body.appendChild(host);
  }

  function renderView() {
    if (!st.open) return;
    var app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = st.view === 'detail' ? renderDetailView() : renderListView();
    renderModalOverlay();
    renderLightboxOverlay();
    ensureHomeCard();
  }

  // ---------------------------------------------------------------------------
  // Live Form Helpers (Contributions & Sale Preview)
  // ---------------------------------------------------------------------------
  function updateContribSummary() {
    var sumEl = document.getElementById('invContribSummary');
    if (!sumEl) return;
    var vals = [1, 2, 3].map(function (slot) {
      var inp = document.getElementById('invContrib' + slot);
      var n = parseAmountInput(inp ? inp.value : '');
      return Number.isFinite(n) && n > 0 ? n : 0;
    });
    var total = vals[0] + vals[1] + vals[2];
    [1, 2, 3].forEach(function (slot, i) {
      var pctEl = document.getElementById('invContribPct' + slot);
      if (pctEl) pctEl.textContent = total > 0 ? fmtPct((vals[i] / total) * 100) : '۰٪';
    });
    var priceInp = document.getElementById('invFormPrice');
    var price = parseAmountInput(priceInp ? priceInp.value : '');
    sumEl.classList.remove('is-match', 'is-warn');
    var label = 'جمع آورده شرکا: ' + fmtInt(total) + ' تومان';
    if (Number.isFinite(price) && price > 0 && total > 0) {
      if (total === price) { sumEl.classList.add('is-match'); label += ' (برابر قیمت خرید)'; }
      else { sumEl.classList.add('is-warn'); label += ' (اختلاف با قیمت خرید: ' + fmtSigned(total - price) + ')'; }
    }
    sumEl.innerHTML = '<span>' + esc(label) + '</span><b>' + esc(fmtInt(total)) + ' تومان</b>';
  }

  function updateSalePreviewLive() {
    var wrap = document.getElementById('invSalePreviewWrap');
    var a = getActiveAsset();
    if (!wrap || !a) return;
    var sp = parseAmountInput((document.getElementById('invSalePrice') || {}).value);
    var sf = parseAmountInput((document.getElementById('invSaleFees') || {}).value);
    if (!Number.isFinite(sp)) sp = 0;
    if (!Number.isFinite(sf)) sf = 0;
    var s = a.summary || {};
    var preview = computeSalePreview(sp, sf, s.capitals || [0, 0, 0], s.pool_expenses || 0);
    wrap.innerHTML = renderSalePreviewHtml(preview);
  }

  function updateTxnWarningLive() {
    var warnEl = document.getElementById('invTxnWarn');
    var a = getActiveAsset();
    if (!warnEl || !a) return;
    var kind = (document.getElementById('invTxnKind') || {}).value;
    var slot = Number((document.getElementById('invTxnSlot') || {}).value || 1);
    var amt = parseAmountInput((document.getElementById('invTxnAmt') || {}).value);
    var cap = Number((a.summary && a.summary.capitals && a.summary.capitals[slot - 1]) || 0);
    if (kind === 'withdrawal' && Number.isFinite(amt) && amt > 0) {
      if (amt > cap) {
        warnEl.textContent = 'مبلغ برداشت از مانده سرمایه شریک (' + fmtInt(cap) + ' تومان) بیشتر است.';
      } else if (amt === cap && cap > 0) {
        warnEl.textContent = 'هشدار: با برداشت کل سرمایه، سهم این شریک از سود/زیان این دارایی به ۰٪ می‌رسد.';
      } else {
        warnEl.textContent = 'مانده سرمایه پس از برداشت: ' + fmtInt(cap - amt) + ' تومان';
      }
    } else {
      warnEl.textContent = '';
    }
  }

  // ---------------------------------------------------------------------------
  // Navigation & Home Card Injection
  // ---------------------------------------------------------------------------
  function openList(pushHash) {
    st.open = true;
    st.view = 'list';
    st.activeId = null;
    if (pushHash !== false && location.hash !== '#investments') {
      try { history.pushState(null, '', '#investments'); } catch (e) { location.hash = '#investments'; }
    }
    renderView();
    if (!st.loadedOnce) refreshAll(false);
  }

  function openDetail(assetId, pushHash) {
    st.open = true;
    st.view = 'detail';
    st.activeId = assetId;
    st.activeTab = 'partners';
    var targetHash = '#investment/' + encodeURIComponent(assetId);
    if (pushHash !== false && location.hash !== targetHash) {
      try { history.pushState(null, '', targetHash); } catch (e) { location.hash = targetHash; }
    }
    renderView();
    if (!st.loadedOnce) refreshAll(false);
  }

  function exitToHome() {
    st.open = false;
    syncSectionChrome();
    st.modal = null;
    st.lightbox = null;
    renderModalOverlay();
    renderLightboxOverlay();
    if (location.hash.indexOf('#investment') === 0) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    }
    var homeBtn = document.querySelector('#bottomNav button[data-ui-args*="home"], #bottomNav button:first-child');
    if (homeBtn) homeBtn.click();
    else if (typeof window.go === 'function') window.go('home');
  }

  function syncFromHash() {
    var h = location.hash || '';
    if (h === '#investments') {
      openList(false);
    } else if (h.indexOf('#investment/') === 0) {
      var id = decodeURIComponent(h.slice('#investment/'.length));
      if (id) openDetail(id, false);
    } else if (st.open) {
      st.open = false;
      st.modal = null;
      st.lightbox = null;
      renderModalOverlay();
      renderLightboxOverlay();
    }
  }

  function updateHomeCardSubtitle() {
    // The floating entry shows no amounts or counts.
  }

  function isAuthScreen() {
    return !!document.querySelector('#pinAuthForm, #authUsername, #loginProgressBar');
  }

  function overlayOpen() {
    if (document.body.classList.contains('modal-open')) return true;
    var roots = ['#modalRoot', '#jpModalRoot', '#confirmRoot'];
    for (var i = 0; i < roots.length; i++) {
      var r = document.querySelector(roots[i]);
      if (r && r.innerHTML.trim()) return true;
    }
    if (document.querySelector('.inv-modal-backdrop, .inv-lightbox')) return true;
    var toast = document.getElementById('toast');
    if (toast && toast.style.display && toast.style.display !== 'none') return true;
    return false;
  }

  function syncSectionChrome() {
    var open = !!(st.open && document.querySelector('#app .inv-shell') && !isAuthScreen());
    if (document.documentElement.classList) document.documentElement.classList.toggle('inv-section-open', open);
    if (document.body && document.body.classList) document.body.classList.toggle('inv-section-open', open);
  }

  function ensureHomeCard() {
    syncSectionChrome();
    var entries = Array.prototype.slice.call(document.querySelectorAll('[data-inv-entry="1"]'));
    var home = !st.open && !isAuthScreen() && !!document.querySelector('#app .home-tools-grid');
    var kept = null;
    for (var i = 0; i < entries.length; i++) {
      var el = entries[i];
      if (home && !kept && el.parentNode === document.body && el.classList.contains('inv-fab')) kept = el;
      else el.remove();
    }
    if (document.body.classList) document.body.classList.toggle('inv-home-entry', home);
    if (!home) return;
    if (!kept) {
      kept = document.createElement('button');
      kept.type = 'button';
      kept.className = 'inv-fab';
      kept.setAttribute('data-inv-entry', '1');
      kept.setAttribute('aria-label', 'سرمایه‌گذاری');
      kept.innerHTML = '<span class="inv-fab-ic" aria-hidden="true">' + svg('trendingUp') + '</span><span>سرمایه‌گذاری</span>';
      document.body.appendChild(kept);
    }
    var hide = overlayOpen();
    if (kept.hidden !== hide) kept.hidden = hide;
    if (!st.loadedOnce && !st._prefetched) {
      st._prefetched = true;
      refreshAll(true);
    }
  }

  // ---------------------------------------------------------------------------
  // Event Delegation (Click, Input, Change, Submit, Keydown)
  // ---------------------------------------------------------------------------
  document.addEventListener('click', function (e) {
    var target = e.target;
    if (!target || !target.closest) return;

    // Clicking any #bottomNav button exits the investment module cleanly
    var navBtn = target.closest('#bottomNav button');
    if (navBtn && st.open) {
      st.open = false;
      st.modal = null;
      st.lightbox = null;
      renderModalOverlay();
      renderLightboxOverlay();
      if (location.hash.indexOf('#investment') === 0) {
        try { history.replaceState(null, '', location.pathname + location.search); } catch (err) {}
      }
      return;
    }

    // Home card entry
    var entry = target.closest('[data-inv-entry="1"]');
    if (entry) {
      e.preventDefault();
      openList(true);
      return;
    }

    if (!st.open) return;

    // Lightbox open / close
    var lbImg = target.closest('[data-inv-lightbox-url]');
    if (lbImg) {
      st.lightbox = { url: lbImg.getAttribute('data-inv-lightbox-url'), caption: lbImg.getAttribute('data-inv-lightbox-cap') || '' };
      renderLightboxOverlay();
      return;
    }

    // Filter type pills
    var typePill = target.closest('[data-inv-filter-type]');
    if (typePill) {
      st.filters.type = typePill.getAttribute('data-inv-filter-type') || 'all';
      renderView();
      return;
    }

    // Open asset detail
    var openEl = target.closest('[data-inv-open]');
    if (openEl) {
      openDetail(openEl.getAttribute('data-inv-open'), true);
      return;
    }

    // Tabs
    var tabBtn = target.closest('[data-inv-tab]');
    if (tabBtn) {
      st.activeTab = tabBtn.getAttribute('data-inv-tab') || 'partners';
      renderView();
      return;
    }

    // Type picker inside modal
    var pickType = target.closest('[data-inv-pick-type]');
    if (pickType && st.modal && st.modal.kind === 'asset-form') {
      var nt = pickType.getAttribute('data-inv-pick-type');
      st.modal.assetType = nt;
      var formType = document.getElementById('invFormType');
      if (formType) formType.value = nt;
      var opts = document.querySelectorAll('[data-inv-pick-type]');
      for (var i = 0; i < opts.length; i++) opts[i].setAttribute('aria-checked', String(opts[i].getAttribute('data-inv-pick-type') === nt));
      var dyn = document.getElementById('invDynamicSpecs');
      if (dyn) dyn.innerHTML = renderDynamicSpecInputs(nt, {});
      return;
    }

    // Remove custom field row
    var remCf = target.closest('[data-inv-remove-cf]');
    if (remCf) {
      var row = remCf.closest('.inv-cf-row');
      if (row) row.remove();
      return;
    }

    // Delete transaction
    var delTxn = target.closest('[data-inv-del-txn]');
    if (delTxn) {
      var txnId = delTxn.getAttribute('data-inv-del-txn');
      var assetT = getActiveAsset();
      if (!assetT) return;
      st.modal = {
        kind: 'confirm',
        title: 'حذف تراکنش شریک',
        message: 'آیا از حذف این تراکنش مطمئن هستید؟ درصد مشارکت شرکا دوباره محاسبه می‌شود.',
        confirmLabel: 'حذف تراکنش',
        danger: true,
        onConfirm: async function () {
          var res = await api('/api/investments/' + encodeURIComponent(assetT.id) + '/txns/' + encodeURIComponent(txnId), { method: 'DELETE' });
          upsertAsset(res.asset);
          notify('تراکنش حذف شد', 'ok');
        }
      };
      renderModalOverlay();
      return;
    }

    // Delete expense
    var delExp = target.closest('[data-inv-del-exp]');
    if (delExp) {
      var expId = delExp.getAttribute('data-inv-del-exp');
      var assetE = getActiveAsset();
      if (!assetE) return;
      st.modal = {
        kind: 'confirm',
        title: 'حذف هزینه',
        message: 'آیا از حذف این هزینه مطمئن هستید؟',
        confirmLabel: 'حذف هزینه',
        danger: true,
        onConfirm: async function () {
          var res = await api('/api/investments/' + encodeURIComponent(assetE.id) + '/expenses/' + encodeURIComponent(expId), { method: 'DELETE' });
          upsertAsset(res.asset);
          notify('هزینه حذف شد', 'ok');
        }
      };
      renderModalOverlay();
      return;
    }

    // Delete photo
    var delPh = target.closest('[data-inv-del-photo]');
    if (delPh) {
      var phId = delPh.getAttribute('data-inv-del-photo');
      var assetP = getActiveAsset();
      if (!assetP) return;
      st.modal = {
        kind: 'confirm',
        title: 'حذف عکس',
        message: 'آیا از حذف این عکس مطمئن هستید؟',
        confirmLabel: 'حذف عکس',
        danger: true,
        onConfirm: async function () {
          await api('/api/investments/photos/' + encodeURIComponent(phId), { method: 'DELETE' });
          var fresh = await api('/api/investments/' + encodeURIComponent(assetP.id));
          upsertAsset(fresh.asset);
          notify('عکس حذف شد', 'ok');
        }
      };
      renderModalOverlay();
      return;
    }

    // Named actions
    var actEl = target.closest('[data-inv-action]');
    if (!actEl) return;
    var act = actEl.getAttribute('data-inv-action');
    if (act === 'exit-home') { exitToHome(); }
    else if (act === 'back-list') { openList(true); }
    else if (act === 'clear-filters') { st.filters = { q: '', type: 'all', status: 'all', partner: 'all' }; renderView(); }
    else if (act === 'open-create') { st.modal = { kind: 'asset-form', editAsset: null, assetType: 'car' }; renderModalOverlay(); }
    else if (act === 'open-edit') {
      var ea = getActiveAsset();
      if (ea && ea.status !== 'sold') { st.modal = { kind: 'asset-form', editAsset: ea, assetType: ea.asset_type }; renderModalOverlay(); }
    }
    else if (act === 'close-modal') { st.modal = null; renderModalOverlay(); }
    else if (act === 'close-lightbox') { st.lightbox = null; renderLightboxOverlay(); }
    else if (act === 'print') { window.print(); }
    else if (act === 'add-cf') {
      var wrap = document.getElementById('invCustomFieldsWrap');
      if (wrap && wrap.children.length < 10) {
        var r = document.createElement('div');
        r.className = 'inv-cf-row';
        r.innerHTML = '<input type="text" class="inv-input" data-cf-k placeholder="نام مشخصه"><input type="text" class="inv-input" data-cf-v placeholder="مقدار"><button type="button" class="inv-btn inv-btn-icon inv-btn-danger" data-inv-remove-cf aria-label="حذف مشخصه">' + svg('close') + '</button>';
        wrap.appendChild(r);
      }
    }
    else if (act === 'delete-asset') {
      var da = getActiveAsset();
      if (!da) return;
      st.modal = {
        kind: 'confirm',
        title: 'حذف دارایی',
        message: 'آیا از حذف «' + da.title + '» مطمئن هستید؟',
        confirmLabel: 'حذف دارایی',
        danger: true,
        onConfirm: async function () {
          await api('/api/investments/' + encodeURIComponent(da.id), { method: 'DELETE' });
          st.assets = st.assets.filter(function (x) { return x.id !== da.id; });
          recomputeDashboardLocal();
          notify('دارایی حذف شد', 'ok');
          openList(true);
        }
      };
      renderModalOverlay();
    }
    else if (act === 'cancel-sale') {
      var ca = getActiveAsset();
      if (!ca) return;
      st.modal = {
        kind: 'confirm',
        title: 'لغو فروش و بازگشایی دارایی',
        message: 'با لغو فروش، وضعیت دارایی به «فعال» برمی‌گردد و قفل ویرایش هزینه‌ها و تراکنش‌ها باز می‌شود. ادامه می‌دهید؟',
        confirmLabel: 'لغو فروش',
        danger: true,
        onConfirm: async function () {
          var res = await api('/api/investments/' + encodeURIComponent(ca.id) + '/cancel-sale', { method: 'POST', body: {} });
          upsertAsset(res.asset);
          notify('فروش لغو شد و دارایی به حالت فعال برگشت', 'ok');
        }
      };
      renderModalOverlay();
    }
    else if (act === 'copy-settlement') {
      var sa = getActiveAsset();
      if (!sa || !sa.summary || !sa.summary.sale_summary) return;
      var ss = sa.summary.sale_summary;
      var lines = [
        'گزارش تسویه فروش: ' + sa.title,
        'تاریخ فروش: ' + (sa.sale_date || '-'),
        'قیمت فروش: ' + fmtInt(ss.sale_price) + ' تومان',
        'بهای تمام‌شده: ' + fmtInt(ss.cost_basis) + ' تومان',
        'سود/زیان خالص: ' + fmtSigned(ss.net_profit) + ' تومان (' + fmtPct(ss.roi_pct) + ')'
      ];
      [1, 2, 3].forEach(function (slot, i) {
        if (ss.capitals[i] > 0) {
          lines.push(pName(slot) + ': سرمایه ' + fmtInt(ss.capitals[i]) + ' | سود/زیان ' + fmtSigned(ss.profit_shares[i]) + ' | دریافتی نهایی ' + fmtInt(ss.settlements[i]) + ' تومان');
        }
      });
      var text = lines.join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { notify('متن تسویه کپی شد', 'ok'); }, function () { notify('امکان کپی خودکار نبود', 'error'); });
      } else {
        notify('متن تسویه آماده است', 'info');
      }
    }
    else if (act === 'confirm-ok') {
      if (!st.modal || st.modal.kind !== 'confirm') return;
      var fn = st.modal.onConfirm;
      actEl.disabled = true;
      (async function () {
        try {
          if (typeof fn === 'function') await fn();
          st.modal = null;
          renderView();
        } catch (err) {
          notify(err.message || 'خطا در انجام عملیات', 'error');
        } finally {
          actEl.disabled = false;
        }
      })();
    }
  }, true);

  document.addEventListener('input', function (e) {
    if (!st.open) return;
    var t = e.target;
    if (!t) return;
    if (t.id === 'invSearchInput') {
      st.filters.q = t.value;
      var pos = t.selectionStart;
      renderView();
      var fresh = document.getElementById('invSearchInput');
      if (fresh) { fresh.focus(); try { fresh.setSelectionRange(pos, pos); } catch (err) {} }
    } else if (t.hasAttribute('data-inv-contrib') || t.id === 'invFormPrice') {
      updateContribSummary();
    } else if (t.id === 'invSalePrice' || t.id === 'invSaleFees') {
      updateSalePreviewLive();
    } else if (t.id === 'invTxnAmt') {
      updateTxnWarningLive();
    }
  });

  document.addEventListener('change', function (e) {
    if (!st.open) return;
    var t = e.target;
    if (!t) return;
    if (t.id === 'invFilterStatus') { st.filters.status = t.value; renderView(); }
    else if (t.id === 'invFilterPartner') { st.filters.partner = t.value; renderView(); }
    else if (t.id === 'invTxnKind' || t.id === 'invTxnSlot') { updateTxnWarningLive(); }
  });

  document.addEventListener('keydown', function (e) {
    if (!st.open) return;
    if (e.key === 'Escape') {
      if (st.lightbox) { st.lightbox = null; renderLightboxOverlay(); return; }
      if (st.modal) { st.modal = null; renderModalOverlay(); return; }
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.hasAttribute('data-inv-open')) {
      e.preventDefault();
      openDetail(e.target.getAttribute('data-inv-open'), true);
    }
  });

  // ---------------------------------------------------------------------------
  // Form Submissions (Always locked & released in try/finally)
  // ---------------------------------------------------------------------------
  document.addEventListener('submit', function (e) {
    if (!st.open) return;
    var form = e.target;
    if (!form) return;
    var fKind = form.getAttribute('data-inv-form');
    if (!fKind) return;

    // 1. Create / Edit Asset
    if (fKind === 'asset') {
      e.preventDefault();
      var btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      (async function () {
        try {
          var fd = new FormData(form);
          var assetType = String(fd.get('asset_type') || 'other');
          var meta = {};
          ['brand', 'model', 'year', 'mileage', 'color', 'plate', 'gearbox', 'fuel', 'area_sqm', 'location', 'usage_type', 'deed_status', 'registry_no', 'dimensions', 'custom_type_label'].forEach(function (k) {
            var v = fd.get('meta_' + k);
            if (v !== null && String(v).trim() !== '') meta[k] = String(v).trim();
          });
          var cfRows = form.querySelectorAll('.inv-cf-row');
          var cfs = [];
          for (var i = 0; i < cfRows.length; i++) {
            var lk = (cfRows[i].querySelector('[data-cf-k]') || {}).value || '';
            var lv = (cfRows[i].querySelector('[data-cf-v]') || {}).value || '';
            if (lk.trim() || lv.trim()) cfs.push({ label: lk.trim(), value: lv.trim() });
          }
          if (cfs.length) meta.custom_fields = cfs;

          var rawPrice = String(fd.get('purchase_price') || '').trim();
          var purchasePrice = rawPrice === '' ? null : parseAmountInput(rawPrice);
          if (rawPrice !== '' && !Number.isFinite(purchasePrice)) throw new Error('قیمت خرید معتبر نیست');

          var payload = {
            title: String(fd.get('title') || '').trim(),
            asset_type: assetType,
            purchase_price: purchasePrice,
            purchase_date: toEn(String(fd.get('purchase_date') || '').trim()) || null,
            seller: String(fd.get('seller') || '').trim(),
            note: String(fd.get('note') || '').trim(),
            meta: meta
          };

          var edit = st.modal && st.modal.editAsset;
          if (edit) {
            payload.status = String(fd.get('status') || edit.status);
            var upd = await api('/api/investments/' + encodeURIComponent(edit.id), { method: 'PUT', body: payload });
            upsertAsset(upd.asset);
            st.modal = null;
            notify('تغییرات دارایی ذخیره شد', 'ok');
            renderView();
          } else {
            var contribs = [];
            var pDate = payload.purchase_date || getTodayJalali();
            [1, 2, 3].forEach(function (slot) {
              var inp = document.getElementById('invContrib' + slot);
              var raw = inp ? inp.value.trim() : '';
              if (!raw) return;
              var amt = parseAmountInput(raw);
              if (!Number.isFinite(amt) || amt < 0) throw new Error('مبلغ آورده ' + pName(slot) + ' معتبر نیست');
              if (amt > 0) contribs.push({ partner_slot: slot, amount: amt, txn_date: pDate, note: 'آورده اولیه' });
            });
            if (contribs.length) payload.contributions = contribs;
            var created = await api('/api/investments', { method: 'POST', body: payload });
            upsertAsset(created.asset);
            st.modal = null;
            notify('دارایی با موفقیت ثبت شد', 'ok');
            renderView();
          }
        } catch (err) {
          notify(err.message || 'خطا در ذخیره دارایی', 'error');
        } finally {
          if (btn) btn.disabled = false;
        }
      })();
      return;
    }

    // 2. Deposit / Withdrawal
    if (fKind === 'txn') {
      e.preventDefault();
      var a = getActiveAsset();
      if (!a) return;
      var btnT = form.querySelector('button[type="submit"]');
      if (btnT) btnT.disabled = true;
      (async function () {
        try {
          var fd = new FormData(form);
          var amt = parseAmountInput(fd.get('amount'));
          if (!Number.isFinite(amt) || amt <= 0) throw new Error('مبلغ تراکنش باید عدد صحیح مثبت باشد');
          var res = await api('/api/investments/' + encodeURIComponent(a.id) + '/txns', {
            method: 'POST',
            body: {
              partner_slot: Number(fd.get('partner_slot')),
              kind: String(fd.get('kind')),
              amount: amt,
              txn_date: toEn(String(fd.get('txn_date') || '').trim()),
              note: String(fd.get('note') || '').trim()
            }
          });
          upsertAsset(res.asset);
          notify('تراکنش با موفقیت ثبت شد', 'ok');
          renderView();
        } catch (err) {
          notify(err.message || 'خطا در ثبت تراکنش', 'error');
        } finally {
          if (btnT) btnT.disabled = false;
        }
      })();
      return;
    }

    // 3. Expense
    if (fKind === 'exp') {
      e.preventDefault();
      var aE = getActiveAsset();
      if (!aE) return;
      var btnE = form.querySelector('button[type="submit"]');
      if (btnE) btnE.disabled = true;
      (async function () {
        try {
          var fd = new FormData(form);
          var amt = parseAmountInput(fd.get('amount'));
          if (!Number.isFinite(amt) || amt <= 0) throw new Error('مبلغ هزینه باید عدد صحیح مثبت باشد');
          var res = await api('/api/investments/' + encodeURIComponent(aE.id) + '/expenses', {
            method: 'POST',
            body: {
              category: String(fd.get('category') || '').trim(),
              amount: amt,
              exp_date: toEn(String(fd.get('exp_date') || '').trim()),
              payer: String(fd.get('payer') || 'shared'),
              description: String(fd.get('description') || '').trim()
            }
          });
          upsertAsset(res.asset);
          notify('هزینه با موفقیت ثبت شد', 'ok');
          renderView();
        } catch (err) {
          notify(err.message || 'خطا در ثبت هزینه', 'error');
        } finally {
          if (btnE) btnE.disabled = false;
        }
      })();
      return;
    }

    // 4. Photos Upload
    if (fKind === 'photo') {
      e.preventDefault();
      var aP = getActiveAsset();
      if (!aP) return;
      var fileInput = document.getElementById('invPhotoInput');
      var files = fileInput && fileInput.files ? Array.prototype.slice.call(fileInput.files) : [];
      if (!files.length) { notify('لطفاً حداقل یک عکس انتخاب کنید', 'error'); return; }
      var caption = (document.getElementById('invPhotoCaption') || {}).value || '';
      var btnP = form.querySelector('button[type="submit"]');
      if (btnP) btnP.disabled = true;
      (async function () {
        try {
          for (var i = 0; i < files.length; i++) {
            var b64 = await preparePhotoBase64(files[i]);
            await api('/api/investments/' + encodeURIComponent(aP.id) + '/photos', {
              method: 'POST',
              body: { dataBase64: b64, caption: caption.trim() }
            });
          }
          var fresh = await api('/api/investments/' + encodeURIComponent(aP.id));
          upsertAsset(fresh.asset);
          notify('عکس با موفقیت آپلود شد', 'ok');
          renderView();
        } catch (err) {
          notify(err.message || 'خطا در آپلود عکس', 'error');
        } finally {
          if (btnP) btnP.disabled = false;
        }
      })();
      return;
    }

    // 5. Sale Submission (with Confirmation Modal)
    if (fKind === 'sale') {
      e.preventDefault();
      var aS = getActiveAsset();
      if (!aS) return;
      var fdS = new FormData(form);
      var salePrice = parseAmountInput(fdS.get('sale_price'));
      var saleFees = parseAmountInput(fdS.get('sale_fees') || '0');
      var saleDate = toEn(String(fdS.get('sale_date') || '').trim());
      var buyer = String(fdS.get('buyer') || '').trim();
      var saleNote = String(fdS.get('sale_note') || '').trim();
      if (!Number.isFinite(salePrice) || salePrice < 0) { notify('قیمت فروش معتبر نیست', 'error'); return; }
      if (!Number.isFinite(saleFees) || saleFees < 0) { notify('کارمزد فروش معتبر نیست', 'error'); return; }
      var preview = computeSalePreview(salePrice, saleFees, (aS.summary && aS.summary.capitals) || [0, 0, 0], (aS.summary && aS.summary.pool_expenses) || 0);
      st.modal = {
        kind: 'confirm',
        title: 'تایید ثبت قطعی فروش',
        message: 'فروش «' + aS.title + '» به مبلغ ' + fmtInt(salePrice) + ' تومان با سود/زیان خالص ' + fmtSigned(preview.net_profit) + ' تومان ثبت و دارایی قفل شود؟',
        confirmLabel: 'ثبت قطعی فروش',
        danger: false,
        onConfirm: async function () {
          var res = await api('/api/investments/' + encodeURIComponent(aS.id) + '/sell', {
            method: 'POST',
            body: { sale_price: salePrice, sale_fees: saleFees, sale_date: saleDate, buyer: buyer, sale_note: saleNote }
          });
          upsertAsset(res.asset);
          notify('فروش با موفقیت ثبت و تسویه محاسبه شد', 'ok');
        }
      };
      renderModalOverlay();
    }
  });

  // ---------------------------------------------------------------------------
  // Bootstrap & MutationObserver
  // ---------------------------------------------------------------------------
  // Restore synchronously inside the MutationObserver callback (a microtask
  // before paint). Deferring to requestAnimationFrame let the browser paint the
  // home grid without the entry after every app render, which looked like flicker.
  // If a background render() replaced the open investments view, put it back
  // while the hash still points at it; otherwise a stale st.open hid the entry.
  function scheduleCheck() {
    if (st.open && !document.querySelector('#app .inv-shell')) {
      var h = location.hash || '';
      var auth = isAuthScreen();
      if (!auth && (h === '#investments' || h.indexOf('#investment/') === 0)) {
        renderView();
        return;
      }
      st.open = false;
      st.modal = null;
      st.lightbox = null;
      renderModalOverlay();
      renderLightboxOverlay();
    }
    ensureHomeCard();
  }

  function init() {
    var root = document.body;
    if (root && typeof MutationObserver === 'function') {
      new MutationObserver(scheduleCheck).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    }
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('popstate', syncFromHash);
    ensureHomeCard();
    syncFromHash();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose pure math helpers for unit testing / verification
  window.__rasinInvestments = {
    splitProportionalBigInt: splitProportionalBigInt,
    computeSalePreview: computeSalePreview,
    openList: openList,
    openDetail: openDetail
  };
})();
