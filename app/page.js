'use client'
import { useState, useEffect, useCallback } from 'react'

// ─── STATIC DATA ────────────────────────────────────────
const KLINIKEN = [
  { name:'LMU Klinikum',              city:'München',          url:'https://www.lmu-klinikum.de/jobs' },
  { name:'TUM Klinikum r.d.Isar',     city:'München',          url:'https://mri.tum.de/de/karriere/stellenangebote' },
  { name:'München Klinik (4 Std.)',   city:'München',          url:'https://www.muenchen-klinik.de/jobs/assistenzarzt/' },
  { name:'Rotkreuzklinikum',          city:'München',          url:'https://rotkreuzklinikum-muenchen.de/stellenangebote/' },
  { name:'Helios Klinikum West',      city:'München',          url:'https://www.helios-gesundheit.de/karriere/standorte/muenchen/jobs/' },
  { name:'Barmherzige Brüder',        city:'München',          url:'https://www.barmherzige-muenchen.de/karriere/offene-stellen/' },
  { name:'Krankenhaus Dritter Orden', city:'München',          url:'https://www.dritter-orden.de/karriere/' },
  { name:'Deutsches Herzzentrum',     city:'München',          url:'https://www.dhm.mhn.de/karriere/' },
  { name:'Schön Klinik München',      city:'München',          url:'https://www.schoen-klinik.de/karriere' },
  { name:'Klinik Augustinum',         city:'München',          url:'https://www.augustinum-kliniken.de/karriere' },
  { name:'Asklepios Gauting',         city:'Gauting',          url:'https://www.asklepios.com/gauting/karriere/' },
  { name:'Klinikum Starnberg',        city:'Starnberg',        url:'https://www.klinikum-starnberg.de/karriere' },
  { name:'Klinikum Dachau',           city:'Dachau',           url:'https://www.klinikum-dachau.de/karriere' },
  { name:'Klinikum FFB',              city:'Fürstenfeldbruck', url:'https://www.klinikum-ffb.de/karriere' },
  { name:'Kreisklinik Ebersberg',     city:'Ebersberg',        url:'https://www.kreisklinik-ebersberg.de/karriere' },
  { name:'Kliniken Südostbayern',     city:'Rosenheim',        url:'https://www.kliniken-suedostbayern.de/karriere' },
  { name:'Klinikum Ingolstadt',       city:'Ingolstadt',       url:'https://www.klinikum-ingolstadt.de/karriere' },
  { name:'UK Augsburg',               city:'Augsburg',         url:'https://www.uk-augsburg.de/karriere' },
  { name:'Klinikum Freising',         city:'Freising',         url:'https://www.klinikum-freising.de/karriere' },
  { name:'Klinik Landsberg',          city:'Landsberg a.L.',   url:'https://www.klinikum-landsberg.de/karriere' },
]

const PORTALE = [
  { name:'Stepstone',       hint:'Assistenzarzt Anästhesie München', url:'https://www.stepstone.de/jobs/assistenzarzt-anaesthesie/in-muenchen' },
  { name:'Indeed',          hint:'Anästhesiologie München',          url:'https://de.indeed.com/jobs?q=assistenzarzt+an%C3%A4sthesiologie&l=M%C3%BCnchen' },
  { name:'Medi-Jobs',       hint:'Anästhesie München',               url:'https://www.medi-jobs.de/jobs/Anaesthesie/Bayern/Muenchen/' },
  { name:'Ärzteblatt',      hint:'Anästhesiologie München',          url:'https://aerztestellen.aerzteblatt.de/de/stellen/muenchen' },
  { name:'PraktischArzt',   hint:'Anästhesie München',               url:'https://www.praktischarzt.de/anaesthesie/muenchen/' },
  { name:'Valmedi',         hint:'Assistenzarzt Anästhesie',         url:'https://www.valmedi.de/jobs/assistenzarzt-anaesthesiologie-muenchen' },
  { name:'Ärztestellen.de', hint:'Anästhesiologie München',          url:'https://www.aerztestellen.de/stellen/fach/anaesthesiologie/ort/muenchen' },
]

const STORAGE_KEY = 'anae_jobs_v3'

// ─── STYLES (all inline – no external CSS dependency issues) ────────────────
const S = {
  app: { minHeight:'100vh', background:'#0f0f0f', color:'#f0f0f0', fontFamily:"'DM Sans',sans-serif", fontSize:15, paddingBottom:40 },
  topbar: { position:'sticky', top:0, zIndex:50, background:'rgba(15,15,15,0.93)', backdropFilter:'blur(18px)', WebkitBackdropFilter:'blur(18px)', borderBottom:'1px solid rgba(255,255,255,0.07)', padding:'14px 18px 10px' },
  appName: { fontSize:17, fontWeight:600, letterSpacing:-0.3 },
  appSub: { fontSize:11, color:'#555', fontFamily:"'DM Mono',monospace", marginTop:1 },
  badge: { display:'inline-block', marginLeft:8, verticalAlign:'middle', background:'rgba(34,197,94,0.11)', border:'1px solid rgba(34,197,94,0.28)', color:'#22c55e', fontSize:11, fontWeight:500, padding:'2px 8px', borderRadius:20 },
  searchWrap: { padding:'16px 18px 10px' },
  searchBtn: (disabled) => ({ width:'100%', background: disabled ? '#2a2a2a' : '#22c55e', color: disabled ? '#555' : '#000', border:'none', borderRadius:14, padding:'17px 20px', fontSize:16, fontWeight:600, letterSpacing:-0.2, display:'flex', alignItems:'center', justifyContent:'center', gap:10, transition:'opacity .15s', WebkitAppearance:'none', cursor: disabled ? 'not-allowed' : 'pointer' }),
  ring: (spin) => ({ width:18, height:18, border:'2.5px solid currentColor', borderTopColor:'transparent', borderRadius:'50%', flexShrink:0, animation: spin ? 'spin .7s linear infinite' : 'none' }),
  hint: { fontSize:11, color:'#555', textAlign:'center', marginTop:7, fontFamily:"'DM Mono',monospace" },
  stats: { display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:9, padding:'4px 18px 12px' },
  stat: { background:'#1a1a1a', border:'1px solid rgba(255,255,255,0.07)', borderRadius:9, padding:'12px 10px', textAlign:'center' },
  statV: (color) => ({ fontSize:24, fontWeight:600, fontFamily:"'DM Mono',monospace", lineHeight:1, marginBottom:3, color }),
  statL: { fontSize:11, color:'#555' },
  lastScan: { textAlign:'center', fontSize:11, color:'#555', fontFamily:"'DM Mono',monospace", padding:'0 18px 10px' },
  notif: { margin:'0 18px 12px', background:'rgba(34,197,94,0.11)', border:'1px solid rgba(34,197,94,0.28)', borderRadius:9, padding:'11px 14px', fontSize:13, color:'#22c55e', display:'flex', alignItems:'center', gap:8 },
  notifX: { marginLeft:'auto', background:'none', border:'none', color:'#22c55e', fontSize:18, lineHeight:1, cursor:'pointer' },
  tabs: { display:'flex', padding:'0 18px 0', borderBottom:'1px solid rgba(255,255,255,0.07)', marginBottom:14 },
  tab: (on) => ({ flex:1, padding:'10px 6px', fontSize:13, fontWeight: on ? 500 : 400, background:'transparent', border:'none', borderBottom: on ? '2px solid #22c55e' : '2px solid transparent', color: on ? '#f0f0f0' : '#555', marginBottom:-1, transition:'all .15s', cursor:'pointer' }),
  filters: { display:'flex', gap:7, padding:'0 18px 12px', overflowX:'auto', WebkitOverflowScrolling:'touch' },
  fp: (on) => ({ flexShrink:0, fontSize:13, padding:'6px 14px', borderRadius:20, border: on ? '1px solid #f0f0f0' : '1px solid rgba(255,255,255,0.13)', background: on ? '#f0f0f0' : 'transparent', color: on ? '#0f0f0f' : '#999', whiteSpace:'nowrap', fontWeight: on ? 500 : 400, cursor:'pointer' }),
  jobList: { padding:'0 18px', display:'flex', flexDirection:'column', gap:10 },
  jcard: (isNew, done) => ({ background:'#1a1a1a', border: isNew ? '1px solid rgba(34,197,94,0.28)' : '1px solid rgba(255,255,255,0.07)', borderLeft: isNew ? '3px solid #22c55e' : undefined, borderRadius:14, padding:15, opacity: done ? 0.45 : 1, animation:'fadeUp .28s ease both' }),
  jtitle: { fontSize:14, fontWeight:500, lineHeight:1.35, marginBottom:4, letterSpacing:-0.2 },
  jmeta: { fontSize:11, color:'#555', fontFamily:"'DM Mono',monospace", marginBottom:9, lineHeight:1.7 },
  hosp: { color:'#999', fontWeight:500 },
  tags: { display:'flex', flexWrap:'wrap', gap:5, marginBottom:11 },
  tag: (bg, color, brd) => ({ fontSize:11, padding:'2px 8px', borderRadius:20, fontWeight:500, background:bg, color, border:`1px solid ${brd}` }),
  jacts: { display:'flex', gap:7, alignItems:'center', flexWrap:'wrap' },
  jlink: { fontSize:13, color:'#3b82f6', fontWeight:500, flex:1, minWidth:0, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' },
  noLink: { fontSize:12, color:'#555', flex:1 },
  abtn: (color, brd) => ({ fontSize:12, padding:'6px 11px', borderRadius:9, border:`1px solid ${brd}`, background:'transparent', color, whiteSpace:'nowrap', cursor:'pointer' }),
  empty: { textAlign:'center', padding:'44px 20px', color:'#555', fontSize:13, lineHeight:1.9, border:'1px dashed rgba(255,255,255,0.13)', borderRadius:14 },
  emptyIco: { fontSize:32, marginBottom:10 },
  kGrid: { display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, padding:'0 18px' },
  klink: { background:'#1a1a1a', border:'1px solid rgba(255,255,255,0.07)', borderRadius:9, padding:'11px 12px', display:'block' },
  klinkN: { fontSize:12, fontWeight:500, lineHeight:1.3, marginBottom:2 },
  klinkC: { fontSize:10, color:'#555', fontFamily:"'DM Mono',monospace" },
  pList: { display:'flex', flexDirection:'column', gap:7, padding:'0 18px' },
  plink: { background:'#1a1a1a', border:'1px solid rgba(255,255,255,0.07)', borderRadius:9, padding:'13px 14px', display:'flex', alignItems:'center', justifyContent:'space-between' },
  plinkN: { fontSize:13, fontWeight:500 },
  plinkH: { fontSize:11, color:'#555', marginTop:1 },
  plinkA: { color:'#555', fontSize:14 },
}

// ─── COMPONENT ──────────────────────────────────────────
export default function Home() {
  const [jobs, setJobs]       = useState([])
  const [filter, setFilter]   = useState('all')
  const [scanning, setScanning] = useState(false)
  const [lastScan, setLastScan] = useState('')
  const [notif, setNotif]     = useState(0)
  const [hint, setHint]       = useState('Portale + Karriereseiten aller Kliniken')
  const [tab, setTab]         = useState('jobs')

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
      setJobs(stored)
      const newCount = stored.filter(j => j.isNew && !j.removed).length
      if (newCount > 0) setNotif(newCount)
    } catch {}
    setLastScan(localStorage.getItem('anae_last_scan') || '')
  }, [])

  const persist = useCallback((next) => {
    setJobs(next)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch {}
  }, [])

  const doScan = useCallback(async () => {
    if (scanning) return
    setScanning(true)
    setHint('Suche läuft…')
    setNotif(0)
    try {
      const res  = await fetch('/api/search')
      const data = await res.json()
      const today = new Date().toLocaleDateString('de-DE')
      const now   = new Date().toLocaleTimeString('de-DE', { hour:'2-digit', minute:'2-digit' })
      const ts    = `${today}, ${now} Uhr`
      setJobs(prev => {
        const prevIds = new Set(prev.map(j => j.id))
        const fresh   = (data.jobs || []).filter(j => !prevIds.has(j.id)).map(j => ({ ...j, isNew:true, removed:false, applied:false, foundDate:today }))
        const merged  = [...fresh, ...prev]
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(merged)) } catch {}
        if (fresh.length > 0) setNotif(fresh.length)
        setHint(fresh.length > 0 ? `✓ ${fresh.length} neue Stelle(n) gefunden!` : '✓ Fertig – keine neuen Stellen')
        return merged
      })
      setLastScan(ts)
      try { localStorage.setItem('anae_last_scan', ts) } catch {}
    } catch (e) {
      setHint('Fehler – bitte erneut versuchen')
    }
    setScanning(false)
  }, [scanning])

  const markSeen      = id => persist(jobs.map(j => j.id===id ? {...j,isNew:false}    : j))
  const toggleApplied = id => persist(jobs.map(j => j.id===id ? {...j,applied:!j.applied} : j))
  const removeJob     = id => persist(jobs.map(j => j.id===id ? {...j,removed:true}   : j))

  const active  = jobs.filter(j => !j.removed)
  const newCnt  = active.filter(j => j.isNew).length
  const appCnt  = active.filter(j => j.applied).length

  const visible = active.filter(j => {
    if (filter==='new')     return j.isNew
    if (filter==='applied') return j.applied
    if (filter==='active')  return !j.applied
    return true
  }).sort((a,b) => (b.isNew?1:0)-(a.isNew?1:0))

  return (
    <>
      <style>{`
        @keyframes spin { to { transform:rotate(360deg) } }
        @keyframes fadeUp { from{opacity:0;transform:translateY(9px)} to{opacity:1;transform:none} }
        * { box-sizing:border-box; -webkit-tap-highlight-color:transparent; }
        a { text-decoration:none; color:inherit; }
      `}</style>

      <div style={S.app}>

        {/* TOPBAR */}
        <div style={S.topbar}>
          <div style={S.appName}>
            Anästhesie Jobs
            {newCnt > 0 && <span style={S.badge}>{newCnt} neu</span>}
          </div>
          <div style={S.appSub}>München &amp; Umgebung</div>
        </div>

        {/* SEARCH */}
        <div style={S.searchWrap}>
          <button style={S.searchBtn(scanning)} onClick={doScan} disabled={scanning}>
            <div style={S.ring(scanning)} />
            <span>{scanning ? 'Suche läuft…' : lastScan ? 'Erneut suchen' : 'Jetzt suchen'}</span>
          </button>
          <div style={S.hint}>{hint}</div>
        </div>

        {/* STATS */}
        <div style={S.stats}>
          <div style={S.stat}><div style={S.statV('#f0f0f0')}>{active.length}</div><div style={S.statL}>Stellen</div></div>
          <div style={S.stat}><div style={S.statV('#22c55e')}>{newCnt}</div><div style={S.statL}>Neue</div></div>
          <div style={S.stat}><div style={S.statV('#3b82f6')}>{appCnt}</div><div style={S.statL}>Beworben</div></div>
        </div>

        {lastScan && <div style={S.lastScan}>Letzter Scan: <span style={{color:'#999'}}>{lastScan}</span></div>}

        {notif > 0 && (
          <div style={S.notif}>
            🔔 <strong>{notif} neue Stelle{notif>1?'n':''}</strong> gefunden!
            <button style={S.notifX} onClick={() => setNotif(0)}>✕</button>
          </div>
        )}

        {/* TABS */}
        <div style={S.tabs}>
          {[['jobs','Stellen'],['kliniken','Kliniken'],['portale','Portale']].map(([t,l]) => (
            <button key={t} style={S.tab(tab===t)} onClick={() => setTab(t)}>{l}</button>
          ))}
        </div>

        {/* TAB: JOBS */}
        {tab==='jobs' && <>
          {active.length > 0 && (
            <div style={S.filters}>
              {[['all','Alle'],['new','Neu'],['active','Aktiv'],['applied','Beworben']].map(([f,l]) => (
                <button key={f} style={S.fp(filter===f)} onClick={() => setFilter(f)}>{l}</button>
              ))}
            </div>
          )}
          <div style={S.jobList}>
            {visible.length === 0
              ? <div style={S.empty}><div style={S.emptyIco}>🔍</div>{active.length===0 ? <>Noch keine Stellen.<br/>Tippe auf <strong>„Jetzt suchen"</strong>.</> : 'Keine Stellen in dieser Ansicht.'}</div>
              : visible.map((j,i) => (
                <div key={j.id} style={{...S.jcard(j.isNew, j.applied), animationDelay:`${i*.05}s`}}>
                  <div style={S.jtitle}>{j.title}</div>
                  <div style={S.jmeta}>
                    <span style={S.hosp}>{j.hospital}</span>{j.city ? ` · ${j.city}` : ''}<br/>
                    {j.postDate && `Ausgeschrieben: ${j.postDate} · `}Gefunden: {j.foundDate}{j.source ? ` · ${j.source}` : ''}
                  </div>
                  <div style={S.tags}>
                    <span style={S.tag('rgba(59,130,246,0.11)','#3b82f6','rgba(59,130,246,0.18)')}>{j.city?.toLowerCase().includes('münchen') ? 'München' : j.city||'Umgebung'}</span>
                    {j.type     && <span style={S.tag('rgba(255,255,255,0.04)','#999','rgba(255,255,255,0.07)')}>{j.type}</span>}
                    {j.postDate && <span style={S.tag('rgba(245,158,11,0.11)','#f59e0b','rgba(245,158,11,0.18)')}>{j.postDate}</span>}
                    {j.source   && <span style={S.tag('rgba(255,255,255,0.03)','#555','rgba(255,255,255,0.07)')}>{j.source}</span>}
                    {j.isNew    && <span style={S.tag('rgba(34,197,94,0.11)','#22c55e','rgba(34,197,94,0.28)')}>NEU</span>}
                    {j.applied  && <span style={S.tag('rgba(59,130,246,0.11)','#3b82f6','rgba(59,130,246,0.18)')}>Beworben</span>}
                  </div>
                  <div style={S.jacts}>
                    {j.url ? <a style={S.jlink} href={j.url} target="_blank" rel="noopener">Zur Anzeige →</a> : <span style={S.noLink}>Kein Link</span>}
                    <button style={S.abtn('#999','rgba(255,255,255,0.13)')} onClick={() => markSeen(j.id)}>✓</button>
                    <button style={S.abtn(j.applied?'#f87171':'#22c55e', j.applied?'rgba(248,113,113,0.3)':'rgba(34,197,94,0.28)')} onClick={() => toggleApplied(j.id)}>{j.applied?'Zurück':'Beworben'}</button>
                    <button style={S.abtn('#f87171','rgba(248,113,113,0.3)')} onClick={() => removeJob(j.id)}>✕</button>
                  </div>
                </div>
              ))
            }
          </div>
        </>}

        {/* TAB: KLINIKEN */}
        {tab==='kliniken' && (
          <div style={S.kGrid}>
            {KLINIKEN.map(k => (
              <a key={k.name} style={S.klink} href={k.url} target="_blank" rel="noopener">
                <div style={S.klinkN}>{k.name} ↗</div>
                <div style={S.klinkC}>{k.city}</div>
              </a>
            ))}
          </div>
        )}

        {/* TAB: PORTALE */}
        {tab==='portale' && (
          <div style={S.pList}>
            {PORTALE.map(p => (
              <a key={p.name} style={S.plink} href={p.url} target="_blank" rel="noopener">
                <div><div style={S.plinkN}>{p.name}</div><div style={S.plinkH}>{p.hint}</div></div>
                <div style={S.plinkA}>↗</div>
              </a>
            ))}
          </div>
        )}

        <div style={{height:32}} />
      </div>
    </>
  )
}
