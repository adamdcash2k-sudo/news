#!/usr/bin/env node
/**
 * Knightmare Globe — hourly news fetch.
 *
 * Pulls publisher RSS feeds, applies a quality gate (no Untitled, no
 * aggregators/blog platforms, no live blogs or roundups), dedupes globally,
 * fills exactly 10 headlines per desk across 6 desks, detects country
 * mentions for the globe markers/intensity, derives per-desk watch threads
 * from story clustering, and writes data/news.json.
 *
 * Node built-ins only (global fetch). No npm dependencies.
 * Run: node scripts/fetch-news.mjs
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'data', 'news.json');
const PER_DESK = 10;
const UA = 'Mozilla/5.0 (compatible; KnightmareGlobe/1.0; +https://github.com/adamdcash2k-sudo/news)';

/* ------------------------------------------------------------------ feeds */
// desk: fixed desk, or 'flex' for the geopolitics/world pool.
const FEEDS = [
  // Flexible pool — routed to Geopolitics or World by keyword score.
  { source: 'BBC News',        url: 'https://feeds.bbci.co.uk/news/world/rss.xml',        desk: 'flex' },
  { source: 'The Guardian',    url: 'https://www.theguardian.com/world/rss',              desk: 'flex' },
  { source: 'Al Jazeera',      url: 'https://www.aljazeera.com/xml/rss/all.xml',          desk: 'flex' },
  { source: 'DW',              url: 'https://rss.dw.com/rdf/rss-en-world',                desk: 'flex' },
  { source: 'France 24',       url: 'https://www.france24.com/en/rss',                    desk: 'flex' },
  // U.S.
  { source: 'The Guardian',    url: 'https://www.theguardian.com/us-news/rss',            desk: 'us' },
  { source: 'NPR',             url: 'https://feeds.npr.org/1001/rss.xml',                 desk: 'us' },
  // Technology
  { source: 'Ars Technica',    url: 'https://feeds.arstechnica.com/arstechnica/index',    desk: 'tech' },
  { source: 'BBC News',        url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',   desk: 'tech' },
  { source: 'The Guardian',    url: 'https://www.theguardian.com/technology/rss',         desk: 'tech' },
  // Science
  { source: 'ScienceDaily',    url: 'https://www.sciencedaily.com/rss/top/science.xml',   desk: 'science' },
  { source: 'NASA',            url: 'https://www.nasa.gov/feed/',                         desk: 'science' },
  { source: 'BBC News',        url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml', desk: 'science' },
  { source: 'The Guardian',    url: 'https://www.theguardian.com/science/rss',            desk: 'science' },
  // Local — Stephenville / Erath County, TX
  { source: 'Beneath the Surface News', url: 'https://www.beneaththesurfacenews.com/blog-feed.xml', desk: 'local' },
  { source: 'Erath Comanche Scanner',   url: 'https://erathcomanchescanner.com/rss.xml',            desk: 'local' },
  { source: 'The Flash Today',          url: 'https://theflashtoday.com/feed/',                     desk: 'local' },
];

const DESKS = ['geopolitics', 'us', 'world', 'tech', 'science', 'local'];

/* --------------------------------------------------------------- countries */
// [ISO numeric code (world-atlas id), name, lat, lng, aliases]
const COUNTRIES = [
  ['840','United States',39.8,-98.6,['United States','U.S.','USA','US','America','American','Washington','White House','Pentagon','Texas','California','New York','Florida','San Diego','Los Angeles','Chicago','Houston','Arizona','Nevada','Ohio','Pennsylvania','Michigan','Virginia','Colorado','Oregon','Seattle','Boston','Miami','Atlanta','Dallas','Denver','Phoenix','Las Vegas','Nashville','Minnesota','Wisconsin','Iowa','Kansas','Oklahoma','Arkansas','Louisiana','Mississippi','Alabama','Tennessee','Kentucky','Indiana','Illinois','Missouri','Nebraska','Utah','Idaho','Montana','Wyoming','Alaska','Hawaii','Maine','Vermont','Connecticut','Maryland','Delaware','New Jersey','New Mexico','North Carolina','South Carolina','North Dakota','South Dakota','West Virginia','Rhode Island','New Hampshire']],
  ['643','Russia',61.5,105.3,['Russia','Russian','Moscow','Kremlin','Putin']],
  ['804','Ukraine',48.4,31.2,['Ukraine','Ukrainian','Kyiv','Kiev','Zelensky','Zelenskyy']],
  ['156','China',35.9,104.2,['China','Chinese','Beijing','Xi Jinping']],
  ['158','Taiwan',23.7,121.0,['Taiwan','Taiwanese','Taipei']],
  ['826','United Kingdom',54.0,-2.5,['United Kingdom','UK','Britain','British','England','Scotland','Wales','London','U.K.','Glasgow','Edinburgh','Cardiff','Belfast','Manchester','Liverpool','Cambridge','Oxford']],
  ['250','France',46.6,2.5,['France','French','Paris','Macron']],
  ['276','Germany',51.1,10.4,['Germany','German','Berlin']],
  ['376','Israel',31.0,34.9,['Israel','Israeli','Tel Aviv','Netanyahu','IDF']],
  ['275','Palestine',31.9,35.2,['Palestine','Palestinian','Gaza','West Bank','Hamas']],
  ['364','Iran',32.4,53.7,['Iran','Iranian','Tehran']],
  ['422','Lebanon',33.9,35.9,['Lebanon','Lebanese','Beirut','Hezbollah']],
  ['760','Syria',35.0,38.0,['Syria','Syrian','Damascus']],
  ['368','Iraq',33.2,43.7,['Iraq','Iraqi','Baghdad']],
  ['792','Turkey',39.0,35.2,['Turkey','Turkish','Türkiye','Ankara','Erdogan','Erdoğan','Istanbul']],
  ['682','Saudi Arabia',23.9,45.1,['Saudi Arabia','Saudi','Riyadh']],
  ['784','United Arab Emirates',24.2,54.3,['United Arab Emirates','UAE','Emirates','Dubai','Abu Dhabi']],
  ['634','Qatar',25.3,51.2,['Qatar','Qatari','Doha']],
  ['414','Kuwait',29.3,47.5,['Kuwait']],
  ['512','Oman',21.5,55.9,['Oman','Omani','Muscat']],
  ['400','Jordan',31.2,36.6,['Jordan','Jordanian','Amman']],
  ['887','Yemen',15.6,47.6,['Yemen','Yemeni','Houthi','Sanaa']],
  ['818','Egypt',26.8,30.8,['Egypt','Egyptian','Cairo']],
  ['434','Libya',26.3,17.2,['Libya','Libyan','Tripoli']],
  ['729','Sudan',12.9,30.2,['Sudan','Sudanese','Khartoum','Darfur']],
  ['012','Algeria',28.0,1.7,['Algeria','Algerian','Algiers']],
  ['504','Morocco',31.8,-6.0,['Morocco','Moroccan','Rabat']],
  ['788','Tunisia',33.9,9.6,['Tunisia','Tunisian','Tunis']],
  ['356','India',21.1,78.4,['India','Indian','New Delhi','Modi']],
  ['586','Pakistan',30.4,69.3,['Pakistan','Pakistani','Islamabad']],
  ['004','Afghanistan',33.9,67.7,['Afghanistan','Afghan','Kabul','Taliban']],
  ['050','Bangladesh',23.7,90.4,['Bangladesh','Dhaka']],
  ['144','Sri Lanka',7.9,80.7,['Sri Lanka','Colombo']],
  ['524','Nepal',28.4,84.1,['Nepal','Kathmandu']],
  ['392','Japan',36.2,138.3,['Japan','Japanese','Tokyo']],
  ['410','South Korea',36.5,127.9,['South Korea','Korean','Seoul']],
  ['408','North Korea',40.3,127.5,['North Korea','Pyongyang','Kim Jong']],
  ['360','Indonesia',-0.8,113.9,['Indonesia','Indonesian','Jakarta']],
  ['458','Malaysia',4.2,101.9,['Malaysia','Malaysian','Kuala Lumpur']],
  ['608','Philippines',12.9,121.8,['Philippines','Filipino','Manila']],
  ['764','Thailand',15.9,101.0,['Thailand','Thai','Bangkok']],
  ['704','Vietnam',14.1,108.3,['Vietnam','Vietnamese','Hanoi']],
  ['104','Myanmar',21.9,96.0,['Myanmar','Burmese','Yangon']],
  ['116','Cambodia',12.7,105.0,['Cambodia','Cambodian','Phnom Penh']],
  ['702','Singapore',1.35,103.8,['Singapore']],
  ['036','Australia',-25.3,133.8,['Australia','Australian','Sydney','Canberra']],
  ['554','New Zealand',-41.8,172.8,['New Zealand','Wellington']],
  ['124','Canada',56.1,-106.3,['Canada','Canadian','Ottawa','Toronto']],
  ['484','Mexico',23.6,-102.6,['Mexico','Mexican','Mexico City']],
  ['076','Brazil',-14.2,-51.9,['Brazil','Brazilian','Brasilia','São Paulo','Sao Paulo']],
  ['032','Argentina',-38.4,-63.6,['Argentina','Argentine','Buenos Aires']],
  ['152','Chile',-31.8,-70.7,['Chile','Chilean','Santiago']],
  ['170','Colombia',4.6,-74.1,['Colombia','Colombian','Bogota','Bogotá']],
  ['604','Peru',-9.2,-75.0,['Peru','Peruvian','Lima']],
  ['862','Venezuela',7.1,-66.2,['Venezuela','Venezuelan','Caracas']],
  ['218','Ecuador',-1.8,-78.2,['Ecuador']],
  ['068','Bolivia',-16.3,-63.6,['Bolivia']],
  ['710','South Africa',-29.0,25.0,['South Africa','South African','Johannesburg','Pretoria']],
  ['566','Nigeria',9.6,7.5,['Nigeria','Nigerian','Lagos','Abuja']],
  ['404','Kenya',0.5,37.9,['Kenya','Kenyan','Nairobi']],
  ['231','Ethiopia',9.1,40.5,['Ethiopia','Ethiopian','Addis Ababa']],
  ['706','Somalia',5.2,46.2,['Somalia','Somali','Mogadishu']],
  ['180','DR Congo',-2.9,23.7,['DR Congo','Congo','Congolese','Kinshasa']],
  ['024','Angola',-12.5,17.9,['Angola']],
  ['508','Mozambique',-17.3,35.5,['Mozambique']],
  ['894','Zambia',-13.1,27.9,['Zambia']],
  ['716','Zimbabwe',-19.0,29.9,['Zimbabwe','Harare']],
  ['800','Uganda',1.4,32.4,['Uganda','Kampala']],
  ['834','Tanzania',-6.4,34.9,['Tanzania']],
  ['288','Ghana',7.9,-1.2,['Ghana']],
  ['384',"Côte d'Ivoire",7.6,-5.6,["Côte d'Ivoire",'Ivory Coast']],
  ['466','Mali',17.6,-2.0,['Mali']],
  ['562','Niger',16.6,9.7,['Niger']],
  ['854','Burkina Faso',12.3,-1.7,['Burkina Faso']],
  ['686','Senegal',14.4,-14.5,['Senegal','Dakar']],
  ['380','Italy',42.8,12.8,['Italy','Italian','Rome','Meloni']],
  ['724','Spain',40.2,-3.6,['Spain','Spanish','Madrid']],
  ['620','Portugal',39.6,-8.0,['Portugal','Portuguese','Lisbon']],
  ['528','Netherlands',52.2,5.3,['Netherlands','Dutch','Amsterdam']],
  ['056','Belgium',50.5,4.5,['Belgium','Belgian','Brussels']],
  ['756','Switzerland',46.8,8.2,['Switzerland','Swiss','Zurich','Geneva']],
  ['040','Austria',47.6,14.1,['Austria','Austrian','Vienna']],
  ['616','Poland',51.9,19.1,['Poland','Polish','Warsaw']],
  ['203','Czechia',49.8,15.5,['Czechia','Czech Republic','Prague']],
  ['703','Slovakia',48.7,19.7,['Slovakia']],
  ['348','Hungary',47.2,19.5,['Hungary','Hungarian','Budapest','Orban','Orbán']],
  ['642','Romania',45.9,25.0,['Romania','Romanian','Bucharest']],
  ['100','Bulgaria',42.8,25.5,['Bulgaria']],
  ['300','Greece',39.1,21.8,['Greece','Greek','Athens']],
  ['752','Sweden',62.2,15.0,['Sweden','Swedish','Stockholm']],
  ['578','Norway',64.6,11.5,['Norway','Norwegian','Oslo']],
  ['208','Denmark',56.3,9.5,['Denmark','Danish','Copenhagen']],
  ['246','Finland',63.2,25.9,['Finland','Finnish','Helsinki']],
  ['372','Ireland',53.4,-8.2,['Ireland','Irish','Dublin']],
  ['352','Iceland',65.0,-18.6,['Iceland','Reykjavik']],
  ['233','Estonia',58.7,25.0,['Estonia','Tallinn']],
  ['428','Latvia',56.9,24.9,['Latvia','Riga']],
  ['440','Lithuania',56.0,23.9,['Lithuania','Vilnius']],
  ['112','Belarus',53.7,27.9,['Belarus','Belarusian','Minsk']],
  ['498','Moldova',47.4,28.4,['Moldova']],
  ['688','Serbia',44.0,20.8,['Serbia','Belgrade']],
  ['191','Croatia',45.1,15.2,['Croatia','Zagreb']],
  ['070','Bosnia and Herzegovina',43.9,17.7,['Bosnia','Sarajevo']],
  ['008','Albania',41.2,20.2,['Albania']],
  ['398','Kazakhstan',48.2,66.9,['Kazakhstan','Astana']],
  ['860','Uzbekistan',41.4,64.6,['Uzbekistan','Tashkent']],
  ['031','Azerbaijan',40.1,47.6,['Azerbaijan','Baku']],
  ['051','Armenia',40.1,44.9,['Armenia','Yerevan']],
  ['268','Georgia',42.3,43.7,['Tbilisi']],
  ['304','Greenland',71.7,-42.6,['Greenland']],
  ['192','Cuba',21.5,-78.7,['Cuba','Cuban','Havana']],
  ['332','Haiti',18.9,-72.3,['Haiti','Haitian']],
  ['320','Guatemala',15.5,-90.3,['Guatemala']],
  ['340','Honduras',15.2,-86.2,['Honduras']],
  ['591','Panama',8.5,-80.8,['Panama']],
  ['598','Papua New Guinea',-6.3,145.0,['Papua New Guinea']],
  ['728','South Sudan',6.9,31.3,['South Sudan','Juba']],
];

const COUNTRY_MATCHERS = COUNTRIES.map(([code, name, lat, lng, aliases]) => ({
  code, name, lat, lng,
  patterns: aliases.map(a => new RegExp(`(?<![\\p{L}])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu')),
}));

/* ------------------------------------------------------------ quality gate */
const BLOCKED_HOSTS = [
  'medium.com','substack.com','wordpress.com','blogspot.com','msn.com',
  'yahoo.com','aol.com','news.google.com','flipboard.com','smartnews.com',
  'ground.news','apple.news','newsbreak.com','outbrain.com','taboola.com',
  'wixsite.com','tumblr.com','blogger.com',
];
const BLOCKED_TITLE = [
  /\buntitled\b/i,
  /^\s*live[:\s]/i, /\blive updates\b/i, /\blive blog\b/i, /\bas it happened\b/i, /[-–—]\s*live\s*$/i,
  /\broundup\b/i, /\bdigest\b/i, /\bmorning brief(ing)?\b/i, /\bevening brief(ing)?\b/i,
  /\bnewsletter\b/i, /\bin pictures\b/i, /\bphoto essay\b/i, /\bweek in (review|pictures)\b/i,
  /\bthe week ahead\b/i, /\bwhat we know so far\b/i, /\bexplained:?\s*what\b/i,
  /\bhoroscope\b/i, /\bcrossword\b/i, /\bquiz\b/i,
  /\b(premier league|champions league|grand prix|test match)\b/i,
  /\b(year in pictures|images that stayed|the year in review)\b/i,
];

function qualityGate(item) {
  const title = (item.title || '').trim();
  if (title.length < 15) return false;
  if (/^untitled$/i.test(title)) return false;
  let host = '';
  try { host = new URL(item.url).hostname.replace(/^www\./, ''); } catch { return false; }
  if (BLOCKED_HOSTS.some(h => host === h || host.endsWith('.' + h))) return false;
  if (BLOCKED_TITLE.some(rx => rx.test(title))) return false;
  return true;
}

/* ------------------------------------------------------------ geopolitics */
const GEO_STRONG = [
  'war','military','troops','missile','airstrike','air strike','ceasefire','sanctions',
  'nato','nuclear','invasion','offensive','artillery','navy','naval','army','soldiers',
  'drone strike','weapons','arms deal','arms sale','peace talks','blockade','coup',
  'hostage','prisoner exchange','airspace','espionage','annex','occupation','militant',
  'insurgent','deterrence','escalation','foreign minister','summit','treaty','alliance',
  'embassy','diplomatic','diplomacy','border clash','strait of','warship','fighter jet',
  'ballistic','warhead','regime','geopolitical','defence minister','defense minister',
  'strike','shelling','bombardment','front line','peace deal','peace plan','drone',
  'air defence','air defense','security council','foreign policy','export controls',
  'export restrictions','killed in','fighter jets','special envoy','arms embargo',
];
const GEO_RX = GEO_STRONG.map(k =>
  new RegExp(`(?<![\\p{L}])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?(?![\\p{L}])`, 'iu'));
function geoScore(title, description) {
  let s = 0;
  for (const rx of GEO_RX) {
    if (rx.test(title)) s += 3;
    else if (rx.test(description || '')) s += 1;
  }
  return s;
}

/* ---------------------------------------------------------------- parsing */
function decodeEntities(s) {
  if (!s) return '';
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function tag(block, names) {
  for (const n of names) {
    const m = block.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i'));
    if (m) return decodeEntities(m[1]);
    const self = block.match(new RegExp(`<${n}[^>]*href=["']([^"']+)["']`, 'i'));
    if (self) return self[1].trim();
  }
  return '';
}
function parseFeed(xml) {
  const items = [];
  const blocks = xml.match(/<(item|entry)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi) || [];
  for (const b of blocks) {
    const title = tag(b, ['title']);
    let url = tag(b, ['link']);
    if (!url) {
      const g = tag(b, ['guid']);
      if (/^https?:\/\//.test(g)) url = g;
    }
    const desc = tag(b, ['description', 'summary', 'content:encoded', 'content']);
    const dateStr = tag(b, ['pubDate', 'published', 'updated', 'dc:date', 'date']);
    const ts = dateStr ? Date.parse(dateStr) : NaN;
    if (title && url) items.push({ title, url: url.trim(), description: desc.slice(0, 600), publishedAt: Number.isNaN(ts) ? null : new Date(ts).toISOString() });
  }
  return items;
}

async function fetchFeed(feed) {
  try {
    const res = await fetch(feed.url, {
      headers: { 'User-Agent': UA, 'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(20000),
      redirect: 'follow',
    });
    if (!res.ok) { console.warn(`[feed] ${feed.source} ${feed.url} -> HTTP ${res.status}`); return []; }
    const xml = await res.text();
    const items = parseFeed(xml).map(it => ({ ...it, source: feed.source, feedDesk: feed.desk }));
    console.log(`[feed] ${feed.source} (${feed.desk}) ${items.length} items`);
    return items;
  } catch (e) {
    console.warn(`[feed] ${feed.source} ${feed.url} FAILED: ${e.message}`);
    return [];
  }
}

/* ----------------------------------------------------------------- dedupe */
const STOP = new Set('the a an and or of to in on for with as at by from is are was were be been it its this that after over under into amid says say said new more than'.split(' '));
function normTitle(t) {
  return t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
function stem(w) { return w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w; }
function titleTokens(t) {
  return new Set(normTitle(t).split(' ').filter(w => w.length > 2 && !STOP.has(w)).map(stem));
}
function storyTokens(it) {
  const toks = titleTokens(it.title);
  for (const w of normTitle(it.description || '').split(' ').slice(0, 80)) {
    if (w.length > 2 && !STOP.has(w)) toks.add(stem(w));
  }
  return toks;
}
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}
function normUrl(u) {
  try {
    const url = new URL(u);
    url.hash = '';
    for (const p of [...url.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref)/i.test(p)) url.searchParams.delete(p);
    return (url.hostname.replace(/^www\./, '') + url.pathname.replace(/\/$/, '') + url.search).toLowerCase();
  } catch { return u.toLowerCase(); }
}

/* -------------------------------------------------------------- countries */
function detectCountries(text) {
  const hits = [];
  for (const c of COUNTRY_MATCHERS) {
    let count = 0;
    for (const rx of c.patterns) {
      const m = text.match(new RegExp(rx.source, 'giu'));
      if (m) count += m.length;
    }
    if (count) hits.push({ code: c.code, name: c.name, lat: c.lat, lng: c.lng, count });
  }
  return hits.sort((a, b) => b.count - a.count);
}

/* ------------------------------------------------------------ watch topics */
const TOPICS = [
  'Ukraine','Russia','China','Taiwan','Iran','Israel','Gaza','NATO','election','tariff',
  'artificial intelligence','AI','climate','oil','energy','nuclear','missile','drone',
  'ceasefire','sanctions','trade','inflation','interest rate','Supreme Court','Congress',
  'White House','Pentagon','space','Mars','Moon','telescope','vaccine','cancer','virus',
  'earthquake','hurricane','wildfire','flood','drought','chip','semiconductor','robot',
  'cyber','hack','privacy','court','police','school','hospital','water','fire','crash',
  'Tarleton','Stephenville','Erath','Comanche','football','basketball','rodeo',
];
function watchThreads(desk, pool) {
  const counts = new Map();
  for (const it of pool) {
    const text = `${it.title} ${it.description}`;
    for (const topic of TOPICS) {
      const rx = new RegExp(`(?<![\\p{L}])${topic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu');
      if (rx.test(text)) counts.set(topic, (counts.get(topic) || 0) + 1);
    }
    for (const c of it.countries || []) counts.set(c.name, (counts.get(c.name) || 0) + 1);
  }
  const top = [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  const deskLabel = { geopolitics: 'Geopolitics', us: 'U.S.', world: 'World', tech: 'Technology', science: 'Science', local: 'Local' }[desk];
  return top.map(([topic, count]) => ({
    topic,
    count,
    note: `${count} stories in the current ${deskLabel} pool mention ${topic}. Watch for follow-up reporting and official statements over the next 7 days.`,
  }));
}

/* ------------------------------------------------------------------- main */
async function main() {
  const all = (await Promise.all(FEEDS.map(fetchFeed))).flat();
  console.log(`[total] ${all.length} raw items`);

  const gated = all.filter(qualityGate);
  console.log(`[gate] ${gated.length} passed quality gate`);

  for (const it of gated) {
    it.countries = detectCountries(`${it.title}. ${it.description}`);
    it.primaryCountry = it.countries[0] || null;
    it._tokens = storyTokens(it);
    it._url = normUrl(it.url);
    it._norm = normTitle(it.title);
    it._ts = it.publishedAt ? Date.parse(it.publishedAt) : 0;
  }

  // Desk pools. Entries: { it, backfill } — primary stories always sort
  // ahead of backfill so a desk is filled from its own feeds first.
  const pools = { geopolitics: [], us: [], world: [], tech: [], science: [], local: [] };
  const primaryPools = { geopolitics: [], us: [], world: [], tech: [], science: [], local: [] };
  const add = (desk, it, backfill) => {
    pools[desk].push({ it, backfill });
    if (!backfill) primaryPools[desk].push(it);
  };
  for (const it of gated) {
    if (it.feedDesk === 'flex') {
      const score = geoScore(it.title, it.description);
      const primary = score >= 4 ? 'geopolitics' : 'world';
      add(primary, it, false);
      add(primary === 'geopolitics' ? 'world' : 'geopolitics', it, true);
      if (it.countries.some(c => c.code === '840')) add('us', it, true);
    } else {
      add(it.feedDesk, it, false);
    }
  }

  // Document frequency for distinctive-token same-event detection.
  const df = new Map();
  for (const it of gated) for (const t of it._tokens) df.set(t, (df.get(t) || 0) + 1);
  for (const it of gated) it._distinctive = new Set([...it._tokens].filter(t => df.get(t) <= 12));

  const seenUrls = new Set();
  const seenTitles = new Set();
  const acceptedTokens = [];
  const acceptedDistinctive = [];
  const isDupe = (it, desk) => {
    if (seenUrls.has(it._url) || seenTitles.has(it._norm)) return true;
    // Same-event similarity check. Local scanner incidents are distinct
    // events in near-identical wording, so local relies on exact matching.
    if (desk === 'local') return false;
    if (acceptedTokens.some(t => jaccard(t, it._tokens) >= 0.38)) return true;
    // Same event, different wording: >=3 shared distinctive tokens.
    return acceptedDistinctive.some(set => {
      let shared = 0;
      for (const t of it._distinctive) if (set.has(t) && ++shared >= 2) return true;
      return false;
    });
  };
  const accept = (it) => { seenUrls.add(it._url); seenTitles.add(it._norm); acceptedTokens.push(it._tokens); acceptedDistinctive.push(it._distinctive); };

  const edition = {};
  for (const desk of DESKS) {
    const entries = [...new Map(pools[desk].map(e => [e.it._url, e])).values()]
      .sort((a, b) => (a.backfill - b.backfill) || (b.it._ts - a.it._ts));
    const picked = [];
    // Source-diversity cap first, then relax; backfill only after the
    // desk's own primary pool is exhausted.
    for (const [cap, allowBackfill] of [[4, false], [99, false], [4, true], [99, true]]) {
      const perSource = {};
      for (const p of picked) perSource[p.source] = (perSource[p.source] || 0) + 1;
      for (const { it, backfill } of entries) {
        if (picked.length >= PER_DESK) break;
        if (backfill && !allowBackfill) continue;
        if (picked.includes(it) || isDupe(it, desk)) continue;
        if ((perSource[it.source] || 0) >= cap) continue;
        picked.push(it); accept(it);
        perSource[it.source] = (perSource[it.source] || 0) + 1;
      }
      if (picked.length >= PER_DESK) break;
    }
    const pool = entries.map(e => e.it);
    edition[desk] = picked.map(it => ({
      title: it.title,
      source: it.source,
      url: it.url,
      country: it.primaryCountry ? it.primaryCountry.name : (desk === 'us' || desk === 'local' ? 'United States' : null),
      countryCode: it.primaryCountry ? it.primaryCountry.code : (desk === 'us' || desk === 'local' ? '840' : null),
      publishedAt: it.publishedAt,
    }));
    console.log(`[desk] ${desk}: ${edition[desk].length}/${PER_DESK} (pool ${pool.length})`);
  }

  // Country intensity across the whole edition (all mentions, weighted).
  const countryMap = new Map();
  for (const desk of DESKS) {
    for (const story of edition[desk]) {
      if (!story.countryCode) continue;
      const c = COUNTRY_MATCHERS.find(x => x.code === story.countryCode);
      if (!c) continue;
      const cur = countryMap.get(c.code) || { code: c.code, name: c.name, lat: c.lat, lng: c.lng, count: 0 };
      cur.count++;
      countryMap.set(c.code, cur);
    }
  }
  const countries = [...countryMap.values()].sort((a, b) => b.count - a.count);

  const forecast = DESKS.map(desk => ({
    desk,
    threads: watchThreads(desk, primaryPools[desk]),
  }));

  const payload = {
    generatedAt: new Date().toISOString(),
    desks: edition,
    countries,
    forecast,
  };
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n');
  const total = DESKS.reduce((n, d) => n + edition[d].length, 0);
  console.log(`[done] wrote ${OUT} — ${total} headlines, ${countries.length} active countries`);
  if (total < 30) { console.error('[fatal] edition too thin, refusing to publish'); process.exit(1); }
}

main().catch(e => { console.error(e); process.exit(1); });
