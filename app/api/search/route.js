import * as cheerio from 'cheerio'

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'de-DE,de;q=0.9',
  'Cache-Control': 'no-cache',
}

// ── STRICT RELEVANCE ─────────────────────────────────────────────────────────
// A job MUST contain:
//   1. An anesthesia keyword
//   2. A junior doctor keyword
// And must NOT be a nursing/tech/admin role

function isRelevant(raw) {
  const t = raw.toLowerCase()
    .replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss')

  const hasAnaesthesia =
    t.includes('anaesthes') || t.includes('narkose')

  if (!hasAnaesthesia) return false

  const hasJuniorDoc =
    t.includes('assistenzarzt') ||
    t.includes('assistenzaerztin') ||
    t.includes('arzt in weiterbildung') ||
    t.includes('aerztin in weiterbildung') ||
    t.includes('arzt in der weiterbildung') ||
    t.includes('weiterbildungsassistent') ||
    t.includes('weiterbildungsstelle anaesthes') ||
    t.includes('aiw') ||
    t.includes('berufseinsteiger') ||
    // plain "Arzt/Ärztin" WITHOUT senior prefix is OK
    (t.includes('arzt') && !t.includes('oberarzt') && !t.includes('chefarzt') &&
     !t.includes('leitender arzt') && !t.includes('facharzt') && !t.includes('direktor'))

  if (!hasJuniorDoc) return false

  const isIrrelevant =
    t.includes('pflege') || t.includes('pflegefach') ||
    t.includes(' ata ') || t.startsWith('ata ') || t.includes('/ata') ||
    t.includes(' ota ') || t.startsWith('ota ') || t.includes('/ota') ||
    t.includes('krankenpflege') || t.includes('pflegekraft') ||
    t.includes('intensivpflege') || t.includes('praxisanleiter') ||
    t.includes('stationsleitung') || t.includes('verwaltung') ||
    t.includes('sekretariat') || t.includes('kaufmann') ||
    t.includes('ausbildung zum') || t.includes('auszubild') ||
    t.includes(' mfa') || t.includes(' mtr') || t.includes(' mta') ||
    t.includes('praktikum') || t.includes('famulatur') ||
    t.includes('studentisch') || t.includes('doktorand')

  return !isIrrelevant
}

function extractDate(text) {
  if (!text) return null
  const m1 = text.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})/)
  if (m1) return `${m1[1].padStart(2,'0')}.${m1[2].padStart(2,'0')}.${m1[3].length===2?'20'+m1[3]:m1[3]}`
  const m2 = text.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (m2) return `${m2[3]}.${m2[2]}.${m2[1]}`
  const m3 = text.match(/vor\s+(\d+)\s+tag/i)
  if (m3) { const d=new Date(); d.setDate(d.getDate()-parseInt(m3[1])); return d.toLocaleDateString('de-DE') }
  return null
}

function makeId(title, src) {
  return (src+'-'+title).toLowerCase()
    .replace(/[äöüß]/g,c=>({ä:'ae',ö:'oe',ü:'ue',ß:'ss'}[c]||c))
    .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64)
}

async function fetchPage(url) {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(10000) })
    if (!res.ok) return null
    return await res.text()
  } catch { return null }
}

// ── GENERIC SCRAPER ──────────────────────────────────────────────────────────
function scrapeGeneric(html, sourceName, baseUrl) {
  if (!html) return []
  const $ = cheerio.load(html)
  const origin = (() => { try { return new URL(baseUrl).origin } catch { return '' } })()
  const jobs = []
  const seen = new Set()

  function addJob(title, href, el) {
    if (!title || title.length < 15 || title.length > 220) return
    if (!isRelevant(title)) return
    const key = title.slice(0,50).toLowerCase().replace(/\s+/g,' ').trim()
    if (seen.has(key)) return
    seen.add(key)
    const url = (href||'').startsWith('http') ? href : origin+(href||'')
    const container = el ? $(el).closest('tr,li,article,.job-item,.listing,div') : null
    const dateText = container ? [
      container.find('time').attr('datetime'),
      container.find('time').text(),
      container.find('.date,.datum,.posted,[class*="date"]').text(),
      container.find('td').last().text(),
    ].join(' ') : ''
    jobs.push({
      id: makeId(title, sourceName),
      title,
      hospital: sourceName,
      city: 'München',
      type: null,
      postDate: extractDate(dateText),
      url: url || baseUrl,
      source: sourceName,
    })
  }

  // Strategy 1: scan all <a> links
  $('a[href]').each((_, el) => {
    addJob($(el).text().replace(/\s+/g,' ').trim(), $(el).attr('href'), el)
  })

  // Strategy 2: scan headings that may contain text without <a>
  $('h1,h2,h3,h4,.job-title,.title,[class*="title"],[class*="job-name"]').each((_, el) => {
    const t = $(el).text().replace(/\s+/g,' ').trim()
    const href = $(el).find('a').attr('href') || $(el).closest('a').attr('href') || ''
    addJob(t, href, el)
  })

  return jobs
}

// ── SPECIALISED: Medi-Jobs ────────────────────────────────────────────────────
function scrapeMediJobs(html, sourceName, baseUrl) {
  if (!html) return []
  const $ = cheerio.load(html)
  const jobs = []
  const seen = new Set()
  $('a').each((_, el) => {
    const title = $(el).text().replace(/\s+/g,' ').trim()
    if (!title || title.length < 15 || !isRelevant(title)) return
    const key = title.slice(0,50).toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    const href = $(el).attr('href') || ''
    const url  = href.startsWith('http') ? href : 'https://www.medi-jobs.de'+href
    const row  = $(el).closest('tr,li,div')
    const hosp = row.find('td:nth-child(2),.employer,.klinik').first().text().trim()
    const city = row.find('td:nth-child(3),.city,.ort').first().text().trim()
    const dateText = row.find('td:last-child,.date,time').first().text()
    jobs.push({ id:makeId(title,'medijobs'), title,
      hospital: hosp||'München', city: city||'München', type:null,
      postDate: extractDate(dateText), url, source: sourceName })
  })
  return jobs
}

// ── SPECIALISED: Ärzteblatt ───────────────────────────────────────────────────
function scrapeAerzteblatt(html, sourceName, baseUrl) {
  if (!html) return []
  const $ = cheerio.load(html)
  const jobs = []
  const seen = new Set()
  $('.search-results li, .job-result, article, .stellenangebot, li').each((_, el) => {
    const titleEl = $(el).find('h2,h3,.title,a').first()
    const title = titleEl.text().replace(/\s+/g,' ').trim()
    if (!title || title.length < 15 || !isRelevant(title)) return
    const key = title.slice(0,50).toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    const href = titleEl.attr('href') || $(el).find('a').first().attr('href') || ''
    const url  = href.startsWith('http') ? href : 'https://aerztestellen.aerzteblatt.de'+href
    const hosp = $(el).find('.employer,.hospital,.einrichtung').first().text().trim()
    const dateText = $(el).find('time,.date,.datum').first().text()
    jobs.push({ id:makeId(title,'aerzteblatt'), title,
      hospital: hosp||'München', city:'München', type:null,
      postDate: extractDate(dateText), url, source: sourceName })
  })
  return jobs
}

// ── ALL SOURCES (28 Kliniken + Portale) ──────────────────────────────────────
const SOURCES = [
  // PORTALE
  { name:'Medi-Jobs',          url:'https://www.medi-jobs.de/arztstellen/Assistenzarzt/Anaesthesie/Bayern/Muenchen/', scrape:scrapeMediJobs },
  { name:'Medi-Jobs Anästhesie',url:'https://www.medi-jobs.de/jobs/Anaesthesie/Bayern/Muenchen/',                     scrape:scrapeMediJobs },
  { name:'Ärzteblatt',         url:'https://aerztestellen.aerzteblatt.de/de/stellen?ort=M%C3%BCnchen&fachgebiet=An%C3%A4sthesiologie&stelle=Assistenzarzt', scrape:scrapeAerzteblatt },
  { name:'PraktischArzt',      url:'https://www.praktischarzt.de/anaesthesie/muenchen/',                              scrape:scrapeGeneric },
  { name:'Valmedi',            url:'https://www.valmedi.de/jobs/assistenzarzt-anaesthesiologie-muenchen',             scrape:scrapeGeneric },

  // MÜNCHEN – GROSSE KLINIKEN
  { name:'LMU Klinikum',            url:'https://www.lmu-klinikum.de/jobs?q=an%C3%A4sthesie&cat=physicians',         scrape:scrapeGeneric },
  { name:'TUM Klinikum r.d.Isar',   url:'https://mri.tum.de/de/karriere/stellenangebote',                            scrape:scrapeGeneric },
  { name:'München Klinik',          url:'https://www.muenchen-klinik.de/jobs/assistenzarzt/',                        scrape:scrapeGeneric },
  { name:'München Klinik Stellen',  url:'https://www.muenchen-klinik.de/stellenmarkt/aktuelles-stellenangebot/?tx_jnbjobs_jobs%5Bsearch%5D%5Bdepartment%5D=7', scrape:scrapeGeneric },
  { name:'Rotkreuzklinikum',        url:'https://rotkreuzklinikum-muenchen.de/stellenangebote/',                     scrape:scrapeGeneric },
  { name:'Helios München West',     url:'https://www.helios-gesundheit.de/karriere/alle-jobs/?q=assistenzarzt+an%C3%A4sthesie&l=M%C3%BCnchen', scrape:scrapeGeneric },
  { name:'Barmherzige Brüder',      url:'https://www.barmherzige-muenchen.de/karriere/offene-stellen/',              scrape:scrapeGeneric },
  { name:'Krankenhaus Dritter Orden',url:'https://www.dritter-orden.de/karriere/',                                   scrape:scrapeGeneric },
  { name:'Deutsches Herzzentrum',   url:'https://www.dhm.mhn.de/karriere/',                                         scrape:scrapeGeneric },
  { name:'Schön Klinik München',    url:'https://www.schoen-klinik.de/karriere?q=an%C3%A4sthesie',                  scrape:scrapeGeneric },
  { name:'Klinik Augustinum',       url:'https://www.augustinum-kliniken.de/karriere',                               scrape:scrapeGeneric },
  { name:'Artemed Fachklinik',      url:'https://www.artemedmuenchen.de/ueber-uns/karriere',                         scrape:scrapeGeneric },
  { name:'Klinik Josephinum',       url:'https://www.josephinum.de/karriere',                                        scrape:scrapeGeneric },
  { name:'Isar-Amper-Klinikum',     url:'https://www.iak-kbo.de/karriere',                                          scrape:scrapeGeneric },

  // UMGEBUNG
  { name:'Asklepios Gauting',       url:'https://www.asklepios.com/gauting/karriere/',                               scrape:scrapeGeneric },
  { name:'Klinikum Starnberg',      url:'https://www.klinikum-starnberg.de/karriere',                               scrape:scrapeGeneric },
  { name:'Klinikum Dachau',         url:'https://www.klinikum-dachau.de/karriere',                                  scrape:scrapeGeneric },
  { name:'Klinikum Fürstenfeldbruck',url:'https://www.klinikum-ffb.de/karriere',                                    scrape:scrapeGeneric },
  { name:'Kreisklinik Ebersberg',   url:'https://www.kreisklinik-ebersberg.de/karriere',                            scrape:scrapeGeneric },
  { name:'Kliniken Südostbayern',   url:'https://www.kliniken-suedostbayern.de/karriere',                           scrape:scrapeGeneric },
  { name:'Klinikum Ingolstadt',     url:'https://www.klinikum-ingolstadt.de/karriere',                              scrape:scrapeGeneric },
  { name:'UK Augsburg',             url:'https://www.uk-augsburg.de/karriere',                                      scrape:scrapeGeneric },
  { name:'Klinikum Freising',       url:'https://www.klinikum-freising.de/karriere',                                scrape:scrapeGeneric },
  { name:'Klinik Landsberg',        url:'https://www.klinikum-landsberg.de/karriere',                               scrape:scrapeGeneric },
  { name:'Starnberger Kliniken',    url:'https://www.starnbergerkliniken.de/karriere',                              scrape:scrapeGeneric },
]

// ── HANDLER ───────────────────────────────────────────────────────────────────
export async function GET() {
  const settled = await Promise.allSettled(
    SOURCES.map(async s => {
      const html = await fetchPage(s.url)
      return s.scrape(html, s.name, s.url)
    })
  )

  const all = settled.flatMap(r => r.status==='fulfilled' ? r.value : [])

  const seenIds    = new Set()
  const seenTitles = new Set()
  const deduped = all.filter(j => {
    if (!j.title || !j.id) return false
    if (seenIds.has(j.id)) return false
    const tk = j.title.slice(0,45).toLowerCase()
      .replace(/[äöüß]/g,c=>({ä:'ae',ö:'oe',ü:'ue',ß:'ss'}[c]||c))
      .replace(/\s+/g,' ').trim()
    if (seenTitles.has(tk)) return false
    seenIds.add(j.id)
    seenTitles.add(tk)
    return true
  })

  return Response.json({
    jobs: deduped,
    count: deduped.length,
    sources: SOURCES.length,
    scannedAt: new Date().toISOString(),
  })
}
