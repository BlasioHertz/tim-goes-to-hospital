import * as cheerio from 'cheerio'

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'

const HEADERS = {
  'User-Agent': UA,
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'de-DE,de;q=0.9',
  'Cache-Control': 'no-cache',
}

async function get(url) {
  try {
    const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(11000) })
    return r.ok ? r.text() : null
  } catch { return null }
}

// ── STRICT FILTER: must be Anästhesie + Assistenzarzt/AiW, not nurse/admin ──
function relevant(text) {
  const t = norm(text)
  if (!t.includes('anaesthes') && !t.includes('narkose')) return false
  const junior = t.includes('assistenzarzt') || t.includes('assistenzaerztin') ||
    t.includes('arzt in weiterbildung') || t.includes('aerztin in weiterbildung') ||
    t.includes('arzt in der weiterbildung') || t.includes('aiw') ||
    t.includes('weiterbildungsassistent') || t.includes('berufseinsteiger')
  if (!junior) return false
  const bad = t.includes('pflege') || t.includes(' ata') || t.includes('/ata') ||
    t.includes(' ota') || t.includes('/ota') || t.includes('krankenpflege') ||
    t.includes('praxisanleiter') || t.includes('stationsleitung') ||
    t.includes('verwaltung') || t.includes('sekretariat') ||
    t.includes('kaufmann') || t.includes('auszubild') ||
    t.includes('praktikum') || t.includes('famulatur') ||
    t.includes('studentisch') || t.includes(' mfa') || t.includes(' mta') ||
    t.includes(' ata ') || t.startsWith('ata ')
  return !bad
}

function norm(s) {
  return (s||'').toLowerCase()
    .replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss')
}

function date(s) {
  const t = String(s||'')
  const m1 = t.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})/)
  if (m1) return `${m1[1].padStart(2,'0')}.${m1[2].padStart(2,'0')}.${m1[3].length===2?'20'+m1[3]:m1[3]}`
  const m2 = t.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (m2) return `${m2[3]}.${m2[2]}.${m2[1]}`
  const m3 = t.match(/vor\s+(\d+)\s+tag/i)
  if (m3) { const d=new Date(); d.setDate(d.getDate()-parseInt(m3[1])); return d.toLocaleDateString('de-DE') }
  return null
}

function id(title, src) {
  return (src+'-'+title).toLowerCase()
    .replace(/[äöüß]/g,c=>({ä:'ae',ö:'oe',ü:'ue',ß:'ss'}[c]||c))
    .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64)
}

function job(title, url, hospital, city, source, postDate=null, type=null) {
  return { id:id(title,hospital.slice(0,10)), title, hospital, city:city||'München',
    type, postDate, url, source }
}

// ────────────────────────────────────────────────────────────────────────────
// SCRAPER FUNCTIONS – one per clinic type
// ────────────────────────────────────────────────────────────────────────────

// Generic link scanner – works for any site that puts job titles in <a> tags
function scanLinks(html, hospital, baseUrl, source) {
  if (!html) return []
  const $ = cheerio.load(html)
  const origin = (() => { try { return new URL(baseUrl).origin } catch { return '' } })()
  const out = [], seen = new Set()
  $('a[href]').each((_,el) => {
    const title = $(el).text().replace(/\s+/g,' ').trim()
    if (!title || title.length < 14 || title.length > 200 || !relevant(title)) return
    const k = title.slice(0,48).toLowerCase()
    if (seen.has(k)) return
    seen.add(k)
    const href = $(el).attr('href')||''
    const u = href.startsWith('http') ? href : origin+href
    const row = $(el).closest('tr,li,article,div.job,.job-item,.views-row')
    const d = [row.find('time').attr('datetime'), row.find('time,.date,.datum,[class*="date"]').text()].join(' ')
    const c = row.find('.city,.ort,.location,[class*="city"],[class*="ort"]').text().trim()
    out.push(job(title, u, hospital, c||'München', source, date(d)))
  })
  // also scan headings
  $('h1,h2,h3,h4,[class*="title"],[class*="job-name"]').each((_,el) => {
    const title = $(el).text().replace(/\s+/g,' ').trim()
    if (!title || title.length < 14 || !relevant(title)) return
    const k = title.slice(0,48).toLowerCase()
    if (seen.has(k)) return
    seen.add(k)
    const href = $(el).find('a').attr('href') || $(el).closest('a').attr('href') || ''
    const u = href.startsWith('http') ? href : origin+href
    out.push(job(title, u||baseUrl, hospital, 'München', source, null))
  })
  return out
}

// München Klinik: links containing /stellenangebot/ are individual job pages
function scrapeMuenchenKlinik(html) {
  if (!html) return []
  const $ = cheerio.load(html)
  const out = [], seen = new Set()
  $('a[href*="stellenangebot"]').each((_,el) => {
    const title = $(el).text().replace(/\s+/g,' ').trim()
    if (!title || title.length < 14 || !relevant(title)) return
    const k = title.slice(0,48).toLowerCase()
    if (seen.has(k)) return; seen.add(k)
    const href = $(el).attr('href')||''
    const u = href.startsWith('http') ? href : 'https://www.muenchen-klinik.de'+href
    const row = $(el).closest('li,div,tr')
    const d = row.find('time,.date,.datum').text()
    out.push(job(title, u, 'München Klinik', 'München', 'München Klinik', date(d), 'Vollzeit/Teilzeit'))
  })
  return out
}

// Dritter Orden: static PHP list with ?jid= links
function scrapeDritterOrden(html) {
  if (!html) return []
  const $ = cheerio.load(html)
  const out = [], seen = new Set()
  $('a[href*="stellenangebot.php"]').each((_,el) => {
    const title = $(el).text().replace(/\s+/g,' ').trim()
    if (!title || title.length < 14 || !relevant(title)) return
    const k = title.slice(0,48).toLowerCase()
    if (seen.has(k)) return; seen.add(k)
    const href = $(el).attr('href')||''
    const u = href.startsWith('http') ? href : 'https://www.dritter-orden.de/karriere/'+href
    out.push(job(title, u, 'Klinikum Dritter Orden', 'München', 'Dritter Orden'))
  })
  return out
}

// Barmherzige Brüder: /karriere/offene-stellen/detail/ links
function scrapeBarmherzige(html) {
  if (!html) return []
  const $ = cheerio.load(html)
  const out = [], seen = new Set()
  $('a[href]').each((_,el) => {
    const title = $(el).text().replace(/\s+/g,' ').trim()
    const href = $(el).attr('href')||''
    if (!title || title.length < 14 || !relevant(title)) return
    if (!href.includes('detail') && !href.includes('stelle') && !href.includes('job')) return
    const k = title.slice(0,48).toLowerCase()
    if (seen.has(k)) return; seen.add(k)
    const u = href.startsWith('http') ? href : 'https://www.barmherzige-muenchen.de'+href
    out.push(job(title, u, 'Barmherzige Brüder München', 'München', 'Barmherzige Brüder'))
  })
  return out
}

// Rotkreuzklinikum: sometimes static, sometimes JS – scan what we can
function scrapeRotkreuz(html) {
  return scanLinks(html, 'Rotkreuzklinikum München', 'https://rotkreuzklinikum-muenchen.de', 'Rotkreuzklinikum')
}

// Helios: scan filtered search result page
function scrapeHelios(html) {
  if (!html) return []
  const $ = cheerio.load(html)
  const out = [], seen = new Set()
  $('a[href*="/karriere/job/"]').each((_,el) => {
    const title = $(el).text().replace(/\s+/g,' ').trim() ||
                  $(el).closest('article,.job-card').find('h2,h3,.title').text().trim()
    if (!title || title.length < 14 || !relevant(title)) return
    const k = title.slice(0,48).toLowerCase()
    if (seen.has(k)) return; seen.add(k)
    const href = $(el).attr('href')||''
    const u = href.startsWith('http') ? href : 'https://www.helios-gesundheit.de'+href
    const row = $(el).closest('article,.job-card,li,div')
    const city = row.find('.location,.city,.standort').text().trim() || 'München'
    const d = row.find('time,.date').text()
    out.push(job(title, u, 'Helios Klinikum München West', city, 'Helios', date(d)))
  })
  return out
}

// Asklepios: scan career page
function scrapeAsklepios(html) {
  return scanLinks(html, 'Asklepios Klinik Gauting', 'https://www.asklepios.com', 'Asklepios')
}

// Generic small clinic scraper (Starnberg, Dachau, FFB, Ebersberg, etc.)
function scrapeSmall(html, hospital, baseUrl) {
  return scanLinks(html, hospital, baseUrl, hospital)
}

// Ärzteblatt: structured static search results
function scrapeAerzteblatt(html) {
  if (!html) return []
  const $ = cheerio.load(html)
  const out = [], seen = new Set()
  // Try article/li structure first
  $('article,.views-row,.search-result,li.job').each((_,el) => {
    const titleEl = $(el).find('h2 a, h3 a, .title a, a.job-title').first()
    let title = titleEl.text().replace(/\s+/g,' ').trim()
    if (!title) title = $(el).find('h2,h3,.title').first().text().replace(/\s+/g,' ').trim()
    if (!title || title.length < 14 || !relevant(title)) return
    const k = title.slice(0,48).toLowerCase()
    if (seen.has(k)) return; seen.add(k)
    const href = titleEl.attr('href') || $(el).find('a').first().attr('href') || ''
    const u = href.startsWith('http') ? href : 'https://aerztestellen.aerzteblatt.de'+href
    const hosp = $(el).find('.employer,.field-name-field-stelle-einrichtung,.views-field-field-stelle-einrichtung').first().text().trim()
    const city = $(el).find('.location,.city,.field-name-field-stelle-ort,.views-field-field-stelle-ort').first().text().trim()
    const d = $(el).find('time,.date,.field-name-field-stelle-datum').text()
    out.push(job(title, u, hosp||'München', city||'München', 'Ärzteblatt', date(d)))
  })
  // Fallback: scan links
  if (out.length === 0) {
    $('a[href*="/de/stellen/"]').each((_,el) => {
      const title = $(el).text().replace(/\s+/g,' ').trim()
      if (!title || title.length < 14 || !relevant(title)) return
      const k = title.slice(0,48).toLowerCase()
      if (seen.has(k)) return; seen.add(k)
      const href = $(el).attr('href')||''
      const u = href.startsWith('http') ? href : 'https://aerztestellen.aerzteblatt.de'+href
      out.push(job(title, u, 'München', 'München', 'Ärzteblatt'))
    })
  }
  return out
}

// Medi-Jobs: table-structured results
function scrapeMediJobs(html) {
  if (!html) return []
  const $ = cheerio.load(html)
  const out = [], seen = new Set()
  $('a[href]').each((_,el) => {
    const title = $(el).text().replace(/\s+/g,' ').trim()
    if (!title || title.length < 14 || !relevant(title)) return
    const k = title.slice(0,48).toLowerCase()
    if (seen.has(k)) return; seen.add(k)
    const href = $(el).attr('href')||''
    const u = href.startsWith('http') ? href : 'https://www.medi-jobs.de'+href
    const row = $(el).closest('tr,li,div.job')
    const hosp = row.find('td:nth-child(2),.employer').first().text().trim()
    const city = row.find('td:nth-child(3),.city,.ort').first().text().trim()
    const d = row.find('td:last-child,.date,time').first().text()
    out.push(job(title, u, hosp||'München', city||'München', 'Medi-Jobs', date(d)))
  })
  return out
}

// ────────────────────────────────────────────────────────────────────────────
// SOURCES – Kliniken first (priority), then portals
// ────────────────────────────────────────────────────────────────────────────
const SOURCES = [

  // ── MÜNCHEN: GROSSE KLINIKEN ──────────────────────────────────────────────
  { name:'München Klinik (Assistenzarzt)',
    url: 'https://www.muenchen-klinik.de/jobs/assistenzarzt/',
    fn:  html => scrapeMuenchenKlinik(html) },

  { name:'München Klinik (Anästhesie Stellenmarkt)',
    url: 'https://www.muenchen-klinik.de/stellenmarkt/aktuelles-stellenangebot/?tx_jnbjobs_jobs%5Bsearch%5D%5Bdepartment%5D=7&tx_jnbjobs_jobs%5Bsearch%5D%5BjobGroup%5D=1',
    fn:  html => scrapeMuenchenKlinik(html) },

  { name:'Klinikum Dritter Orden',
    url: 'https://www.dritter-orden.de/karriere/stellenanzeigen.php',
    fn:  html => scrapeDritterOrden(html) },

  { name:'Barmherzige Brüder München',
    url: 'https://www.barmherzige-muenchen.de/karriere/offene-stellen/',
    fn:  html => scrapeBarmherzige(html) },

  { name:'Rotkreuzklinikum München',
    url: 'https://rotkreuzklinikum-muenchen.de/stellenangebote/',
    fn:  html => scrapeRotkreuz(html) },

  { name:'Helios München West',
    url: 'https://www.helios-gesundheit.de/karriere/alle-jobs/?q=assistenzarzt+ana%C3%BCsthesie&locations=M%C3%BCnchen',
    fn:  html => scrapeHelios(html) },

  { name:'LMU Klinikum',
    url: 'https://www.lmu-klinikum.de/jobs?q=an%C3%A4sthesie&cat=physicians',
    fn:  html => scanLinks(html, 'LMU Klinikum München', 'https://www.lmu-klinikum.de', 'LMU Klinikum') },

  { name:'TUM Klinikum r.d.Isar',
    url: 'https://mri.tum.de/de/ueber-uns/karriere/offene-stellen',
    fn:  html => scanLinks(html, 'TUM Klinikum rechts der Isar', 'https://mri.tum.de', 'TUM Klinikum') },

  { name:'Deutsches Herzzentrum München',
    url: 'https://www.dhm.mhn.de/de/meta_navigation/karriere/',
    fn:  html => scanLinks(html, 'Deutsches Herzzentrum München', 'https://www.dhm.mhn.de', 'DHM') },

  { name:'Schön Klinik München Harlaching',
    url: 'https://www.schoen-klinik.de/karriere?query=an%C3%A4sthesie&location=M%C3%BCnchen',
    fn:  html => scanLinks(html, 'Schön Klinik München', 'https://www.schoen-klinik.de', 'Schön Klinik') },

  { name:'Klinik Augustinum',
    url: 'https://www.augustinum-kliniken.de/karriere',
    fn:  html => scanLinks(html, 'Klinik Augustinum München', 'https://www.augustinum-kliniken.de', 'Augustinum') },

  { name:'Klinikum Bogenhausen (Schön)',
    url: 'https://www.schoen-klinik.de/kliniken/muenchen-harlaching/fachbereiche/anaesthesie',
    fn:  html => scanLinks(html, 'Schön Klinik München Harlaching', 'https://www.schoen-klinik.de', 'Schön Klinik') },

  // ── UMGEBUNG: KLINIKEN ────────────────────────────────────────────────────
  { name:'Asklepios Gauting',
    url: 'https://www.asklepios.com/gauting/karriere/',
    fn:  html => scrapeAsklepios(html) },

  { name:'Klinikum Starnberg',
    url: 'https://www.klinikum-starnberg.de/karriere',
    fn:  html => scrapeSmall(html, 'Klinikum Starnberg', 'https://www.klinikum-starnberg.de') },

  { name:'Klinikum Dachau',
    url: 'https://www.klinikum-dachau.de/karriere',
    fn:  html => scrapeSmall(html, 'Klinikum Dachau', 'https://www.klinikum-dachau.de') },

  { name:'Klinikum Fürstenfeldbruck',
    url: 'https://www.klinikum-ffb.de/karriere',
    fn:  html => scrapeSmall(html, 'Klinikum Fürstenfeldbruck', 'https://www.klinikum-ffb.de') },

  { name:'Kreisklinik Ebersberg',
    url: 'https://www.kreisklinik-ebersberg.de/karriere',
    fn:  html => scrapeSmall(html, 'Kreisklinik Ebersberg', 'https://www.kreisklinik-ebersberg.de') },

  { name:'Kliniken Südostbayern Rosenheim',
    url: 'https://www.kliniken-suedostbayern.de/karriere',
    fn:  html => scrapeSmall(html, 'Kliniken Südostbayern', 'https://www.kliniken-suedostbayern.de') },

  { name:'Klinikum Ingolstadt',
    url: 'https://www.klinikum-ingolstadt.de/karriere',
    fn:  html => scrapeSmall(html, 'Klinikum Ingolstadt', 'https://www.klinikum-ingolstadt.de') },

  { name:'Universitätsklinikum Augsburg',
    url: 'https://www.uk-augsburg.de/karriere',
    fn:  html => scrapeSmall(html, 'Universitätsklinikum Augsburg', 'https://www.uk-augsburg.de') },

  { name:'Klinikum Freising',
    url: 'https://www.klinikum-freising.de/karriere',
    fn:  html => scrapeSmall(html, 'Klinikum Freising', 'https://www.klinikum-freising.de') },

  { name:'Klinik Landsberg am Lech',
    url: 'https://www.klinikum-landsberg.de/karriere',
    fn:  html => scrapeSmall(html, 'Klinik Landsberg am Lech', 'https://www.klinikum-landsberg.de') },

  { name:'Isar-Amper-Klinikum',
    url: 'https://www.iak-kbo.de/karriere',
    fn:  html => scrapeSmall(html, 'Isar-Amper-Klinikum', 'https://www.iak-kbo.de') },

  { name:'Starnberger Kliniken Seefeld',
    url: 'https://www.starnbergerkliniken.de/karriere',
    fn:  html => scrapeSmall(html, 'Starnberger Kliniken', 'https://www.starnbergerkliniken.de') },

  { name:'Krankenhaus Weilheim',
    url: 'https://www.krankenhaus-weilheim.de/karriere',
    fn:  html => scrapeSmall(html, 'Krankenhaus Weilheim', 'https://www.krankenhaus-weilheim.de') },

  { name:'Klinikum Bad Aibling (Schön Klinik)',
    url: 'https://www.schoen-klinik.de/kliniken/bad-aibling/karriere',
    fn:  html => scanLinks(html, 'Schön Klinik Bad Aibling', 'https://www.schoen-klinik.de', 'Schön Klinik Bad Aibling') },

  // ── PORTALE (prio 2) ───────────────────────────────────────────────────────
  { name:'Ärzteblatt – Assistenzarzt Anästhesie München',
    url: 'https://aerztestellen.aerzteblatt.de/de/stellen/assistenzarzt-arzt-weiterbildung/anaesthesiologie-intensivmedizin/muenchen',
    fn:  html => scrapeAerzteblatt(html) },

  { name:'Ärzteblatt – Assistenzarzt Anästhesie Bayern',
    url: 'https://aerztestellen.aerzteblatt.de/de/stellen/assistenzarzt-arzt-weiterbildung/anaesthesiologie-intensivmedizin/bayern',
    fn:  html => scrapeAerzteblatt(html) },

  { name:'Medi-Jobs – Assistenzarzt Anästhesie München',
    url: 'https://www.medi-jobs.de/arztstellen/Assistenzarzt/Anaesthesie/Bayern/Muenchen/',
    fn:  html => scrapeMediJobs(html) },

  { name:'Medi-Jobs – Anästhesie Bayern',
    url: 'https://www.medi-jobs.de/jobs/Anaesthesie/Bayern/',
    fn:  html => scrapeMediJobs(html) },
]

// ── BLOCKED CITIES ────────────────────────────────────────────────────────────
const BLOCKED = [
  'berlin','hamburg','koeln','cologne','frankfurt','stuttgart','dusseldorf',
  'dortmund','essen','bremen','hannover','leipzig','dresden','nurnberg',
  'bochum','wuppertal','bielefeld','bonn','munster','karlsruhe','mannheim',
  'wiesbaden','gelsenkirchen','braunschweig','kiel','aachen','chemnitz',
  'halle','magdeburg','freiburg','krefeld','mainz','lubeck','erfurt',
  'rostock','kassel','saarbrucken','osnaruck','oldenburg','leverkusen',
  'solingen','heidelberg','potsdam','darmstadt','russelsheim','offenbach',
  'hanau','aschaffenburg','koblenz','trier','kaiserslautern','heilbronn',
  'ulm','ravensburg','konstanz','wurzburg','bamberg','erlangen','furth',
  'ansbach','bayreuth','schweinfurt','coburg','hof','weiden','passau',
  'straubing','deggendorf','landshut','regensburg','aue','zwickau','gera',
  'jena','weimar','suhl','wien','graz','salzburg','linz','innsbruck',
  'zurich','bern','basel','genf','lausanne',
]

function inMunich(j) {
  const s = norm(`${j.city||''} ${j.title||''} ${j.hospital||''}`)
  return !BLOCKED.some(b => s.includes(b))
}

// ── HANDLER ───────────────────────────────────────────────────────────────────
export async function GET() {
  const results = await Promise.allSettled(
    SOURCES.map(async s => {
      const html = await get(s.url)
      return s.fn(html)
    })
  )

  const all = results.flatMap(r => r.status === 'fulfilled' ? r.value : [])
  const filtered = all.filter(inMunich)

  const seenId = new Set(), seenTitle = new Set()
  const deduped = filtered.filter(j => {
    if (!j.title || !j.id) return false
    if (seenId.has(j.id)) return false
    const tk = norm(j.title).slice(0,45).replace(/\s+/g,' ').trim()
    if (seenTitle.has(tk)) return false
    seenId.add(j.id)
    seenTitle.add(tk)
    return true
  })

  return Response.json({
    jobs: deduped,
    count: deduped.length,
    sources: SOURCES.length,
    scannedAt: new Date().toISOString(),
  })
}
