/* Knightmare Globe P0 signals panel: reads data/signals.json (cached hourly). */
(function () {
  var el = document.getElementById('signalsBody');
  if (!el) return;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ago(iso) {
    if (!iso) return 'no data yet';
    var m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
    return m < 60 ? m + 'm ago' : Math.round(m / 60) + 'h ago';
  }
  function head(src, extra) {
    return '<div class="sig-head"><a href="' + esc(src.url) + '" target="_blank" rel="noopener">' + esc(src.label) + '</a>' +
      '<span class="sig-meta">' + esc(extra || '') + ' · ' + ago(src.fetchedAt) + (src.stale ? ' · <b class="sig-stale">stale</b>' : '') + '</span></div>';
  }
  function row(href, main, sub) {
    return '<a class="sig-row" href="' + esc(href) + '" target="_blank" rel="noopener"><span>' + esc(main) + '</span><small>' + esc(sub) + '</small></a>';
  }
  fetch('data/signals.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) {
    var s = d.sources || {}, h = '';
    if (s.usgs) h += '<section class="sig">' + head(s.usgs, s.usgs.count + ' M4.5+ / 24h') +
      (s.usgs.items || []).slice(0, 5).map(function (q) { return row(q.url, 'M' + q.mag + ' — ' + q.place, ago(q.time) + (q.tsunami ? ' · tsunami flag' : '')); }).join('') + '</section>';
    if (s.gdacs) h += '<section class="sig">' + head(s.gdacs, s.gdacs.count + ' orange/red alerts') +
      (s.gdacs.items || []).slice(0, 5).map(function (g) { return row(g.url, (g.alert || '').toUpperCase() + ' ' + g.type + ' — ' + g.name, g.country || ''); }).join('') + '</section>';
    if (s.swpc) h += '<section class="sig">' + head(s.swpc, 'space weather') +
      '<div class="sig-stats"><span>Kp <b>' + esc(s.swpc.kp == null ? '—' : s.swpc.kp) + '</b></span>' +
      '<span>R<b>' + esc(s.swpc.scales?.R ?? '—') + '</b> S<b>' + esc(s.swpc.scales?.S ?? '—') + '</b> G<b>' + esc(s.swpc.scales?.G ?? '—') + '</b></span>' +
      '<span>Wind <b>' + esc(s.swpc.solarWindKms == null ? '—' : Math.round(s.swpc.solarWindKms) + ' km/s') + '</b></span></div></section>';
    if (s.nws) h += '<section class="sig">' + head(s.nws, s.nws.place + ' · ' + s.nws.alertCount + ' TX alerts') +
      (s.nws.periods || []).slice(0, 3).map(function (p) { return '<div class="sig-row sig-row--static"><span>' + esc(p.name) + ': ' + esc(p.temp) + '°' + esc(p.unit) + ' — ' + esc(p.short) + '</span><small>' + esc(p.wind) + (p.precip != null ? ' · ' + p.precip + '% precip' : '') + '</small></div>'; }).join('') +
      (s.nws.alerts || []).slice(0, 3).map(function (a) { return '<div class="sig-row sig-row--static sig-alert"><span>' + esc(a.event) + '</span><small>' + esc(a.area) + '</small></div>'; }).join('') + '</section>';
    if (s.gdelt) h += '<section class="sig">' + head(s.gdelt, 'global news signal' + (s.gdelt.tone != null ? ' · tone ' + s.gdelt.tone : '')) +
      (s.gdelt.items || []).slice(0, 5).map(function (a) { return row(a.url, a.title, (a.domain || '') + (a.country ? ' · ' + a.country : '')); }).join('') + '</section>';
    h += '<p class="sig-credit">Data: USGS · GDACS · GDELT Project · NOAA SWPC · National Weather Service. Cached hourly; stale sections keep last good data. Updated ' + esc(ago(d.generatedAt)) + '.</p>';
    el.innerHTML = h || '<p class="sig-credit">Signals unavailable.</p>';
  }).catch(function () { el.innerHTML = '<p class="sig-credit">Signals unavailable — headline stream unaffected.</p>'; });
})();
