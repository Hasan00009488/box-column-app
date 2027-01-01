/* ============================================================================
   Rasin Saze v83 — Owner-Only Redesign (Pages 1-4 + Bottom Nav Styling)
   Served ONLY to primary owner via /__personal/owner-redesign.js (403 to others).
   Preserves all existing labels, forms, actions and data without modifying
   anything for non-owners.
   ============================================================================ */
(function () {
  if (window.__rasinOwnerUILoaded) return;
  window.__rasinOwnerUILoaded = true;

  var FA = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  var J_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
  var reportMonthsWindow = 3;
  var reportFilterMode = 'all';
  var colsMoreOpen = false;
  var portfolioState = {
    open: false,
    loading: false,
    data: null,
    modal: null,
    saving: false
  };

  function toFa(v) { return String(v == null ? '' : v).replace(/[0-9]/g, function (d) { return FA[+d]; }); }
  function toEn(s) {
    return String(s == null ? '' : s)
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmt(n) {
    var v = Math.round(Number(n) || 0);
    var sign = v < 0 ? '−' : '';
    return sign + toFa(Math.abs(v).toLocaleString('en-US'));
  }
  function parseAmt(raw) {
    var clean = toEn(raw).replace(/[,،\s]/g, '');
    if (!/^\d+$/.test(clean)) return 0;
    return Number(clean);
  }
  function amountWords(n) {
    n = Math.floor(Math.abs(Number(n) || 0));
    if (!n) return '';
    var parts = [];
    var b = Math.floor(n / 1e9); n %= 1e9;
    var m = Math.floor(n / 1e6); n %= 1e6;
    var k = Math.floor(n / 1e3); n %= 1e3;
    if (b) parts.push(toFa(b) + ' میلیارد');
    if (m) parts.push(toFa(m) + ' میلیون');
    if (k) parts.push(toFa(k) + ' هزار');
    if (n) parts.push(toFa(n));
    return parts.join(' و ') + ' تومان';
  }
  function shortNum(n) {
    var v = Math.abs(Number(n) || 0);
    if (v >= 1e9) return toFa((v / 1e9).toFixed(1).replace(/\.0$/, '')) + 'B';
    if (v >= 1e6) return toFa((v / 1e6).toFixed(1).replace(/\.0$/, '')) + 'M';
    if (v >= 1e3) return toFa(Math.round(v / 1e3)) + 'K';
    return toFa(Math.round(v));
  }
  function monthName(ym) {
    var p = String(ym || '').split('-');
    var idx = Number(p[1]) - 1;
    return J_MONTHS[idx] || toFa(ym);
  }
  function slashDate(d) {
    return toFa(String(d || '').replace(/-/g, '/'));
  }
  function bridge() {
    if (!window.__rasinIsPrimaryOwner || !window.__rasinIsPrimaryOwner()) return null;
    return window.__rasinOwnerBridge ? window.__rasinOwnerBridge() : null;
  }

  // ---- Inline SVG Illustrations & Icons (matching mockups) ----
  function svgCoinsHero() {
    return '<svg viewBox="0 0 96 86" fill="none" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="orCoinG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#5eead4"/><stop offset="100%" stop-color="#0d9488"/></linearGradient>' +
        '<linearGradient id="orArrG" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#14b8a6"/><stop offset="100%" stop-color="#5eead4"/></linearGradient>' +
      '</defs>' +
      '<ellipse cx="52" cy="18" rx="16" ry="6" fill="url(#orCoinG)" opacity="0.95"/>' +
      '<path d="M36 18v10c0 3.3 7.2 6 16 6s16-2.7 16-6V18" fill="url(#orCoinG)" opacity="0.72"/>' +
      '<path d="M36 28v10c0 3.3 7.2 6 16 6s16-2.7 16-6V28" fill="url(#orCoinG)" opacity="0.58"/>' +
      '<path d="M36 38v10c0 3.3 7.2 6 16 6s16-2.7 16-6V38" fill="url(#orCoinG)" opacity="0.46"/>' +
      '<ellipse cx="28" cy="34" rx="15" ry="5.5" fill="url(#orCoinG)" opacity="0.95"/>' +
      '<path d="M13 34v10c0 3 6.7 5.5 15 5.5s15-2.5 15-5.5V34" fill="url(#orCoinG)" opacity="0.72"/>' +
      '<path d="M13 44v10c0 3 6.7 5.5 15 5.5s15-2.5 15-5.5V44" fill="url(#orCoinG)" opacity="0.54"/>' +
      '<path d="M16 70c22 4 46-4 66-26" stroke="url(#orArrG)" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M72 42h12v12" stroke="#5eead4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';
  }
  function svgCubeTile() {
    return '<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="orMetalA" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e2e8f0"/><stop offset="50%" stop-color="#94a3b8"/><stop offset="100%" stop-color="#475569"/></linearGradient>' +
        '<linearGradient id="orMetalB" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#cbd5e1"/><stop offset="100%" stop-color="#334155"/></linearGradient>' +
      '</defs>' +
      '<path d="M8 13l12-6h18v26l-12 8H8V13z" fill="url(#orMetalA)" stroke="#f8fafc" stroke-opacity="0.45" stroke-width="1.2"/>' +
      '<rect x="20" y="9" width="18" height="26" rx="3" fill="url(#orMetalB)" stroke="#f8fafc" stroke-opacity="0.5" stroke-width="1.2"/>' +
      '<rect x="24" y="13" width="10" height="18" rx="1.8" fill="#0f172a" stroke="#94a3b8" stroke-opacity="0.45"/>' +
    '</svg>';
  }
  function svgCheck() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" width="12" height="12" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke-width="2"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/></svg>';
  }
  function svgClock() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="12" height="12" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  }
  function svgGear() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="12" height="12" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>';
  }
  function svgChevron() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" width="16" height="16" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';
  }
  function svgFunnel() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="15" height="15" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4 2v-8L3 5z"/></svg>';
  }
  function svgCart() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="18" height="18" aria-hidden="true"><circle cx="9" cy="20" r="1.6"/><circle cx="18" cy="20" r="1.6"/><path d="M2 3h3l2.6 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 7H6"/></svg>';
  }
  function svgArrowBox(up) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" width="15" height="15" aria-hidden="true">' +
      (up ? '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>' : '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>') + '</svg>';
  }
  function svgAssetIcon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18" aria-hidden="true">' +
      (name === 'gold' ? '<path d="M4 17h16l-2-7H6l-2 7z"/><path d="M8 10 9.5 6h5L16 10"/>'
        : name === 'usd' ? '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>'
        : name === 'fund' ? '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="12" cy="12" r="3"/>'
        : '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M16 12h5"/>') + '</svg>';
  }
  function svgCal() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>';
  }
  function svgWarn() {
    return '<svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18"><path d="M12 3 2 20h20L12 3zm0 5.5a1 1 0 0 1 1 1v4a1 1 0 1 1-2 0v-4a1 1 0 0 1 1-1zm0 9a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z"/></svg>';
  }
  function svgLock() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  }
  function svgSearch() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="18" height="18"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  }
  function svgDownload() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="18" height="18"><path d="M12 4v11m0 0-4-4m4 4 4-4M4 20h16"/></svg>';
  }
  function svgFactory() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="17" height="17"><path d="M3 21V10l6 4V10l6 4V6l6 4v11H3z"/></svg>';
  }
  function svgWallet() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="17" height="17"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M16 12h5"/></svg>';
  }
  function svgTrend() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="16" height="16"><path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>';
  }
  function svgPie() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="16" height="16"><path d="M21 12A9 9 0 1 1 12 3v9h9z"/><path d="M15.5 3.7A9 9 0 0 1 20.3 8.5H15.5V3.7z"/></svg>';
  }

  function buildDonutSvg(segments, centerLabel) {
    var total = segments.reduce(function (s, x) { return s + (Number(x.value) || 0); }, 0);
    var r = 42, cx = 56, cy = 56, C = 2 * Math.PI * r;
    if (!total) {
      return '<svg viewBox="0 0 112 112" style="width:100%;max-width:124px;height:auto;display:block;margin:auto">' +
        '<circle cx="56" cy="56" r="42" fill="none" stroke="var(--or-border)" stroke-width="14"/>' +
        '<text x="56" y="60" text-anchor="middle" font-size="14" font-weight="800" fill="var(--or-muted)">۰٪</text></svg>';
    }
    var offset = 0;
    var arcs = segments.map(function (seg) {
      var frac = (Number(seg.value) || 0) / total;
      var len = Math.max(0.5, frac * C);
      var el = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + seg.color +
        '" stroke-width="14" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) +
        '" stroke-dashoffset="' + (-offset).toFixed(2) + '" transform="rotate(-90 56 56)"/>';
      offset += len;
      return el;
    }).join('');
    return '<svg viewBox="0 0 112 112" style="width:100%;max-width:124px;height:auto;display:block;margin:auto">' +
      arcs +
      '<text x="56" y="61" text-anchor="middle" font-size="16" font-weight="900" fill="var(--or-text)">' + esc(centerLabel || '۱۰۰٪') + '</text>' +
    '</svg>';
  }

  // ---- PAGE 1: دریافتی‌ها (payments) ----
  function decoratePayments(main, b) {
    var S = b.S;
    var today = b.todayJalali || '';
    var tm = b.thisMonth || today.slice(0, 7);
    var payments = Array.isArray(S.payments) ? S.payments : [];
    var invoices = Array.isArray(S.invoices) ? S.invoices : [];

    var totalWork = Number(S.summary && S.summary.totalAmount || 0);
    var totalReceived = payments.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);
    var balance = totalWork - totalReceived;

    var thisMonthTotal = payments
      .filter(function (p) { return (p.pay_month || b.monthOfDate(p.pay_date)) === tm; })
      .reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);

    // Compute last 7 days in same month/date string order
    var todayDay = Number(String(today).split('-')[2] || 1);
    var weekTotal = payments
      .filter(function (p) {
        var pm = p.pay_month || b.monthOfDate(p.pay_date);
        if (pm !== tm) return false;
        var pd = Number(String(p.pay_date || '').split('-')[2] || 0);
        return pd >= Math.max(1, todayDay - 6) && pd <= todayDay;
      })
      .reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);

    // Overdue / pending: unpaid non-cancelled invoices (or remaining balance if positive)
    var paidByInv = {};
    payments.forEach(function (p) {
      if (p.invoice_id) paidByInv[p.invoice_id] = (paidByInv[p.invoice_id] || 0) + (Number(p.amount) || 0);
    });
    var pendingInvoices = invoices.filter(function (inv) {
      if (inv.status === 'cancelled' || inv.status === 'paid') return false;
      var invAmt = Number(inv.total_amount || inv.amount || 0);
      return invAmt > (paidByInv[inv.id] || 0);
    });
    var overdueTotal = pendingInvoices.reduce(function (s, inv) {
      return s + Math.max(0, Number(inv.total_amount || inv.amount || 0) - (paidByInv[inv.id] || 0));
    }, 0);
    if (!overdueTotal && balance > 0) overdueTotal = balance;

    // Build unified rows: recent receipts + pending invoices
    var rows = [];
    payments.slice().sort(function (a, c) { return String(c.pay_date || '').localeCompare(String(a.pay_date || '')); }).slice(0, 12).forEach(function (p, idx) {
      rows.push({
        badge: toFa(idx + 1),
        amount: Number(p.amount) || 0,
        date: p.pay_date || '',
        status: 'received',
        statusLabel: 'دریافت شد',
        note: p.note || '',
        payId: p.id
      });
    });
    pendingInvoices.slice(0, 6).forEach(function (inv) {
      var invTotal = Number(inv.total_amount || inv.amount || 0);
      var linkedAmount = Number(paidByInv[inv.id] || 0);
      var rem = Math.max(0, invTotal - linkedAmount);
      rows.push({
        badge: 'ص',
        amount: rem,
        date: inv.inv_date || inv.inv_month || today,
        status: 'pending',
        statusLabel: 'در انتظار',
        note: inv.invoice_no ? 'صورت‌وضعیت ' + inv.invoice_no : '',
        invoiceId: inv.id,
        invoiceNo: inv.invoice_no || '',
        invoiceTotal: invTotal,
        linkedAmount: linkedAmount
      });
    });

    var rowsHtml = rows.length ? rows.map(function (r) {
      var pillCls = r.status === 'received' ? 'ok' : 'warn';
      var pillIc = r.status === 'received' ? svgCheck() : svgClock();
      return '<div class="or-receipt-row">' +
        '<span class="or-receipt-badge">' + esc(r.badge) + '</span>' +
        '<div class="or-receipt-amt"><b>' + fmt(r.amount) + '</b><span>تومان' + (r.note ? ' • ' + esc(r.note) : '') + '</span></div>' +
        '<i class="or-vdiv" aria-hidden="true"></i>' +
        '<span class="or-date-chip">' + svgCal() + '<span>' + slashDate(r.date) + '</span></span>' +
        '<span class="or-pill ' + pillCls + '">' + pillIc + '<span>' + esc(r.statusLabel) + '</span></span>' +
        (r.status === 'received'
          ? '<button type="button" class="or-btn-danger-outline" data-or-delete-pay="' + esc(r.payId || '') + '" aria-label="حذف این دریافتی">حذف دریافت</button>'
          : '<span class="or-receipt-actions">' +
              '<button type="button" class="or-btn-gold-outline" data-or-focus-pay="' + esc(r.invoiceId || '') + '">ثبت دریافت</button>' +
              '<button type="button" class="or-btn-danger-outline" data-or-delete-invoice="' + esc(r.invoiceId || '') + '" aria-label="حذف این صورت‌وضعیت">حذف صورت‌وضعیت</button>' +
            '</span>') +
      '</div>';
    }).join('') : '<div class="or-card" style="text-align:center;color:var(--or-muted)">هنوز دریافتی‌ای ثبت نشده است.</div>';

    var wrap = document.createElement('div');
    wrap.className = 'or-wrap';
    wrap.setAttribute('data-or-panel', 'payments');
    wrap.innerHTML =
      '<div class="or-hero or-hero-receipts">' +
        '<svg class="or-hero-wave" viewBox="0 0 360 120" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="orWaveG" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#f6c453" stop-opacity="0"/><stop offset="60%" stop-color="#f6c453" stop-opacity="0.22"/><stop offset="100%" stop-color="#f6c453" stop-opacity="0.55"/></linearGradient></defs><path d="M0 96c60-30 110 10 170-14s120-40 190-8v46H0z" fill="url(#orWaveG)"/></svg>' +
        '<div class="or-hero-main">' +
          '<div class="or-hero-label">مجموع دریافتی این ماه</div>' +
          '<div class="or-hero-num">' + fmt(thisMonthTotal) + '</div>' +
          '<div class="or-hero-unit">تومان</div>' +
        '</div>' +
        '<i class="or-hero-divider" aria-hidden="true"></i>' +
        '<div class="or-hero-art">' + svgCoinsHero() + '</div>' +
        '<div class="or-hero-extra">' +
          '<span>مانده طلب از شرکت: <b>' + fmt(balance) + '</b></span>' +
          '<span>کل کار: <b>' + fmt(totalWork) + '</b></span>' +
          '<span>دریافتی: <b>' + fmt(totalReceived) + '</b></span>' +
        '</div>' +
      '</div>' +
      '<div class="or-grid-3">' +
        '<div class="or-mini-card teal">' +
          '<div class="or-mini-top"><span class="or-mini-label">این ماه</span><span class="or-mini-ic" style="color:var(--or-teal)">' + svgCal() + '</span></div>' +
          '<div class="or-mini-val">' + fmt(thisMonthTotal) + '</div>' +
          '<div class="or-mini-unit">تومان</div>' +
        '</div>' +
        '<div class="or-mini-card gold">' +
          '<div class="or-mini-top"><span class="or-mini-label">این هفته</span><span class="or-mini-ic" style="color:var(--or-gold)">' + svgCal() + '</span></div>' +
          '<div class="or-mini-val">' + fmt(weekTotal) + '</div>' +
          '<div class="or-mini-unit">تومان</div>' +
        '</div>' +
        '<div class="or-mini-card red">' +
          '<div class="or-mini-top"><span class="or-mini-label">سررسید گذشته</span><span class="or-mini-ic" style="color:var(--or-red)">' + svgWarn() + '</span></div>' +
          '<div class="or-mini-val">' + fmt(overdueTotal) + '</div>' +
          '<div class="or-mini-unit">تومان</div>' +
        '</div>' +
      '</div>' +
      '<div class="or-receipt-list">' + rowsHtml + '</div>';

    wrap.querySelectorAll('[data-or-delete-pay]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var payId = btn.getAttribute('data-or-delete-pay');
        var pay = payments.find(function (x) { return String(x.id) === String(payId); });
        if (!pay || typeof window.confirmAction !== 'function') return;
        var inv = pay.invoice_id ? invoices.find(function (i) { return String(i.id) === String(pay.invoice_id); }) : null;
        var msg = 'این دریافتی ' + fmt(pay.amount) + ' تومان مورخ ' + slashDate(pay.pay_date) + ' حذف شود؟ مبلغ از مجموع دریافتی کم و مانده طلب شرکت دوباره زیاد می‌شود.' + (inv && inv.invoice_no ? ' صورت‌وضعیت ' + inv.invoice_no + ' دوباره در انتظار پرداخت می‌ماند.' : '');
        window.confirmAction('payment.delete', pay.id, msg);
      });
    });

    wrap.querySelectorAll('[data-or-delete-invoice]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var invId = btn.getAttribute('data-or-delete-invoice');
        var inv = invoices.find(function (x) { return String(x.id) === String(invId); });
        if (!inv) return;
        var linkedPays = payments.filter(function (p) { return String(p.invoice_id || '') === String(inv.id); });
        var linkedAmount = linkedPays.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);
        var invTotal = Number(inv.total_amount || inv.amount || 0);
        var remain = Math.max(0, invTotal - linkedAmount);
        var label = inv.invoice_no ? 'صورت‌وضعیت ' + inv.invoice_no : 'این صورت‌وضعیت';
        if (linkedPays.length) {
          if (b && b.toast) b.toast(label + ' دریافتی فعال/پرداخت لینک‌شده دارد و حذف نمی‌شود؛ اول دریافتی لینک‌شده را حذف کن.', 'error');
          return;
        }
        if (typeof window.confirmAction !== 'function') return;
        var msg = label + ' به مبلغ ' + fmt(invTotal) + ' تومان (مانده ' + fmt(remain) + ' تومان) حذف شود؟ ستون‌های این صورت‌وضعیت آزاد می‌شوند و می‌توانند در صورت‌وضعیت دیگری استفاده شوند.';
        window.confirmAction('invoice.delete', inv.id, msg);
      });
    });

    wrap.querySelectorAll('[data-or-focus-pay]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var invId = btn.getAttribute('data-or-focus-pay');
        var form = main.querySelector('form[data-action="payment.create"], form[data-action="payment.update"]');
        if (form) {
          if (invId) {
            var sel = form.querySelector('select[name="invoice_id"]');
            if (sel) sel.value = invId;
          }
          form.scrollIntoView({ behavior: 'smooth', block: 'center' });
          var inp = form.querySelector('input[name="amount"]');
          if (inp) setTimeout(function () { inp.focus(); }, 250);
        }
      });
    });

    main.insertBefore(wrap, main.firstChild);
  }

  // ---- PAGE 2: گزارش (report) ----
  function decorateReport(main, b) {
    var S = b.S;
    var anchorMonth = b.reportMonth || b.thisMonth;
    var months = [];
    for (var i = reportMonthsWindow - 1; i >= 0; i--) {
      months.push(b.shiftMonth(anchorMonth, -i));
    }
    var monthSet = new Set(months);

    var colsInWin = (S.columns || []).filter(function (c) { return monthSet.has(c.work_month); });
    var expsInWin = (S.expenses || []).filter(function (e) { return monthSet.has(e.exp_month || b.monthOfDate(e.exp_date)); });
    var paysInWin = (S.payments || []).filter(function (p) { return monthSet.has(p.pay_month || b.monthOfDate(p.pay_date)); });

    var totalProdGrams = colsInWin.reduce(function (s, c) { return s + (Number(c.weight_grams) || 0); }, 0);
    var totalProdTons = totalProdGrams / 1e6;
    var totalExp = expsInWin.reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
    var totalInc = paysInWin.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);

    // Monthly bar series (income vs expense)
    var series = months.map(function (ym) {
      var inc = paysInWin.filter(function (p) { return (p.pay_month || b.monthOfDate(p.pay_date)) === ym; })
        .reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);
      var exp = expsInWin.filter(function (e) { return (e.exp_month || b.monthOfDate(e.exp_date)) === ym; })
        .reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
      return { ym: ym, label: monthName(ym), inc: inc, exp: exp };
    });

    // Build SVG bar chart + trend line
    var W = 380, H = 188, padL = 44, padR = 14, padT = 18, padB = 34;
    var iw = W - padL - padR, ih = H - padT - padB;
    var maxV = Math.max(1, ...series.map(function (x) { return Math.max(x.inc, x.exp); }));
    var slotW = iw / Math.max(1, series.length);
    var barW = Math.max(8, Math.min(26, slotW * 0.30));

    var gridSvg = [0, 0.25, 0.5, 0.75, 1].map(function (t) {
      var y = padT + ih - t * ih;
      return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="var(--or-border)" stroke-dasharray="3 4"/>' +
        '<text x="' + (padL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" font-size="10" fill="var(--or-muted)">' + shortNum(maxV * t) + '</text>';
    }).join('');

    var trendPts = [];
    var barsSvg = series.map(function (pt, idx) {
      var cx = padL + idx * slotW + slotW / 2;
      var ihInc = (pt.inc / maxV) * ih;
      var ihExp = (pt.exp / maxV) * ih;
      var yInc = padT + ih - ihInc;
      var yExp = padT + ih - ihExp;
      trendPts.push({ x: cx, y: Math.max(padT + 4, yInc - 6) });
      var showLbl = series.length <= 6 || idx % 2 === 0 || idx === series.length - 1;
      return '<rect x="' + (cx - barW - 2).toFixed(1) + '" y="' + yInc.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, ihInc).toFixed(1) + '" rx="4" fill="url(#orBarTeal)"/>' +
        '<rect x="' + (cx + 2).toFixed(1) + '" y="' + yExp.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, ihExp).toFixed(1) + '" rx="4" fill="url(#orBarGold)"/>' +
        (showLbl ? '<text x="' + cx.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10.5" fill="var(--or-text-2)">' + esc(pt.label) + '</text>' : '');
    }).join('');

    var trendLine = trendPts.length > 1
      ? '<polyline points="' + trendPts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ') + '" fill="none" stroke="#2dd4bf" stroke-width="2.4" stroke-linecap="round"/>' +
        trendPts.map(function (p) { return '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3.2" fill="#5eead4"/>'; }).join('')
      : '';

    var barChartSvg = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block">' +
      '<defs>' +
        '<linearGradient id="orBarTeal" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#2dd4bf"/><stop offset="100%" stop-color="#0f766e"/></linearGradient>' +
        '<linearGradient id="orBarGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f6c453"/><stop offset="100%" stop-color="#b45309"/></linearGradient>' +
      '</defs>' + gridSvg + barsSvg + trendLine + '</svg>';

    // Expense donut by category (group by project or description)
    var catMap = new Map();
    expsInWin.forEach(function (e) {
      var label = e.project_id ? b.projectName(e.project_id) : (String(e.description || '').trim() || 'سایر هزینه‌ها');
      if (label.length > 22) label = label.slice(0, 22) + '…';
      catMap.set(label, (catMap.get(label) || 0) + (Number(e.amount) || 0));
    });
    var palette = ['#2dd4bf', '#f6c453', '#a855f7', '#38bdf8', '#f87171'];
    var catSorted = Array.from(catMap.entries()).sort(function (a, c) { return c[1] - a[1]; });
    var topCats = catSorted.slice(0, 4);
    if (catSorted.length > 4) {
      var rest = catSorted.slice(4).reduce(function (s, x) { return s + x[1]; }, 0);
      topCats.push(['سایر هزینه‌ها', rest]);
    }
    var segments = topCats.map(function (kv, idx) {
      return { name: kv[0], value: kv[1], color: palette[idx % palette.length] };
    });
    var segTotal = segments.reduce(function (s, x) { return s + x.value; }, 0);
    var legendHtml = segments.length ? segments.map(function (seg) {
      var pct = segTotal ? Math.round((seg.value / segTotal) * 100) : 0;
      return '<div class="or-legend-row"><span class="or-legend-name"><i class="or-legend-dot" style="background:' + seg.color + '"></i>' + esc(seg.name) + '</span><span class="or-legend-pct">' + toFa(pct) + '٪</span></div>';
    }).join('') : '<div style="font-size:12.5px;color:var(--or-muted)">هزینه‌ای در این بازه ثبت نشده است.</div>';

    var showProd = reportFilterMode === 'all' || reportFilterMode === 'prod';
    var showExp  = reportFilterMode === 'all' || reportFilterMode === 'exp';
    var showInc  = reportFilterMode === 'all' || reportFilterMode === 'inc';

    var wrap = document.createElement('div');
    wrap.className = 'or-wrap';
    wrap.setAttribute('data-or-panel', 'report');
    wrap.innerHTML =
      '<div class="or-seg" role="tablist">' +
        [3, 6, 12].map(function (m) {
          return '<button type="button" class="or-seg-btn' + (reportMonthsWindow === m ? ' active' : '') + '" data-or-rm="' + m + '">' + toFa(m) + ' ماه</button>';
        }).join('') +
      '</div>' +
      '<div class="or-grid-3">' +
        '<div class="or-mini-card teal" style="' + (showInc ? '' : 'opacity:0.45') + '">' +
          '<div class="or-mini-top"><span class="or-mini-label">درآمد</span><span class="or-mini-ic" style="color:var(--or-teal)">' + svgWallet() + '</span></div>' +
          '<div class="or-mini-val">' + fmt(totalInc) + '</div>' +
          '<div class="or-mini-unit">تومان</div>' +
        '</div>' +
        '<div class="or-mini-card gold" style="' + (showExp ? '' : 'opacity:0.45') + '">' +
          '<div class="or-mini-top"><span class="or-mini-label">هزینه</span><span class="or-mini-ic" style="color:var(--or-gold)">' + svgWallet() + '</span></div>' +
          '<div class="or-mini-val" style="color:var(--or-red)">' + fmt(totalExp) + '</div>' +
          '<div class="or-mini-unit">تومان</div>' +
        '</div>' +
        '<div class="or-mini-card blue" style="' + (showProd ? '' : 'opacity:0.45') + '">' +
          '<div class="or-mini-top"><span class="or-mini-label">تولید</span><span class="or-mini-ic" style="color:var(--or-cyan)">' + svgFactory() + '</span></div>' +
          '<div class="or-mini-val">' + (totalProdTons >= 1 ? toFa(totalProdTons.toFixed(1)) : b.kg(totalProdGrams)) + '</div>' +
          '<div class="or-mini-unit">' + (totalProdTons >= 1 ? 'تن' : 'کیلو') + ' • ' + toFa(colsInWin.length) + ' ستون</div>' +
        '</div>' +
      '</div>' +
      '<div class="or-card or-card-gold">' +
        '<div class="or-sec-head"><h3 class="or-sec-title">روند ماهانه درآمد و هزینه</h3><span class="or-sec-ic">' + svgTrend() + '</span></div>' +
        barChartSvg +
        '<div style="display:flex;justify-content:center;gap:16px;font-size:12px;margin-top:4px">' +
          '<span style="color:var(--or-teal);font-weight:700">● درآمد</span>' +
          '<span style="color:var(--or-gold);font-weight:700">● هزینه</span>' +
        '</div>' +
      '</div>' +
      '<div class="or-card or-card-teal">' +
        '<div class="or-sec-head"><h3 class="or-sec-title">هزینه بر اساس دسته</h3><span class="or-sec-ic">' + svgPie() + '</span></div>' +
        '<div class="or-donut-wrap">' +
          '<div>' + buildDonutSvg(segments, segTotal ? '۱۰۰٪' : '۰٪') + '</div>' +
          '<div class="or-legend">' + legendHtml + '</div>' +
        '</div>' +
      '</div>' +
      '<button type="button" class="or-export-row" data-or-export-csv="1">' +
        '<span class="or-export-ic">' + svgDownload() + '</span>' +
        '<span class="or-export-txt"><b>خروجی CSV (اکسل)</b><small>گزارش تفصیلی ماه ' + slashDate(anchorMonth) + '</small></span>' +
        '<span class="or-export-chev">' + svgChevron() + '</span>' +
      '</button>' +
      '<div class="or-chips or-report-filters">' +
        '<span class="or-filter-label">' + svgFunnel() + '<span>فیلترها:</span></span>' +
        [['all', 'همه'], ['exp', 'هزینه'], ['prod', 'تولید'], ['inc', 'درآمد']].map(function (kv) {
          return '<button type="button" class="or-chip' + (reportFilterMode === kv[0] ? ' active-teal' : '') + '" data-or-rf="' + kv[0] + '">' + kv[1] + '</button>';
        }).join('') +
      '</div>';

    wrap.querySelectorAll('[data-or-rm]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        reportMonthsWindow = Number(btn.getAttribute('data-or-rm')) || 3;
        onAfterRender('report');
      });
    });
    wrap.querySelectorAll('[data-or-rf]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        reportFilterMode = btn.getAttribute('data-or-rf') || 'all';
        onAfterRender('report');
      });
    });
    var expBtn = wrap.querySelector('[data-or-export-csv]');
    if (expBtn) expBtn.addEventListener('click', function () { if (b.downloadReportCsv) b.downloadReportCsv(); });

    main.insertBefore(wrap, main.firstChild);
    decorateHeaderIcon('report');
  }

  function decorateHeaderIcon(kind) {
    var h = document.querySelector('#app header');
    if (!h) return;
    var old = h.querySelector('.or-head-art');
    if (old) old.remove();
    var art = document.createElement('span');
    art.className = 'or-head-art';
    art.setAttribute('aria-hidden', 'true');
    art.innerHTML = kind === 'report'
      ? '<svg viewBox="0 0 40 32" fill="none"><rect x="3" y="18" width="6" height="12" rx="1.5" fill="#f6c453"/><rect x="13" y="12" width="6" height="18" rx="1.5" fill="#f6c453" opacity="0.85"/><rect x="23" y="6" width="6" height="24" rx="1.5" fill="#fcd34d"/><path d="M4 14 14 8l8 3 12-9" stroke="#2dd4bf" stroke-width="2.2" stroke-linecap="round"/><path d="M29 2h6v6" stroke="#2dd4bf" stroke-width="2.2" stroke-linecap="round"/></svg>'
      : '<svg viewBox="0 0 44 32" fill="none" stroke="#f6c453" stroke-width="1.6"><path d="M4 30V14l8-4v20M12 30V8l9-4v26M21 30V12l8 3v15"/><path d="M24 6h18M30 6v22M30 6l10 4M36 10v5"/></svg>';
    h.appendChild(art);
  }

// ---- PAGE 3: ستون‌ها (columns) ----
  function decorateColumns(main, b) {
    var filterCard = main.querySelector('.cols-filter-card');
    if (filterCard && !filterCard.querySelector('.or-col-chips')) {
      // Enhance search input with glowing wrapper
      var searchInput = filterCard.querySelector('.cols-search');
      if (searchInput && !searchInput.parentElement.classList.contains('or-search-wrap')) {
        var sw = document.createElement('div');
        sw.className = 'or-search-wrap';
        sw.style.flex = '1';
        searchInput.parentElement.insertBefore(sw, searchInput);
        var ic = document.createElement('span');
        ic.className = 'or-search-ic';
        ic.innerHTML = svgSearch();
        sw.appendChild(ic);
        sw.appendChild(searchInput);
      }
      // Status filter chips synced to existing STATUS labels (no renaming!)
      var chips = document.createElement('div');
      chips.className = 'or-chips or-col-chips';
      chips.style.marginTop = '10px';
      var curStatus = (b.filters && b.filters.status) || '';
      var items = [['', 'همه']].concat(Object.entries(b.STATUS || {}));
      chips.innerHTML = items.map(function (kv) {
        return '<button type="button" class="or-chip' + (curStatus === kv[0] ? ' active' : '') + '" data-or-cs="' + esc(kv[0]) + '">' + esc(kv[1]) + '</button>';
      }).join('');
      chips.querySelectorAll('[data-or-cs]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var v = btn.getAttribute('data-or-cs') || '';
          var sel = filterCard.querySelector('select[aria-label="فیلتر وضعیت"]');
          if (sel) {
            sel.value = v;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
          setTimeout(function () {
            var nb = bridge();
            if (nb) onAfterRender('columns');
          }, 20);
        });
      });
      if (searchInput) {
        searchInput.addEventListener('input', function () {
          setTimeout(function () {
            var nb = bridge();
            var m = document.querySelector('#app main');
            if (nb && m && nb.page === 'columns') decorateColumns(m, nb);
          }, 20);
        });
      }
      filterCard.appendChild(chips);
    }
    if (filterCard) {
      filterCard.classList.add('or-cols-filter');
      filterCard.classList.toggle('or-more-open', colsMoreOpen);
      if (!filterCard.querySelector('.or-more-toggle')) {
        var mt = document.createElement('button');
        mt.type = 'button';
        mt.className = 'or-more-toggle';
        mt.setAttribute('aria-expanded', colsMoreOpen ? 'true' : 'false');
        mt.innerHTML = svgFunnel() + '<span>فیلتر بیشتر</span>';
        mt.addEventListener('click', function () {
          colsMoreOpen = !colsMoreOpen;
          filterCard.classList.toggle('or-more-open', colsMoreOpen);
          mt.setAttribute('aria-expanded', colsMoreOpen ? 'true' : 'false');
        });
        var chipsEl = filterCard.querySelector('.or-col-chips');
        if (chipsEl && chipsEl.nextSibling) filterCard.insertBefore(mt, chipsEl.nextSibling);
        else filterCard.appendChild(mt);
      }
    }

    // Build stylized column cards view above #columnsList while keeping existing actions intact
    var colsListEl = main.querySelector('#columnsList');
    if (!colsListEl) return;
    var existingWrap = main.querySelector('[data-or-panel="columns"]');
    if (existingWrap) existingWrap.remove();

    var allCols = b.filteredColumns ? b.filteredColumns() : (b.S.columns || []);
    if (!allCols.length) return;

    var statusMeta = {
      assembled: { cls: 'warn', pct: 38 },
      delivered: { cls: 'ok', pct: 74 },
      approved:  { cls: 'cyan', pct: 100 }
    };
    var shown = allCols.slice(0, 40);
    var cardsHtml = shown.map(function (c) {
      var st = statusMeta[c.status] || { cls: 'warn', pct: 40 };
      var stLabel = (b.STATUS && b.STATUS[c.status]) || c.status;
      var stIc = c.status === 'assembled' ? svgGear() : svgCheck();
      var sectionInfo = b.phaseName(c.phase_id) + ' • ' + b.kg(c.weight_grams) + ' کیلو';
      var projInfo = b.projectName(c.project_id);
      var wdName = b.jalaliWeekdayName ? b.jalaliWeekdayName(c.work_date) : '';
      var colDateTxt = (wdName ? esc(wdName) + ' ' : '') + slashDate(c.work_date);
      var photos = (Array.isArray(c.photos) ? c.photos : []).filter(function (ph) { return ph && ph.url; });
      var tileHtml = photos.length
        ? '<button type="button" class="or-col-photo" data-or-photo="0" aria-label="عکس ستون"><img src="' + esc(photos[0].url) + '" alt="عکس ستون" loading="lazy" decoding="async"></button>'
        : '<div class="or-col-cube">' + svgCubeTile() + '</div>';
      var stripHtml = '';
      if (photos.length > 1) {
        stripHtml = '<span class="or-col-strip">' +
          photos.slice(1, 4).map(function (ph, i) {
            return '<button type="button" class="or-col-thumb" data-or-photo="' + (i + 1) + '" aria-label="عکس ستون"><img src="' + esc(ph.url) + '" alt="عکس ستون" loading="lazy" decoding="async"></button>';
          }).join('') +
          (photos.length > 4 ? '<button type="button" class="or-col-photo-more" data-or-photo="4" aria-label="عکس‌های بیشتر">+' + fmt(photos.length - 4) + '</button>' : '') +
        '</span>';
      }
      return '<div class="or-col-card" role="button" tabindex="0" data-or-edit-col="' + esc(c.id) + '">' +
        tileHtml +
        '<div class="or-col-info">' +
          '<span class="or-col-code">' + esc(c.code) + '</span>' +
          '<span class="or-col-meta">' + esc(sectionInfo) + '</span>' +
          '<span class="or-col-meta">' + esc(projInfo) + '</span>' +
          stripHtml +
        '</div>' +
        '<div class="or-col-mid">' +
          '<span class="or-pill ' + st.cls + '">' + stIc + '<span>' + esc(stLabel) + '</span></span>' +
          '<div class="or-col-prog"><i class="' + st.cls + '" style="width:' + st.pct + '%"></i></div>' +
          '<span class="or-col-amt">' + fmt(c.amount) + ' تومان</span>' +
        '</div>' +
        '<span class="or-col-date">' + (colDateTxt ? '<bdi dir="rtl">' + colDateTxt + '</bdi>' : '') + '</span>' +
        '<span class="or-col-chev" aria-hidden="true">' + svgChevron() + '</span>' +
      '</div>';
    }).join('');

    var wrap = document.createElement('div');
    wrap.className = 'or-wrap or-col-list';
    wrap.setAttribute('data-or-panel', 'columns');
    wrap.innerHTML = cardsHtml;
    function openCol(card) {
      var cid = card.getAttribute('data-or-edit-col');
      if (b.editColumn) b.editColumn(cid);
    }
    wrap.querySelectorAll('[data-or-photo]').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var card = btn.closest ? btn.closest('[data-or-edit-col]') : null;
        var cid = card ? card.getAttribute('data-or-edit-col') : '';
        var idx = Number(btn.getAttribute('data-or-photo')) || 0;
        if (cid && window.openPhotoLightbox) window.openPhotoLightbox(cid, idx);
      });
    });
    wrap.querySelectorAll('[data-or-edit-col]').forEach(function (card) {
      card.addEventListener('click', function () { openCol(card); });
      card.addEventListener('keydown', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('[data-or-photo]')) return;
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openCol(card); }
      });
    });
    colsListEl.parentElement.insertBefore(wrap, colsListEl);
    colsListEl.style.display = 'none';
  }

  // ---- PAGE 4: سرمایه‌گذاری شخصی من (Owner-Only Personal Portfolio) ----
  function apiPortfolio(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    return fetch(path, Object.assign({ credentials: 'same-origin' }, opts, { headers: headers }))
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) throw new Error(d.error || 'خطای سرور (' + r.status + ')');
          return d;
        });
      });
  }

  function loadPortfolio() {
    portfolioState.loading = true;
    renderPortfolio();
    return apiPortfolio('/api/personal/portfolio')
      .then(function (d) {
        portfolioState.data = d;
        portfolioState.loading = false;
        renderPortfolio();
      })
      .catch(function (err) {
        portfolioState.loading = false;
        renderPortfolio();
        var b = bridge();
        if (b && b.toast) b.toast(err.message || 'خطا در بارگذاری پرتفوی', 'error');
      });
  }

  function openPortfolio(pushHash) {
    if (!bridge()) return;
    portfolioState.open = true;
    document.documentElement.classList.add('or-owner-active', 'or-page-styled');
    if (pushHash !== false && location.hash !== '#my-investments') {
      try { history.pushState({ orPortfolio: true }, '', '#my-investments'); } catch (e) {}
    }
    if (window.__rasinSaveRoute) window.__rasinSaveRoute('#my-investments');
    loadPortfolio();
  }

  function closePortfolio(goHome) {
    portfolioState.open = false;
    portfolioState.modal = null;
    document.documentElement.classList.remove('or-portfolio-open');
    var root = document.getElementById('orPortfolioRoot');
    if (root) root.remove();
    var app = document.getElementById('app');
    if (app) app.style.display = '';
    if (goHome !== false) {
      if (location.hash === '#my-investments') {
        try { history.replaceState({}, '', '#home'); } catch (e) {}
      }
      if (window.__rasinSaveRoute) window.__rasinSaveRoute('#home');
      var b = bridge();
      if (b && b.render) b.render();
    }
  }

  function miniBarsSvg(pts, color) {
    var arr = Array.isArray(pts) && pts.length ? pts.slice(-6) : [1, 2, 2, 3, 4, 5];
    while (arr.length < 6) arr.unshift(arr[0] || 1);
    var max = Math.max(1, ...arr);
    var bars = arr.map(function (v, i) {
      var h = Math.max(4, Math.round((v / max) * 22));
      return '<rect x="' + (i * 8) + '" y="' + (24 - h) + '" width="5.5" height="' + h + '" rx="2" fill="' + color + '" opacity="' + (0.45 + (i * 0.11)).toFixed(2) + '"/>';
    }).join('');
    return '<svg viewBox="0 0 48 26" style="width:48px;height:26px;display:block">' + bars + '</svg>';
  }

  function heroSparklineSvg(trend) {
    var pts = Array.isArray(trend) && trend.length > 1
      ? trend.map(function (t) { return Number(t.value) || 0; })
      : [40, 52, 48, 66, 62, 78, 92];
    var W = 180, H = 74, pad = 8;
    var min = Math.min.apply(null, pts), max = Math.max.apply(null, pts);
    var span = Math.max(1, max - min);
    var coords = pts.map(function (v, i) {
      var x = pad + (i * (W - pad * 2)) / Math.max(1, pts.length - 1);
      var y = H - pad - ((v - min) / span) * (H - pad * 2);
      return [x, y];
    });
    var poly = coords.map(function (c) { return c[0].toFixed(1) + ',' + c[1].toFixed(1); }).join(' ');
    var area = pad + ',' + (H - pad) + ' ' + poly + ' ' + (W - pad) + ',' + (H - pad);
    var last = coords[coords.length - 1];
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:74px;display:block">' +
      '<defs>' +
        '<linearGradient id="orSpkLine" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#a855f7"/><stop offset="100%" stop-color="#2dd4bf"/></linearGradient>' +
        '<linearGradient id="orSpkFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#2dd4bf" stop-opacity="0.32"/><stop offset="100%" stop-color="#a855f7" stop-opacity="0"/></linearGradient>' +
      '</defs>' +
      '<polygon points="' + area + '" fill="url(#orSpkFill)"/>' +
      '<polyline points="' + poly + '" fill="none" stroke="url(#orSpkLine)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="4" fill="#5eead4"/>' +
    '</svg>';
  }

  function renderPortfolioModal() {
    if (!portfolioState.modal) return '';
    var m = portfolioState.modal;
    var b = bridge();
    var today = (b && b.todayJalali) || '1405-10-10';
    var d = portfolioState.data || { assets: [] };
    var assets = d.assets || [];
    var isRevalue = m.mode === 'revalue';
    return '<div id="orPfModalBackdrop" style="position:fixed;inset:0;background:rgba(2,6,23,0.72);backdrop-filter:blur(6px);z-index:80;display:flex;align-items:flex-end;justify-content:center;padding:12px">' +
      '<form id="orPfModalForm" class="or-card or-card-gold" style="width:100%;max-width:480px;margin:0;max-height:90vh;overflow:auto">' +
        '<div class="or-sec-head">' +
          '<h3 class="or-sec-title">' + (isRevalue ? 'به‌روزرسانی ارزش روز ' + esc(m.assetName) : 'ثبت خرید یا فروش') + '</h3>' +
          '<button type="button" id="orPfModalClose" style="min-height:36px;padding:4px 12px;border-radius:10px">بستن</button>' +
        '</div>' +
        (isRevalue ? '<input type="hidden" name="asset_id" value="' + esc(m.assetId) + '"><input type="hidden" name="kind" value="revalue">' : (
          '<label>نوع عملیات</label>' +
          '<select name="kind"><option value="buy">خرید</option><option value="sell">فروش</option><option value="revalue">به‌روزرسانی ارزش روز</option></select>' +
          '<label>دسته دارایی</label>' +
          '<select name="asset_kind"><option value="gold">طلا</option><option value="usd">دلار</option><option value="fund">صندوق</option><option value="other">سایر</option></select>' +
          '<label>نام دارایی (اختیاری)</label>' +
          '<input name="asset_name" list="orPfAssetNames" placeholder="مثلاً طلا، دلار، صندوق درآمد ثابت" value="' + esc(m.assetName || '') + '">' +
          '<datalist id="orPfAssetNames">' + assets.map(function (a) { return '<option value="' + esc(a.name) + '">'; }).join('') + '</datalist>'
        )) +
        '<label>' + (isRevalue ? 'ارزش کل فعلی (تومان)' : 'مبلغ (تومان)') + '</label>' +
        '<input id="orPfAmtInput" name="amount" inputmode="numeric" placeholder="مثلاً ۲,۰۰۰,۰۰۰" value="' + (m.amount ? fmt(m.amount) : '') + '" required>' +
        '<div id="orPfAmtWords" style="font-size:12px;color:var(--or-gold);margin:-6px 0 10px;min-height:18px">' + (m.amount ? amountWords(m.amount) : '') + '</div>' +
        '<label>تاریخ شمسی</label>' +
        '<input name="tx_date" dir="ltr" value="' + esc(today) + '" required>' +
        '<label>توضیح (اختیاری)</label>' +
        '<input name="note" placeholder="توضیح کوتاه...">' +
        '<button type="submit" class="or-btn-gold-solid" ' + (portfolioState.saving ? 'disabled' : '') + '>' + (portfolioState.saving ? 'در حال ذخیره...' : 'ذخیره') + '</button>' +
      '</form>' +
    '</div>';
  }

  function renderPortfolio() {
    if (!portfolioState.open) return;
    var app = document.getElementById('app');
    if (app) app.style.display = 'none';
    var root = document.getElementById('orPortfolioRoot');
    if (!root) {
      root = document.createElement('div');
      root.id = 'orPortfolioRoot';
      document.body.appendChild(root);
    }
    document.documentElement.classList.add('or-portfolio-open');
    syncOwnerNav();
    var d = portfolioState.data || { total_value: 0, total_cost: 0, total_profit: 0, growth_pct: 0, mix: [], assets: [], transactions: [], trend: [] };
    var mixColors = { gold: '#f6c453', usd: '#2dd4bf', fund: '#a855f7', other: '#38bdf8' };
    var mixSegs = (d.mix || []).map(function (m) {
      return { name: m.label, value: m.value, pct: m.pct, color: mixColors[m.kind] || '#38bdf8' };
    });
    var growthSign = (d.growth_pct || 0) >= 0 ? '+' : '−';
    var growthCls = (d.growth_pct || 0) >= 0 ? 'ok' : 'danger';

    var assetsHtml = (d.assets && d.assets.length) ? d.assets.map(function (a) {
      var col = mixColors[a.asset_kind] || '#38bdf8';
      var ch = Number(a.change_pct) || 0;
      var chCls = ch >= 0 ? 'ok' : 'danger';
      var chTxt = (ch >= 0 ? '↑ +' : '↓ −') + toFa(Math.abs(ch)) + '٪';
      return '<div class="or-asset-row">' +
        '<span class="or-asset-ic ' + esc(a.asset_kind) + '">' + svgAssetIcon(a.asset_kind) + '</span>' +
        '<b class="or-asset-name">' + esc(a.name) + '</b>' +
        '<span class="or-asset-amt"><b>' + fmt(a.current_value) + '</b> <small>تومان</small></span>' +
        '<span class="or-asset-spark">' + miniBarsSvg(a.sparkline, col) + '</span>' +
        '<button type="button" class="or-pill ' + chCls + '" data-or-reval="' + esc(a.id) + '" data-or-reval-name="' + esc(a.name) + '" data-or-reval-val="' + esc(a.current_value) + '">' + svgArrowBox(ch >= 0) + '<span>' + (ch >= 0 ? '+' : '−') + toFa(Math.abs(ch)) + '٪</span></button>' +
      '</div>';
    }).join('') : '<div style="text-align:center;padding:16px;color:var(--or-muted);font-size:13px">هنوز دارایی شخصی ثبت نشده است. با دکمه پایین اولین خرید (طلا، دلار یا صندوق) را ثبت کنید.</div>';

    var txHtml = (d.transactions && d.transactions.length) ? d.transactions.slice(0, 8).map(function (t) {
      var isBuy = t.kind === 'buy';
      var isSell = t.kind === 'sell';
      var lbl = isBuy ? 'خرید' : (isSell ? 'فروش' : 'ارزش‌گذاری');
      var cls = isBuy ? 'ok' : (isSell ? 'danger' : 'warn');
      return '<div class="or-tx-row">' +
        '<span class="or-tx-ic ' + cls + '">' + svgArrowBox(isSell) + '</span>' +
        '<span class="or-tx-kind">' + lbl + '</span>' +
        '<span class="or-tx-meta">' + slashDate(t.tx_date) + ' • ' + esc(t.asset_name) + (t.note ? ' • ' + esc(t.note) : '') + '</span>' +
        '<b class="or-tx-amt">' + fmt(t.amount) + ' <small>تومان</small></b>' +
        '<button type="button" class="or-tx-del" data-or-del-tx="' + esc(t.id) + '">حذف</button>' +
      '</div>';
    }).join('') : '<div style="text-align:center;padding:12px;color:var(--or-muted);font-size:12.5px">تراکنشی ثبت نشده است.</div>';

    root.innerHTML =
      '<main style="max-width:680px;margin:0 auto;padding:14px 14px 110px">' +
        '<div class="or-pf-head">' +
          '<span class="or-lock-badge">' + svgLock() + '<span>فقط مالک</span></span>' +
          '<h1>سرمایه‌گذاری شخصی من</h1>' +
          '<button type="button" id="orPfBack">بازگشت</button>' +
        '</div>' +
        '<div class="or-wrap">' +
          '<div class="or-inv-hero">' +
            '<div class="or-inv-hero-txt">' +
              '<div class="or-hero-label">ارزش کل پرتفوی</div>' +
              '<div class="or-hero-num">' + fmt(d.total_value) + '</div>' +
              '<div class="or-hero-unit">تومان</div>' +
            '</div>' +
            '<i class="or-hero-divider" aria-hidden="true"></i>' +
            '<div class="or-inv-hero-chart">' +
              '<span class="or-pill ' + growthCls + ' or-growth-pill">' + svgArrowBox((d.growth_pct || 0) >= 0) + '<span>' + growthSign + toFa(Math.abs(d.growth_pct || 0)) + '٪</span></span>' +
              heroSparklineSvg(d.trend) +
            '</div>' +
          '</div>' +
          '<div class="or-card or-card-teal">' +
            '<div class="or-sec-head"><h3 class="or-sec-title">ترکیب دارایی</h3><span class="or-sec-ic">' + svgPie() + '</span></div>' +
            '<div class="or-donut-wrap or-mix-wrap">' +
              '<div class="or-legend">' + (mixSegs.length ? mixSegs.map(function (s) {
                return '<div class="or-legend-row"><span class="or-legend-name"><i class="or-legend-dot" style="background:' + s.color + '"></i>' + esc(s.name) + '</span><span class="or-legend-pct">' + toFa(s.pct) + '٪</span></div>';
              }).join('') : '<div style="font-size:12px;color:var(--or-muted)">طلا • دلار • صندوق</div>') + '</div>' +
              '<i class="or-hero-divider" aria-hidden="true"></i>' +
              '<div>' + buildDonutSvg(mixSegs, d.total_value ? '۱۰۰٪' : '۰٪') + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="or-card or-card-gold">' +
            '<div class="or-sec-head"><h3 class="or-sec-title">دارایی‌های شما</h3><span style="font-size:11.5px;color:var(--or-muted)">برای به‌روزرسانی ارزش روی درصد بزنید</span></div>' +
            assetsHtml +
          '</div>' +
          '<div class="or-card">' +
            '<div class="or-sec-head"><h3 class="or-sec-title">آخرین تراکنش‌ها</h3></div>' +
            txHtml +
          '</div>' +
          '<button type="button" id="orPfAddBtn" class="or-btn-gold-solid">' + svgCart() + '<span>ثبت خرید یا فروش</span></button>' +
        '</div>' +
      '</main>' + renderPortfolioModal();

    var backBtn = document.getElementById('orPfBack');
    if (backBtn) backBtn.addEventListener('click', function () { closePortfolio(true); });
    var addBtn = document.getElementById('orPfAddBtn');
    if (addBtn) addBtn.addEventListener('click', function () { portfolioState.modal = { mode: 'txn' }; renderPortfolio(); });
    root.querySelectorAll('[data-or-reval]').forEach(function (el) {
      el.addEventListener('click', function () {
        portfolioState.modal = {
          mode: 'revalue',
          assetId: el.getAttribute('data-or-reval'),
          assetName: el.getAttribute('data-or-reval-name'),
          amount: Number(el.getAttribute('data-or-reval-val')) || 0
        };
        renderPortfolio();
      });
    });
    root.querySelectorAll('[data-or-del-tx]').forEach(function (el) {
      el.addEventListener('click', function () {
        var tid = el.getAttribute('data-or-del-tx');
        apiPortfolio('/api/personal/portfolio/txns/' + encodeURIComponent(tid), { method: 'DELETE' })
          .then(function (res) { portfolioState.data = res; renderPortfolio(); })
          .catch(function (err) { var b = bridge(); if (b && b.toast) b.toast(err.message, 'error'); });
      });
    });

    var closeM = document.getElementById('orPfModalClose');
    if (closeM) closeM.addEventListener('click', function () { portfolioState.modal = null; renderPortfolio(); });
    var amtInp = document.getElementById('orPfAmtInput');
    if (amtInp) {
      amtInp.addEventListener('input', function () {
        var n = parseAmt(amtInp.value);
        amtInp.value = n ? fmt(n) : '';
        var w = document.getElementById('orPfAmtWords');
        if (w) w.textContent = n ? amountWords(n) : '';
      });
    }
    var form = document.getElementById('orPfModalForm');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (portfolioState.saving) return;
        var fd = new FormData(form);
        var amount = parseAmt(fd.get('amount'));
        if (!amount) return;
        portfolioState.saving = true;
        renderPortfolio();
        var payload = {
          kind: String(fd.get('kind') || 'buy'),
          amount: amount,
          tx_date: toEn(String(fd.get('tx_date') || '')).replace(/\//g, '-'),
          note: String(fd.get('note') || ''),
          idempotency_key: 'pf-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
        };
        if (fd.get('asset_id')) payload.asset_id = String(fd.get('asset_id'));
        else {
          payload.asset_kind = String(fd.get('asset_kind') || 'gold');
          if (fd.get('asset_name')) payload.asset_name = String(fd.get('asset_name'));
        }
        apiPortfolio('/api/personal/portfolio/txns', { method: 'POST', body: JSON.stringify(payload) })
          .then(function (res) {
            portfolioState.data = res;
            portfolioState.saving = false;
            portfolioState.modal = null;
            renderPortfolio();
            var b = bridge();
            if (b && b.toast) b.toast('ثبت شد', 'success');
          })
          .catch(function (err) {
            portfolioState.saving = false;
            renderPortfolio();
            var b = bridge();
            if (b && b.toast) b.toast(err.message || 'خطا در ثبت', 'error');
          });
      });
    }
  }

  function stripHomePortfolioCard() {
    if (!bridge()) return;
    // The personal portfolio lives only inside the personal section; remove
    // any legacy home card a cached shell or older script may have injected.
    document.querySelectorAll('.or-portfolio-home-card').forEach(function (el) { el.remove(); });
  }

  function syncOwnerNav() {
    var nav = document.getElementById('bottomNav');
    if (!nav) return;
    nav.querySelectorAll('button[data-nav-id]').forEach(function (btn) {
      if (portfolioState.open) {
        btn.classList.remove('active');
        btn.removeAttribute('aria-current');
      }
    });
  }

  function onAfterRender(currentPage) {
    var b = bridge();
    if (!b) { cleanup(); return; }
    document.documentElement.classList.add('or-owner-active');
    if (portfolioState.open) {
      if (location.hash === '#my-investments') return;
      closePortfolio(false);
    }
    var styledPages = currentPage === 'payments' || currentPage === 'report' || currentPage === 'columns';
    document.documentElement.classList.toggle('or-page-styled', styledPages);
    var main = document.querySelector('#app main');
    if (!main) return;
    main.querySelectorAll('[data-or-panel]').forEach(function (el) { el.remove(); });
    if (currentPage === 'payments') decoratePayments(main, b);
    else if (currentPage === 'report') decorateReport(main, b);
    else if (currentPage === 'columns') decorateColumns(main, b);
    else if (currentPage === 'home') stripHomePortfolioCard();
  }

  function cleanup() {
    portfolioState.open = false;
    portfolioState.data = null;
    portfolioState.modal = null;
    document.documentElement.classList.remove('or-owner-active', 'or-page-styled');
    var root = document.getElementById('orPortfolioRoot');
    if (root) root.remove();
    document.querySelectorAll('[data-or-panel], .or-portfolio-home-card').forEach(function (el) { el.remove(); });
  }

  window.__rasinOwnerUI = {
    onAfterRender: onAfterRender,
    openPortfolio: openPortfolio,
    closePortfolio: closePortfolio,
    cleanup: cleanup
  };

  window.addEventListener('hashchange', function () {
    if (location.hash === '#my-investments' && bridge()) openPortfolio(false);
    else if (portfolioState.open) closePortfolio(false);
  });

  // Initial activation if already rendered
  var initB = bridge();
  if (initB) {
    if (location.hash === '#my-investments') openPortfolio(false);
    else onAfterRender(initB.page);
  }
})();
