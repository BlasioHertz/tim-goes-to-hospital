import * as cheerio from 'cheerio'

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'de-DE,de;q=0.9',
  'Accept-Encoding': 'gzip, deflate, br',
  'Cache-Control': 'no-cache',
}

const SOURCES = [
  { name: 'Medi-Jobs',     url: 'https://www.medi-jobs.de/jobs/Anaesthesie/Bayern/Muenchen/', type: 'medijobs' },
  { name: 'PraktischArzt', url: 'https://www.praktischarzt.de/anaesthesie/muenchen/',          type: 'praktischarzt' },
  { name: 'Valmedi',       url: 'https://www.valmedi.de/jobs/assistenzarzt-anaesthesiologie-muenchen', type: 'generic', kw: ['anästhes','anaesthes','assistenzarzt'] },
  { name: 'München Klinik',url: 'https://www.muenchen-klinik.de/jobs/assistenzarzt/',          type: 'muenchen-klinik' },
  { name: 'Rotkreuzklinikum', url: 'https://rotkreuzklinikum-muenchen.de/stellenangebote/',   type: 'generic', kw: ['anästhes','anaesthes'] },
  { name: 'TUM Klinikum',  url: 'https://mri.tum.de/de/karriere/stellenangebote',             type: 'generic', kw: ['anästhes','anaesthes','assistenzarzt'] },
  { name: 'Ärzteblatt',    url: 'https://aerztestellen.aerzteblatt.de/de/stellen?ort=M%C3%BCnchen&fachgebiet=An%C3%A4sthesiologie', type: 'generic', kw: ['anästhes','anaesthes','assistenz'] },
]

async function fetchPage(url) {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(9000) })
    if (!res.ok) return null
    return await res.text()
  } catch { return null }
}

function makeId(title, src) {
  return (src + '-' + title).toLowerCase().replace(/[äöüß]/g, c => ({'ä':'ae','ö':'oe','ü':'ue','ß':'ss'}[c]||c)).replace(/[^a-z0-9]+/g,'-').slice(0,60)
}

function extractDate(text = '') {
  const m = text.match(/(\d{1,2})[.\-\/](\d{1,2})[.\-\/](\d{2,4})/)
  if (m) {
    const [,d,mo,y] = m
    const year = y.length === 2 ? '20'+y : y
    return `${d.padStart(2,'0')}.${mo.padStart(2,'0')}.${year}`
  }
  const m2 = text.match(/vor\s+(\d+)\s+Tag/i)
  if (m2) {
    const d = new Date(); d.setDate(d.getDate() - parseInt(m2[1]))
    return d.toLocaleDateString('de-DE')
  }
  // ISO date
  const m3 = text.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (m3) return `${m3[3]}.${m3[2]}.${m3[1]}`
  return null
}

function isRelevant(text) {
  const t = text.toLowerCase()
  return (t.includes('anästhes') || t.includes('anaesthes')) &&
    (t.includes('assistenzarzt') || t.includes('assistenzärztin') ||
     t.includes('arzt in weiterbildung') || t.includes('aiw') || t.includes('assistenzärzt'))
}

function scrapeMediJobs(html) {
  const $ = cheerio.load(html)
  const jobs = []
  $('a[href]').each((_, el) => {
    const title = $(el).text().trim()
    if (!title || title.length < 15 || !isRelevant(title)) return
    const href = $(el).attr('href')
    const row = $(el).closest('tr, li, div')
    const dateText = row.find('td:last-child, .date, time').first().text()
    const hospital = row.find('td:nth-child(2), .employer').first().text().trim()
    jobs.push({
      id: makeId(title, 'medijobs'),
      title, hospital: hospital || 'München',
      city: 'München', type: 'Vollzeit',
      postDate: extractDate(dateText),
      url: href?.startsWith('http') ? href : 'https://www.medi-jobs.de' + (href||''),
      source: 'Medi-Jobs',
    })
  })
  return jobs
}

function scrapePraktischArzt(html) {
  const $ = cheerio.load(html)
  const jobs = []
  $('article, .job-listing, .result-item, li').each((_, el) => {
    const titleEl = $(el).find('h2, h3, .job-title, a').first()
    const title = titleEl.text().trim()
    if (!title || !isRelevant(title)) return
    const company = $(el).find('.hospital, .employer, .company').first().text().trim()
    const dateText = $(el).find('time, .date').first().attr('datetime') || $(el).find('time, .date').first().text()
    const link = titleEl.attr('href') || $(el).find('a').first().attr('href')
    jobs.push({
      id: makeId(title, 'praktischarzt'),
      title, hospital: company || 'München',
      city: 'München', type: 'Vollzeit',
      postDate: extractDate(dateText||''),
      url: link?.startsWith('http') ? link : 'https://www.praktischarzt.de' + (link||''),
      source: 'PraktischArzt',
    })
  })
  return jobs
}

function scrapeMuenchenKlinik(html) {
  const $ = cheerio.load(html)
  const jobs = []
  $('a[href*="stellenangebot"]').each((_, el) => {
    const title = $(el).text().trim()
    if (!title || title.length < 12 || !isRelevant(title)) return
    const href = $(el).attr('href')
    const parent = $(el).closest('li, div, tr')
    const dateText = parent.find('time, .date, .datum').first().text()
    jobs.push({
      id: makeId(title, 'muenchen-klinik'),
      title, hospital: 'München Klinik',
      city: 'München', type: 'Vollzeit/Teilzeit',
      postDate: extractDate(dateText),
      url: href?.startsWith('http') ? href : 'https://www.muenchen-klinik.de' + (href||''),
      source: 'München Klinik',
    })
  })
  return jobs
}

function scrapeGeneric(html, sourceName, baseUrl, keywords) {
  const $ = cheerio.load(html)
  const jobs = []
  const origin = (() => { try { return new URL(baseUrl).origin } catch { return '' } })()
  const seen = new Set()

  $('a[href]').each((_, el) => {
    const title = $(el).text().trim()
    if (!title || title.length < 12) return
    const kw = keywords || ['anästhes','anaesthes']
    const t = title.toLowerCase()
    if (!kw.some(k => t.includes(k))) return
    const key = title.slice(0,40).toLowerCase()
    if (seen.has(key)) return
    seen.add(key)

    const href = $(el).attr('href')
    const parent = $(el).closest('tr, li, article, .job-item, div')
    const dateText = parent.find('time, .date, .datum, td:last-child').first().text() +
                     ' ' + ($(el).closest('[data-date]').attr('data-date')||'')

    jobs.push({
      id: makeId(title, sourceName),
      title, hospital: sourceName,
      city: 'München', type: 'Vollzeit',
      postDate: extractDate(dateText),
      url: href?.startsWith('http') ? href : origin + (href||''),
      source: sourceName,
    })
  })
  return jobs
}

export async function GET() {
  const settled = await Promise.allSettled(
    SOURCES.map(async s => {
      const html = await fetchPage(s.url)
      if (!html) return []
      switch (s.type) {
        case 'medijobs':       return scrapeMediJobs(html)
        case 'praktischarzt':  return scrapePraktischArzt(html)
        case 'muenchen-klinik':return scrapeMuenchenKlinik(html)
        default:               return scrapeGeneric(html, s.name, s.url, s.kw)
      }
    })
  )

  const all = settled.flatMap(r => r.status === 'fulfilled' ? r.value : [])
  const seen = new Set()
  const deduped = all.filter(j => {
    if (seen.has(j.id)) return false
    seen.add(j.id)
    return true
  })

  return Response.json({ jobs: deduped, count: deduped.length, scannedAt: new Date().toISOString() })
}
