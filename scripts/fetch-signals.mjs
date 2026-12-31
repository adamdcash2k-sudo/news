// Knightmare Globe P0 signals: USGS, GDACS, GDELT, NOAA SWPC, NWS.
// Zero-dependency Node 20+. Scheduled fetch -> data/signals.json -> UI.
// Stale fallback: any source that fails keeps its previous cached section.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'data', 'signals.json');
const UA = 'KnightmareGlobe/1.0 (adamdcash2k-sudo.github.io/news; contact via GitHub)';

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}
async function getText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function usgs() {
  const d = await getJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson');
  const items = (d.features || []).map((f) => ({
    mag: f.properties.mag, place: f.properties.place, time: new Date(f.properties.time).toISOString(),
    url: f.properties.url, tsunami: !!f.properties.tsunami, alert: f.properties.alert || null,
    lon: f.geometry?.coordinates?.[0] ?? null, lat: f.geometry?.coordinates?.[1] ?? null,
  })).sort((a, b) => b.mag - a.mag).slice(0, 12);
  return { count: d.features?.length ?? 0, items };
}

async function gdacs() {
  const d = await getJson('https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ,TC,FL,VO,DR,WF&alertlevel=orange;red&pagesize=20');
  const feats = d.features || [];
  const items = feats.map((f) => {
    const p = f.properties || {};
    return {
      type: p.eventtype, name: p.name || p.eventname || 'Event', alert: (p.alertlevel || '').toLowerCase(),
      country: p.country || null, from: p.fromdate || null, url: p.url?.report || p.url || 'https://www.gdacs.org/',
      lon: f.geometry?.coordinates?.[0] ?? null, lat: f.geometry?.coordinates?.[1] ?? null,
    };
  }).slice(0, 12);
  return { count: feats.length, items };
}

async function gdelt() {
  // DOC 2.0, 1 req/5s. Two queries spaced out: volume/tone + top articles.
  const q = encodeURIComponent('(war OR crisis OR election OR earthquake OR summit)');
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${q}&mode=artlist&maxrecords=12&format=json&sort=datedesc&timespan=1d`;
  let art;
  try { art = await getJson(url); }
  catch (e) { if (!String(e.message).startsWith('429')) throw e; await sleep(6500); art = await getJson(url); }
  await sleep(5500);
  let tone = null;
  try {
    const t = await getJson(`https://api.gdeltproject.org/api/v2/doc/doc?query=${q}&mode=tonechart&format=json&timespan=1d`);
    const bins = t.tonechart || [];
    const total = bins.reduce((n, b) => n + (b.count || 0), 0);
    if (total) tone = +(bins.reduce((n, b) => n + b.bin * (b.count || 0), 0) / total).toFixed(2);
  } catch { /* tone optional */ }
  const items = (art.articles || []).map((a) => ({
    title: a.title, url: a.url, domain: a.domain, country: a.sourcecountry || null,
    seen: a.seendate || null, lang: a.language || null,
  }));
  return { count: items.length, tone, items };
}

async function swpc() {
  const [kp, scales, wind] = await Promise.all([
    getJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json'),
    getJson('https://services.swpc.noaa.gov/products/noaa-scales.json'),
    getJson('https://services.swpc.noaa.gov/products/solar-wind/plasma-1-day.json').catch(() => null),
  ]);
  const lastKp = Array.isArray(kp) ? kp[kp.length - 1] : null;
  const kpVal = lastKp ? +(lastKp.Kp ?? lastKp[1]) : null;
  const kpTime = lastKp ? (lastKp.time_tag ?? lastKp[0]) : null;
  const cur = scales?.['0'] || {};
  let windSpeed = null;
  if (Array.isArray(wind) && wind.length > 1) {
    for (let i = wind.length - 1; i > 0; i--) { if (wind[i][2] != null) { windSpeed = +wind[i][2]; break; } }
  }
  return {
    kp: Number.isFinite(kpVal) ? kpVal : null, kpTime,
    scales: { R: cur.R?.Scale ?? null, S: cur.S?.Scale ?? null, G: cur.G?.Scale ?? null },
    solarWindKms: windSpeed,
  };
}

async function nws() {
  // Stephenville, TX point forecast + active Texas alerts.
  const pt = await getJson('https://api.weather.gov/points/32.2207,-98.2023');
  const [fc, alerts] = await Promise.all([
    getJson(pt.properties.forecast),
    getJson('https://api.weather.gov/alerts/active?area=TX'),
  ]);
  const periods = (fc.properties?.periods || []).slice(0, 4).map((p) => ({
    name: p.name, temp: p.temperature, unit: p.temperatureUnit, wind: p.windSpeed,
    short: p.shortForecast, precip: p.probabilityOfPrecipitation?.value ?? null,
  }));
  const items = (alerts.features || []).map((f) => ({
    event: f.properties.event, severity: f.properties.severity, area: f.properties.areaDesc,
    headline: f.properties.headline, expires: f.properties.expires,
  })).slice(0, 8);
  return { place: 'Stephenville, TX', periods, alertCount: alerts.features?.length ?? 0, alerts: items };
}

const SOURCES = [
  ['usgs', 'USGS Earthquakes', 'https://earthquake.usgs.gov/', usgs],
  ['gdacs', 'GDACS', 'https://www.gdacs.org/', gdacs],
  ['gdelt', 'GDELT Project', 'https://www.gdeltproject.org/', gdelt],
  ['swpc', 'NOAA Space Weather Prediction Center', 'https://www.swpc.noaa.gov/', swpc],
  ['nws', 'National Weather Service', 'https://www.weather.gov/', nws],
];

let prev = {};
try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch { /* first run */ }

const out = { generatedAt: new Date().toISOString(), sources: {} };
for (const [id, label, url, fn] of SOURCES) {
  try {
    const data = await fn();
    out.sources[id] = { label, url, fetchedAt: new Date().toISOString(), stale: false, ...data };
    console.log(`${id}: ok`);
  } catch (e) {
    const old = prev.sources?.[id];
    if (old) { out.sources[id] = { ...old, stale: true, error: String(e.message || e) }; console.log(`${id}: FAILED, kept stale cache (${e.message})`); }
    else { out.sources[id] = { label, url, fetchedAt: null, stale: true, error: String(e.message || e), items: [] }; console.log(`${id}: FAILED, no cache (${e.message})`); }
  }
}
await writeFile(OUT, JSON.stringify(out, null, 2) + '\n');
console.log('wrote', OUT);
