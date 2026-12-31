(function(){
  try {
    var pref = localStorage.getItem('rasinTheme') || 'light';
    if (pref !== 'light' && pref !== 'dark' && pref !== 'auto') pref = 'light';
    var isDark = pref === 'dark' || (pref === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', isDark ? '#0b1120' : '#f8fafc');
  } catch (e) {}
})();

setTimeout(function () {
  if (window.__booted) return;
  var app = document.getElementById('app');
  if (!app) return;
  app.innerHTML = '<main><div class="card" style="text-align:center;margin-top:40px">' +
    '<h2>اینترنت خیلی کند است</h2>' +
    '<p>اپ هنوز کامل نیامده. اینترنت را چک کن و دوباره تلاش کن.</p>' +
    '<button type="button" class="primary" id="retryBoot" style="width:100%;min-height:56px">دوباره تلاش کن</button>' +
    '</div></main>';
  var b = document.getElementById('retryBoot');
  if (b) b.addEventListener('click', function () { location.reload(); });
}, 15000);
