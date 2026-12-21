/* Knightmare Globe — front-end logic.
   One-screen shell: sidebar topic menu + story list, globe filling the
   rest of the viewport. Hovering a country floats its headlines in a card
   at the cursor; clicking pins the card and filters the sidebar list.
   Data: data/news.json, regenerated hourly by GitHub Actions. */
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
    { name: 'OSIRIS', url: 'https://osirisai.live/', lead: true,
      desc: 'Global intelligence platform — live flights, ships, satellites, CCTV, weather and cyber threats, plus browser OSINT tools on a 3D globe.' },
    { name: 'Flightradar24', url: 'https://www.flightradar24.com/',
      desc: 'Real-time air traffic worldwide.' },
    { name: 'ADS-B Exchange', url: 'https://globe.adsbexchange.com/',
      desc: 'Unfiltered ADS-B flight tracking, including military aircraft.' },
    { name: 'VesselFinder', url: 'https://www.vesselfinder.com/',
      desc: 'AIS ship tracking across every major sea lane.' },
    { name: 'NASA Worldview', url: 'https://worldview.earthdata.nasa.gov/',
      desc: 'Satellite imagery layers — fires, storms, ice, land change.' },
    { name: 'USGS EarthExplorer', url: 'https://earthexplorer.usgs.gov/',
      desc: 'Search and download Landsat and aerial imagery.' }
  ];

  var state = {
    desk: 'all',
    pinnedCode: null,      // country pinned by click / chip (filters list)
    pinnedName: null,
    hoverCode: null,       // country currently hovered on the globe
    cardCode: null,        // country shown in the floating card
    data: null,
    world: null,
    polygons: null
  };
  var globeCounts = {};    // code -> {code,name,lat,lng,count} for active desk
  var globeMax = 1;

  var $ = function (id) { return document.getElementById(id); };
  var canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  var isPhone = window.matchMedia('(max-width: 1023px)');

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
  function deskLabel(id) {
    for (var i = 0; i < DESKS.length; i++) if (DESKS[i].id === id) return DESKS[i].label;
    return id;
  }

  /* ---------------------------------------------------------- derivations */
  // All stories flattened with their desk, newest first within a country.
  function countryStories(code, deskId) {
    var out = [];
    DESKS.forEach(function (desk) {
      if (deskId !== 'all' && desk.id !== deskId) return;
      (state.data.desks[desk.id] || []).forEach(function (s) {
        if (s.countryCode === code) out.push({ story: s, deskId: desk.id });
      });
    });
    out.sort(function (a, b) {
      return new Date(b.story.publishedAt || 0) - new Date(a.story.publishedAt || 0);
    });
    return out;
  }
  function countryName(code) {
    var list = state.data.countries || [];
    for (var i = 0; i < list.length; i++) if (list[i].code === code) return list[i].name;
    var found = countryStories(code, 'all');
    return found.length ? (found[0].story.country || code) : code;
  }
  // Per-country counts for a desk, with marker coordinates from the edition.
  function countsForDesk(deskId) {
    var meta = {};
    (state.data.countries || []).forEach(function (c) { meta[c.code] = c; });
    var counts = {};
    DESKS.forEach(function (desk) {
      if (deskId !== 'all' && desk.id !== deskId) return;
      (state.data.desks[desk.id] || []).forEach(function (s) {
        if (!s.countryCode) return;
        if (!counts[s.countryCode]) {
          var m = meta[s.countryCode] || {};
          counts[s.countryCode] = {
            code: s.countryCode,
            name: m.name || s.country || s.countryCode,
            lat: m.lat, lng: m.lng, count: 0
          };
        }
        counts[s.countryCode].count++;
      });
    });
    return counts;
  }
  function deskTotal(deskId) {
    if (deskId === 'all') {
      return DESKS.reduce(function (n, d) { return n + (state.data.desks[d.id] || []).length; }, 0);
    }
    return (state.data.desks[deskId] || []).length;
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
  $('toolkitLinks').innerHTML = TOOLS.map(function (t) {
    return '<a class="tool-link' + (t.lead ? ' tool-link--lead' : '') + '" href="' + esc(t.url) +
      '" target="_blank" rel="noopener noreferrer" title="' + esc(t.desc) + '">' +
      '<span>' + esc(t.name) + '</span><span class="arr">&#8599;</span></a>';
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
    $('tickerTrack').innerHTML = seq + seq;
  }

  /* ---------------------------------------------------------- topic menu */
  function renderMenu() {
    var items = [{ id: 'all', label: 'All Desks' }].concat(DESKS);
    $('topicMenu').innerHTML = items.map(function (t) {
      return '<button class="topic-btn" type="button" data-desk="' + t.id + '" aria-pressed="' +
        (state.desk === t.id) + '"><span>' + esc(t.label) + '</span>' +
        '<span class="n">' + deskTotal(t.id) + '</span></button>';
    }).join('');
    Array.prototype.forEach.call($('topicMenu').querySelectorAll('.topic-btn'), function (btn) {
      btn.addEventListener('click', function () { setDesk(btn.getAttribute('data-desk')); });
    });
  }

  function setDesk(deskId) {
    if (state.desk === deskId) return;
    state.desk = deskId;
    renderMenu();
    renderChips();
    renderStream();
    updateHud();
    refreshGlobe();
    if (state.cardCode) { renderCard(state.cardCode); clampCard(); } // keep card in sync with desk
  }

  /* --------------------------------------------------------------- chips */
  function renderChips() {
    var counts = countsForDesk(state.desk);
    var top = Object.keys(counts).map(function (k) { return counts[k]; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, 16);
    $('countryChips').innerHTML = top.map(function (c) {
      return '<button class="chip" type="button" data-code="' + esc(c.code) +
        '" aria-pressed="' + (state.pinnedCode === c.code) + '">' +
        esc(c.name) + '<span class="n">' + c.count + '</span></button>';
    }).join('');
    Array.prototype.forEach.call($('countryChips').querySelectorAll('.chip'), function (btn) {
      btn.addEventListener('click', function () {
        var code = btn.getAttribute('data-code');
        if (state.pinnedCode === code) unpin();
        else pinCountry(code, 'chip');
      });
    });
  }

  /* ---------------------------------------------------------- story list */
  function storyRow(story, deskId, cls) {
    var meta = ['<span class="src">' + esc(story.source) + '</span>'];
    if (story.country) meta.push('<span class="country">' + esc(story.country) + '</span>');
    if (state.desk === 'all' || cls === 'card-row') meta.push('<span>' + esc(deskLabel(deskId)) + '</span>');
    var when = fmtDate(story.publishedAt);
    if (when) meta.push('<span>' + esc(when) + '</span>');
    return '<a class="' + cls + '" href="' + esc(story.url) + '" target="_blank" rel="noopener noreferrer">' +
      '<div class="story-meta">' + meta.join('<span class="sep">/</span>') + '</div>' +
      '<div class="story-title">' + esc(story.title) + '</div></a>';
  }

  function renderStream() {
    var data = state.data;
    if (!data) return;
    var desks = DESKS.filter(function (d) { return state.desk === 'all' || state.desk === d.id; });
    var shown = 0;
    var html = '';

    function section(desk, stories) {
      if (!stories.length) return '';
      shown += stories.length;
      return '<div class="desk-section"><div class="desk-section-head"><h3>' + esc(desk.label) +
        '</h3><span class="count">' + stories.length + ' headlines</span></div>' +
        stories.map(function (s) { return storyRow(s, desk.id, 'story-row'); }).join('') + '</div>';
    }

    desks.forEach(function (desk) {
      var stories = (data.desks[desk.id] || []).filter(function (s) {
        return !state.pinnedCode || s.countryCode === state.pinnedCode;
      });
      html += section(desk, stories);
    });

    // Pinned country has nothing in the active desk: fall back to its
    // headlines from every desk rather than showing an empty list.
    if (!shown && state.pinnedCode && state.desk !== 'all') {
      var fallback = countryStories(state.pinnedCode, 'all');
      if (fallback.length) {
        html = '<p class="fallback-note">No ' + esc(deskLabel(state.desk)) + ' headlines for ' +
          esc(state.pinnedName) + ' this edition — showing its headlines from all desks.</p>';
        DESKS.forEach(function (desk) {
          html += section(desk, fallback.filter(function (f) { return f.deskId === desk.id; })
            .map(function (f) { return f.story; }));
        });
      }
    }

    if (!shown) {
      html = '<div class="empty-state"><p>No headlines match this filter in the current edition.</p>' +
        '<button id="emptyClear" type="button">Show the full briefing</button></div>';
    }
    $('streamBody').innerHTML = html;
    $('streamBody').scrollTop = 0;
    var clear = $('emptyClear');
    if (clear) clear.addEventListener('click', function () {
      state.desk = 'all';
      unpin();
      renderMenu(); renderChips(); renderStream(); updateHud(); refreshGlobe();
    });

    $('streamTitle').textContent = state.pinnedName
      ? 'Briefing — ' + state.pinnedName
      : (state.desk === 'all' ? 'The Briefing' : deskLabel(state.desk));
    $('streamSub').textContent = shown + ' headlines shown' +
      (state.pinnedName ? ' · ' + state.pinnedName : '') +
      (state.desk === 'all' ? ' · 6 desks' : ' · ' + deskLabel(state.desk)) +
      ' · zero duplicates';

    var bar = $('filterBar');
    bar.hidden = !state.pinnedCode;
    if (state.pinnedCode) $('filterName').textContent = state.pinnedName;

    Array.prototype.forEach.call($('streamBody').querySelectorAll('.story-row'), function (el, i) {
      el.style.animationDelay = Math.min(i, 14) * 40 + 'ms';
      el.classList.add('in');
    });
  }
  $('filterClear').addEventListener('click', unpin);

  /* ------------------------------------------------------------ forecast */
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
      return '<div class="forecast-desk"><h3>' + esc(desk.label) + '</h3>' + body + '</div>';
    }).join('');
    requestAnimationFrame(function () {
      Array.prototype.forEach.call($('forecastBody').querySelectorAll('.thread-bar i'), function (bar) {
        bar.style.width = bar.getAttribute('data-w') + '%';
      });
    });
  }

  /* ----------------------------------------------------------------- HUD */
  function updateHud() {
    var counts = countsForDesk(state.desk);
    $('hudCountries').textContent = Object.keys(counts).length + ' countries';
    $('hudHeadlines').textContent = deskTotal(state.desk);
  }

  /* ------------------------------------------------- floating story card */
  var card = $('storyCard');
  var wrap = $('globeWrap');
  var mouse = { x: 0, y: 0 };       // cursor pos relative to globe wrap
  var cardHovered = false;
  var hideTimer = null;

  function cardStories(code) {
    // Respect the active desk; if the country has nothing there, fall back
    // to all desks (with a note) instead of an empty card.
    var inDesk = countryStories(code, state.desk);
    if (inDesk.length || state.desk === 'all') return { list: inDesk, fallback: false };
    return { list: countryStories(code, 'all'), fallback: true };
  }

  function renderCard(code) {
    var name = countryName(code);
    var result = cardStories(code);
    var pinned = state.pinnedCode === code;
    var sub = result.list.length + (result.list.length === 1 ? ' headline' : ' headlines') +
      (result.fallback ? ' · all desks'
        : state.desk === 'all' ? ' · this edition'
        : ' · ' + deskLabel(state.desk));
    card.innerHTML =
      '<div class="card-head"><div class="card-head-text">' +
        '<div class="card-country">' + esc(name) + '</div>' +
        '<div class="card-sub">' + esc(sub) + '</div>' +
      '</div>' +
      (pinned ? '<button class="card-close" type="button" aria-label="Unpin ' + esc(name) + '">&times;</button>' : '') +
      '</div>' +
      (result.fallback
        ? '<p class="card-note">No ' + esc(deskLabel(state.desk)) + ' headlines here this edition — showing all desks.</p>'
        : '') +
      '<div class="card-list">' +
        result.list.map(function (f) { return storyRow(f.story, f.deskId, 'card-row'); }).join('') +
      '</div>' +
      '<div class="card-foot">' +
        (pinned ? 'Pinned · click ocean or &times; to clear'
                : 'Click country to pin · headlines open at publisher') +
      '</div>';
    var close = card.querySelector('.card-close');
    if (close) close.addEventListener('click', function (e) {
      e.stopPropagation();
      unpin();
    });
  }

  function positionCard(x, y) {
    if (isPhone.matches) { card.style.left = ''; card.style.top = ''; return; }
    var w = card.offsetWidth, h = card.offsetHeight;
    var wrapW = wrap.clientWidth, wrapH = wrap.clientHeight;
    var left = x + 20;
    var top = y + 18;
    if (left + w > wrapW - 8) left = x - w - 20;          // flip left of cursor
    if (top + h > wrapH - 8) top = y - h - 14;            // flip above cursor
    left = Math.max(8, Math.min(left, wrapW - w - 8));
    top = Math.max(8, Math.min(top, wrapH - h - 8));
    card.style.left = left + 'px';
    card.style.top = top + 'px';
  }

  function showCard(code, x, y) {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    if (state.cardCode !== code) {
      state.cardCode = code;
      renderCard(code);
    }
    card.hidden = false;
    // Next frame so the entrance transition runs from the hidden state.
    requestAnimationFrame(function () { card.classList.add('show'); });
    positionCard(x, y);
    pauseRotation();
  }

  function hideCard() {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    state.cardCode = null;
    card.classList.remove('show');
    card.hidden = true;
    scheduleRotation();
  }

  function scheduleHide() {
    if (state.pinnedCode) return; // pinned card stays until unpinned
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      if (!cardHovered && !state.hoverCode) hideCard();
    }, 380);
  }

  card.addEventListener('mouseenter', function () {
    cardHovered = true;
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
  });
  card.addEventListener('mouseleave', function () {
    cardHovered = false;
    scheduleHide();
  });

  /* --------------------------------------------------------- pin / unpin */
  function clampCard() {
    if (isPhone.matches || card.hidden) return;
    var left = parseFloat(card.style.left) || 8;
    var top = parseFloat(card.style.top) || 8;
    card.style.left = Math.max(8, Math.min(left, wrap.clientWidth - card.offsetWidth - 8)) + 'px';
    card.style.top = Math.max(8, Math.min(top, wrap.clientHeight - card.offsetHeight - 8)) + 'px';
  }

  function pinCountry(code, source, x, y) {
    state.pinnedCode = code;
    state.pinnedName = countryName(code);
    state.cardCode = null; // force re-render with pinned chrome (×, footer)
    renderChips();
    renderStream();
    refreshGlobe();
    // Rotate the globe to face the pinned country.
    var meta = (state.data.countries || []).filter(function (c) { return c.code === code; })[0];
    if (state.world && meta && typeof meta.lat === 'number') {
      var pov = state.world.pointOfView();
      state.world.pointOfView({ lat: meta.lat, lng: meta.lng, altitude: pov.altitude }, 850);
    }
    if (source === 'chip') {
      // Anchor the card bottom-left, above the chips strip.
      showCard(code, 14, wrap.clientHeight);
      if (!isPhone.matches) {
        card.style.left = '14px';
        card.style.top = Math.max(8, wrap.clientHeight - card.offsetHeight - 64) + 'px';
      }
    } else {
      showCard(code, typeof x === 'number' ? x : mouse.x, typeof y === 'number' ? y : mouse.y);
    }
  }

  function unpin() {
    var was = state.pinnedCode;
    if (!was) { hideCard(); return; }
    state.pinnedCode = null;
    state.pinnedName = null;
    renderChips();
    renderStream();
    refreshGlobe();
    // If the cursor is already over a different story country, hand the
    // card over to it; otherwise the card goes away with the pin.
    if (canHover.matches && state.hoverCode && state.hoverCode !== was &&
        hasStories(state.hoverCode) && !cardHovered) {
      state.cardCode = null;
      showCard(state.hoverCode, mouse.x, mouse.y);
    } else {
      hideCard();
    }
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') unpin();
  });

  /* --------------------------------------------------------------- globe */
  var idleTimer = null;
  function pauseRotation() {
    if (!state.world) return;
    state.world.controls().autoRotate = false;
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  }
  function scheduleRotation() {
    if (!state.world || state.cardCode) return;
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (state.world && !state.cardCode) state.world.controls().autoRotate = true;
    }, 8000);
  }

  function intensityColor(count, max) {
    if (!count) return 'rgba(32,32,38,0.92)';
    var t = Math.log(1 + count) / Math.log(1 + max);
    var r = Math.round(90 + 165 * t);
    var g = Math.round(14 + 16 * (1 - t));
    var b = Math.round(20 + 18 * (1 - t));
    return 'rgba(' + r + ',' + g + ',' + b + ',' + (0.55 + 0.45 * t).toFixed(2) + ')';
  }

  // Push the active desk's counts into markers + polygon shading.
  function refreshGlobe() {
    globeCounts = countsForDesk(state.desk);
    globeMax = Object.keys(globeCounts).reduce(function (m, k) {
      return Math.max(m, globeCounts[k].count);
    }, 1);
    if (!state.world) return;
    var pts = Object.keys(globeCounts).map(function (k) { return globeCounts[k]; })
      .filter(function (c) { return typeof c.lat === 'number' && typeof c.lng === 'number'; });
    state.world
      .pointsData(pts)
      .ringsData(pts)
      .labelsData(pts)
      .polygonCapColor(function (f) {
        var c = globeCounts[String(f.id)];
        return intensityColor(c ? c.count : 0, globeMax);
      })
      .polygonStrokeColor(function (f) {
        var id = String(f.id);
        if (id === state.pinnedCode) return 'rgba(255,255,255,0.95)';
        return globeCounts[id] ? 'rgba(255,46,58,0.75)' : 'rgba(70,70,82,0.5)';
      })
      .polygonAltitude(function (f) {
        var c = globeCounts[String(f.id)];
        return c ? 0.008 + Math.min(c.count, 20) * 0.0016 : 0.004;
      });
  }

  function hasStories(code) {
    return countryStories(code, 'all').length > 0;
  }

  function onHoverCountry(code) {
    state.hoverCode = code;
    $('globe').style.cursor = code && hasStories(code) ? 'pointer' : '';
    if (!canHover.matches || dragging) return;
    if (state.pinnedCode) return; // pinned card wins; hover waits
    if (code && hasStories(code)) {
      showCard(code, mouse.x, mouse.y);
    } else {
      scheduleHide();
    }
  }

  var dragging = false;
  var downPos = null;
  var lastHitClick = 0;

  function isDragClick(event) {
    if (!downPos || !event || typeof event.clientX !== 'number') return false;
    var dx = event.clientX - downPos.x, dy = event.clientY - downPos.y;
    return (dx * dx + dy * dy) > 36; // moved > 6px: it was a drag, not a click
  }

  function onCountryClick(code, event) {
    lastHitClick = Date.now();
    if (isDragClick(event) || !code || !hasStories(code)) return;
    var rect = wrap.getBoundingClientRect();
    var x = event && typeof event.clientX === 'number' ? event.clientX - rect.left : mouse.x;
    var y = event && typeof event.clientY === 'number' ? event.clientY - rect.top : mouse.y;
    if (state.pinnedCode === code) unpin();
    else pinCountry(code, 'globe', x, y);
  }

  function initGlobe() {
    var el = $('globe');
    if (typeof Globe === 'undefined') throw new Error('globe.gl failed to load');
    var noLabel = function () { return ''; }; // our own card replaces tooltips

    var world = Globe()(el)
      .backgroundColor('rgba(0,0,0,0)')
      .showAtmosphere(true)
      .atmosphereColor('#e01b24')
      .atmosphereAltitude(0.16)
      .polygonSideColor(function () { return 'rgba(90,10,14,0.55)'; })
      .polygonLabel(noLabel)
      .onPolygonHover(function (f) { onHoverCountry(f ? String(f.id) : null); })
      .onPolygonClick(function (f, event) { onCountryClick(f ? String(f.id) : null, event); })
      .pointLat('lat').pointLng('lng')
      .pointColor(function () { return '#ff2e3a'; })
      .pointAltitude(0.02)
      .pointRadius(function (c) { return 0.22 + Math.min(c.count, 20) * 0.035; })
      .pointLabel(noLabel)
      .onPointHover(function (c) { onHoverCountry(c ? c.code : null); })
      .onPointClick(function (c, event) { onCountryClick(c ? c.code : null, event); })
      .ringLat('lat').ringLng('lng')
      .ringColor(function () {
        return function (t) { return 'rgba(255,46,58,' + (1 - t).toFixed(2) + ')'; };
      })
      .ringMaxRadius(function (c) { return 2.2 + Math.min(c.count, 20) * 0.22; })
      .ringPropagationSpeed(1.6)
      .ringRepeatPeriod(1400)
      .labelLat('lat').labelLng('lng')
      .labelText(function (c) { return String(c.count); })
      .labelSize(0.85)
      .labelDotRadius(0.32)
      .labelColor(function () { return 'rgba(255,255,255,0.92)'; })
      .labelResolution(2)
      .labelLabel(noLabel)
      .onLabelHover(function (c) { onHoverCountry(c ? c.code : null); })
      .onLabelClick(function (c, event) { onCountryClick(c ? c.code : null, event); });

    state.world = world;
    try { world.globeMaterial().color.set(0x0a0a0d); } catch (e) { /* default material */ }

    fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json')
      .then(function (r) { if (!r.ok) throw new Error('atlas ' + r.status); return r.json(); })
      .then(function (topo) {
        state.polygons = topojson.feature(topo, topo.objects.countries).features;
        world.polygonsData(state.polygons);
        refreshGlobe();
      })
      .catch(function (err) { console.warn('Country polygons unavailable:', err); });

    function resize() {
      world.width(wrap.clientWidth).height(wrap.clientHeight);
    }
    resize();
    window.addEventListener('resize', resize);
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(wrap);

    var controls = world.controls();
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.55;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 160;
    controls.maxDistance = 520;
    controls.addEventListener('start', function () {
      dragging = true;
      pauseRotation();
      if (!state.pinnedCode) hideCard(); // card would detach from its country
    });
    controls.addEventListener('end', function () {
      dragging = false;
      scheduleRotation();
    });
    world.pointOfView({ lat: 24, lng: -30, altitude: 2.15 }, 0);
    refreshGlobe();
  }

  /* ------------------------------------------- pointer tracking on globe */
  wrap.addEventListener('pointerdown', function (e) {
    downPos = { x: e.clientX, y: e.clientY };
  });
  wrap.addEventListener('mousemove', function (e) {
    var rect = wrap.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
    // Card trails the cursor while hovering (not while pinned or read).
    if (state.cardCode && !state.pinnedCode && !cardHovered && canHover.matches) {
      positionCard(mouse.x, mouse.y);
    }
  });
  wrap.addEventListener('mouseleave', function () {
    state.hoverCode = null;
    scheduleHide();
  });
  wrap.addEventListener('click', function (e) {
    // Clicking empty ocean unpins. Ignore drags, card/chip clicks, and
    // clicks that just hit a country (handled by globe.gl callbacks).
    if (isDragClick(e)) return;
    if (Date.now() - lastHitClick < 120) return;
    if (e.target.closest('.story-card, .chips-overlay, button, a')) return;
    if (state.pinnedCode) unpin();
  });

  /* ---------------------------------------------------------------- boot */
  fetch('data/news.json?v=' + Math.floor(Date.now() / 3600000))
    .then(function (r) { if (!r.ok) throw new Error('news.json ' + r.status); return r.json(); })
    .then(function (data) {
      state.data = data;
      renderTicker(data);
      renderMenu();
      renderChips();
      renderStream();
      renderForecast(data);
      updateHud();
      tickClock();
      try {
        initGlobe();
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
