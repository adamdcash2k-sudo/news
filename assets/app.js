/* Knightmare Globe — front-end logic.
   Loads data/news.json (regenerated hourly by GitHub Actions), renders the
   interactive globe, headline stream, 7-day forecast and OSINT toolkit. */
(function () {
  'use strict';

  var DESKS = [
    { id: 'geopolitics', label: 'Geopolitics' },
    { id: 'us',          label: 'U.S.' },
    { id: 'world',       label: 'World' },
    { id: 'tech',        label: 'Technology' },
    { id: 'science',     label: 'Science' },
    { id: 'local',       label: 'Local' }
  ];
  var TOOLS = [
    { name: 'OSIRIS', kind: 'Intelligence platform', access: 'Live platform',
      desc: 'Global intelligence platform — live flights, ships, satellites, CCTV, weather and cyber threats, plus browser OSINT tools on a 3D globe.',
      url: 'https://osirisai.live/' },
    { name: 'Flightradar24', kind: 'Aircraft tracking', access: 'Live tracker',
      desc: 'Real-time air traffic worldwide — follow flights, routes and airport movements as they happen.',
      url: 'https://www.flightradar24.com/' },
    { name: 'ADS-B Exchange', kind: 'Aircraft tracking', access: 'Live tracker',
      desc: 'Unfiltered ADS-B flight tracking, including military and government aircraft other trackers hide.',
      url: 'https://globe.adsbexchange.com/' },
    { name: 'VesselFinder', kind: 'Maritime tracking', access: 'Live tracker',
      desc: 'AIS ship tracking — cargo, tanker and naval movements across every major sea lane and strait.',
      url: 'https://www.vesselfinder.com/' },
    { name: 'NASA Worldview', kind: 'Satellite imagery', access: 'Imagery archive',
      desc: 'Browse 1,000+ satellite imagery layers — fires, storms, ice and land change, updated daily.',
      url: 'https://worldview.earthdata.nasa.gov/' },
    { name: 'USGS EarthExplorer', kind: 'Satellite imagery', access: 'Imagery archive',
      desc: 'Search and download Landsat and aerial imagery for any coordinates on Earth.',
      url: 'https://earthexplorer.usgs.gov/' }
  ];

  var state = { desk: 'all', countryCode: null, countryName: null, data: null };
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
      ' · ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  function timeAgo(iso) {
    var ms = Date.now() - new Date(iso).getTime();
    if (isNaN(ms)) return '';
    var m = Math.max(0, Math.round(ms / 60000));
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    var h = Math.floor(m / 60);
    if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
    var d = Math.floor(h / 24);
    return d + (d === 1 ? ' day ago' : ' days ago');
  }

  /* -------------------------------------------------------------- clock */
  function tickClock() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    $('clock').textContent =
      p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()) + ' UTC';
    if (state.data) {
      $('updated').innerHTML = '<span class="dot"></span>Edition updated ' + esc(timeAgo(state.data.generatedAt));
    }
  }
  setInterval(tickClock, 1000);
  tickClock();

  /* ------------------------------------------------------------ toolkit */
  $('toolkitGrid').innerHTML = TOOLS.map(function (t) {
    return '<a class="tool-card" href="' + esc(t.url) + '" target="_blank" rel="noopener noreferrer">' +
      '<div class="tool-kind">' + esc(t.kind) + '</div>' +
      '<div class="tool-name">' + esc(t.name) + '</div>' +
      '<p class="tool-desc">' + esc(t.desc) + '</p>' +
      '<span class="tool-access">' + esc(t.access) + ' &#8599;</span></a>';
  }).join('');

  /* ------------------------------------------------------------- ticker */
  function renderTicker(data) {
    var items = [];
    DESKS.forEach(function (desk) {
      (data.desks[desk.id] || []).slice(0, 3).forEach(function (s) {
        items.push('<b>' + esc(desk.label.toUpperCase()) + '</b>&nbsp;&nbsp;' + esc(s.title));
      });
    });
    var seq = items.join('&nbsp;&nbsp;&nbsp;&#9670;&nbsp;&nbsp;&nbsp;') + '&nbsp;&nbsp;&nbsp;&#9670;&nbsp;&nbsp;&nbsp;';
    $('tickerTrack').innerHTML = seq + seq; // duplicated for a seamless loop
  }

  /* --------------------------------------------------------------- tabs */
  function renderTabs(data) {
    var total = DESKS.reduce(function (n, d) { return n + (data.desks[d.id] || []).length; }, 0);
    var tabs = [{ id: 'all', label: 'All Desks', n: total }].concat(
      DESKS.map(function (d) { return { id: d.id, label: d.label, n: (data.desks[d.id] || []).length }; })
    );
    $('deskTabs').innerHTML = tabs.map(function (t) {
      return '<button class="desk-tab" data-desk="' + t.id + '" aria-pressed="' +
        (state.desk === t.id) + '">' + esc(t.label) + '<span class="n">' + t.n + '</span></button>';
    }).join('');
    Array.prototype.forEach.call($('deskTabs').querySelectorAll('.desk-tab'), function (btn) {
      btn.addEventListener('click', function () {
        state.desk = btn.getAttribute('data-desk');
        renderTabs(state.data);
        renderStream();
      });
    });
  }

  /* -------------------------------------------------------------- chips */
  function renderChips(data) {
    var top = (data.countries || []).slice(0, 14);
    $('countryChips').innerHTML = top.map(function (c) {
      return '<button class="chip" data-code="' + esc(c.code) + '" data-name="' + esc(c.name) +
        '" aria-pressed="' + (state.countryCode === c.code) + '">' +
        esc(c.name) + '<span class="n">' + c.count + '</span></button>';
    }).join('');
    Array.prototype.forEach.call($('countryChips').querySelectorAll('.chip'), function (btn) {
      btn.addEventListener('click', function () {
        var code = btn.getAttribute('data-code');
        if (state.countryCode === code) setCountryFilter(null, null);
        else setCountryFilter(code, btn.getAttribute('data-name'));
      });
    });
    $('clearFilter').hidden = !state.countryCode;
  }
  $('clearFilter').addEventListener('click', function () { setCountryFilter(null, null); });

  function setCountryFilter(code, name) {
    state.countryCode = code;
    state.countryName = name;
    if (state.data) renderChips(state.data);
    renderStream();
    if (code) {
      document.querySelector('.stream').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /* ------------------------------------------------------------- stream */
  var observer = ('IntersectionObserver' in window)
    ? new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { e.target.classList.add('in'); observer.unobserve(e.target); }
        });
      }, { threshold: 0.04, rootMargin: '0px 0px -4% 0px' })
    : null;
  function reveal(els) {
    Array.prototype.forEach.call(els, function (el, i) {
      el.style.animationDelay = Math.min(i, 12) * 45 + 'ms';
      if (observer) observer.observe(el); else el.classList.add('in');
    });
  }

  function storyRow(story, deskLabel) {
    var meta = ['<span class="src">' + esc(story.source) + '</span>'];
    if (story.country) meta.push('<span class="country">' + esc(story.country) + '</span>');
    meta.push('<span>' + esc(deskLabel) + '</span>');
    var when = fmtDate(story.publishedAt);
    if (when) meta.push('<span>' + esc(when) + '</span>');
    return '<a class="story-row" href="' + esc(story.url) + '" target="_blank" rel="noopener noreferrer">' +
      '<div class="story-meta">' + meta.join('<span class="sep">/</span>') + '</div>' +
      '<div class="story-title">' + esc(story.title) + '</div></a>';
  }

  function renderStream() {
    var data = state.data;
    if (!data) return;
    var desks = DESKS.filter(function (d) { return state.desk === 'all' || state.desk === d.id; });
    var shown = 0;
    var html = '';
    desks.forEach(function (desk) {
      var stories = (data.desks[desk.id] || []).filter(function (s) {
        return !state.countryCode || s.countryCode === state.countryCode;
      });
      if (!stories.length) return;
      shown += stories.length;
      html += '<div class="desk-section"><div class="desk-section-head"><h3>' + esc(desk.label) +
        '</h3><span class="count">' + stories.length + ' headlines</span></div>' +
        stories.map(function (s) { return storyRow(s, desk.label); }).join('') + '</div>';
    });
    if (!shown) {
      html = '<div class="empty-state"><p>No headlines match this filter in the current edition.</p>' +
        '<button id="emptyClear">Show the full briefing</button></div>';
    }
    $('streamBody').innerHTML = html;
    var clear = $('emptyClear');
    if (clear) clear.addEventListener('click', function () {
      state.desk = 'all'; setCountryFilter(null, null); renderTabs(state.data);
    });
    $('streamTitle').textContent = state.countryName
      ? 'Briefing — ' + state.countryName
      : 'The Briefing';
    $('streamSub').textContent = shown + ' headlines shown' +
      (state.countryName ? ' · filtered to ' + state.countryName : ' · 6 desks · zero duplicates');
    reveal($('streamBody').querySelectorAll('.story-row'));
  }

  /* ----------------------------------------------------------- forecast */
  function renderForecast(data) {
    var byDesk = {};
    (data.forecast || []).forEach(function (f) { byDesk[f.desk] = f.threads || []; });
    $('forecastBody').innerHTML = DESKS.map(function (desk) {
      var threads = byDesk[desk.id] || [];
      var max = threads.reduce(function (m, t) { return Math.max(m, t.count); }, 1);
      var body = threads.length ? threads.map(function (t) {
        return '<div class="thread"><div class="thread-top">' +
          '<span class="thread-topic">' + esc(t.topic) + '</span>' +
          '<span class="thread-count">&times;' + t.count + '</span></div>' +
          '<div class="thread-bar"><i data-w="' + Math.round((t.count / max) * 100) + '"></i></div>' +
          '<p class="thread-note">' + esc(t.note) + '</p></div>';
      }).join('') : '<p class="forecast-empty">No dominant thread in this edition.</p>';
      return '<div class="forecast-card"><h3>' + esc(desk.label) + '</h3>' + body + '</div>';
    }).join('');
    reveal($('forecastBody').querySelectorAll('.forecast-card'));
    requestAnimationFrame(function () {
      Array.prototype.forEach.call($('forecastBody').querySelectorAll('.thread-bar i'), function (bar) {
        bar.style.width = bar.getAttribute('data-w') + '%';
      });
    });
  }

  /* -------------------------------------------------------------- globe */
  function intensityColor(count, max) {
    if (!count) return 'rgba(32,32,38,0.92)';
    var t = Math.log(1 + count) / Math.log(1 + max); // 0..1, log-scaled
    var r = Math.round(90 + 165 * t);
    var g = Math.round(14 + 16 * (1 - t));
    var b = Math.round(20 + 18 * (1 - t));
    return 'rgba(' + r + ',' + g + ',' + b + ',' + (0.55 + 0.45 * t).toFixed(2) + ')';
  }

  function initGlobe(data) {
    var el = $('globe');
    if (typeof Globe === 'undefined') throw new Error('globe.gl failed to load');
    var byCode = {};
    (data.countries || []).forEach(function (c) { byCode[c.code] = c; });
    var max = (data.countries || []).reduce(function (m, c) { return Math.max(m, c.count); }, 1);

    var world = Globe()(el)
      .backgroundColor('rgba(0,0,0,0)')
      .showAtmosphere(true)
      .atmosphereColor('#e01b24')
      .atmosphereAltitude(0.16)
      .polygonCapColor(function (f) {
        var c = byCode[String(f.id)];
        return intensityColor(c ? c.count : 0, max);
      })
      .polygonSideColor(function () { return 'rgba(90,10,14,0.55)'; })
      .polygonStrokeColor(function (f) {
        return byCode[String(f.id)] ? 'rgba(255,46,58,0.75)' : 'rgba(70,70,82,0.5)';
      })
      .polygonAltitude(function (f) {
        var c = byCode[String(f.id)];
        return c ? 0.008 + Math.min(c.count, 20) * 0.0016 : 0.004;
      })
      .polygonLabel(function (f) {
        var c = byCode[String(f.id)];
        var name = (f.properties && f.properties.name) || (c && c.name) || 'Unknown';
        return '<b>' + esc(name) + '</b>' +
          (c ? '<br>' + c.count + (c.count === 1 ? ' headline' : ' headlines') + ' — click to filter'
             : '<br>No headlines this edition');
      })
      .onPolygonClick(function (f) {
        var c = byCode[String(f.id)];
        if (c) setCountryFilter(c.code, c.name);
      })
      .pointsData(data.countries || [])
      .pointLat('lat').pointLng('lng')
      .pointColor(function () { return '#ff2e3a'; })
      .pointAltitude(0.02)
      .pointRadius(function (c) { return 0.22 + Math.min(c.count, 20) * 0.035; })
      .pointLabel(function (c) {
        return '<b>' + esc(c.name) + '</b><br>' + c.count +
          (c.count === 1 ? ' headline' : ' headlines') + ' — click to filter';
      })
      .onPointClick(function (c) { setCountryFilter(c.code, c.name); })
      .ringsData(data.countries || [])
      .ringLat('lat').ringLng('lng')
      .ringColor(function () {
        return function (t) { return 'rgba(255,46,58,' + (1 - t).toFixed(2) + ')'; };
      })
      .ringMaxRadius(function (c) { return 2.2 + Math.min(c.count, 20) * 0.22; })
      .ringPropagationSpeed(1.6)
      .ringRepeatPeriod(1400)
      .labelsData(data.countries || [])
      .labelLat('lat').labelLng('lng')
      .labelText(function (c) { return String(c.count); })
      .labelSize(0.85)
      .labelDotRadius(0.32)
      .labelColor(function () { return 'rgba(255,255,255,0.92)'; })
      .labelResolution(2)
      .onLabelClick(function (c) { setCountryFilter(c.code, c.name); });

    try { world.globeMaterial().color.set(0x0a0a0d); } catch (e) { /* default material */ }

    // Country polygons (world-atlas TopoJSON via CDN).
    fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json')
      .then(function (r) { if (!r.ok) throw new Error('atlas ' + r.status); return r.json(); })
      .then(function (topo) {
        var features = topojson.feature(topo, topo.objects.countries).features;
        world.polygonsData(features);
      })
      .catch(function (err) { console.warn('Country polygons unavailable:', err); });

    // Sizing + gentle auto-rotation that pauses on interaction.
    function resize() {
      var wrap = $('globeWrap');
      world.width(wrap.clientWidth).height(wrap.clientHeight);
    }
    resize();
    window.addEventListener('resize', resize);

    var controls = world.controls();
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.55;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 160;
    controls.maxDistance = 520;
    var idleTimer = null;
    controls.addEventListener('start', function () {
      controls.autoRotate = false;
      if (idleTimer) clearTimeout(idleTimer);
    });
    controls.addEventListener('end', function () {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(function () { controls.autoRotate = true; }, 8000);
    });
    world.pointOfView({ lat: 24, lng: -30, altitude: 2.15 }, 0);
  }

  /* ---------------------------------------------------------------- boot */
  fetch('data/news.json?v=' + Math.floor(Date.now() / 3600000))
    .then(function (r) { if (!r.ok) throw new Error('news.json ' + r.status); return r.json(); })
    .then(function (data) {
      state.data = data;
      var total = DESKS.reduce(function (n, d) { return n + (data.desks[d.id] || []).length; }, 0);
      $('hudHeadlines').textContent = total;
      $('hudCountries').textContent = (data.countries || []).length + ' countries';
      renderTicker(data);
      renderTabs(data);
      renderChips(data);
      renderStream();
      renderForecast(data);
      tickClock();
      try {
        initGlobe(data);
      } catch (err) {
        console.warn('Globe unavailable:', err);
        $('globeFallback').hidden = false;
        $('globeHint').hidden = true;
      }
    })
    .catch(function (err) {
      console.error(err);
      $('updated').textContent = 'Edition failed to load';
      $('streamBody').innerHTML =
        '<div class="empty-state"><p>The latest edition could not be loaded. ' +
        'It regenerates hourly — try refreshing in a few minutes.</p></div>';
      $('globeFallback').hidden = false;
    });
})();
