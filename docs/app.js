(function(){
"use strict";
const D = window.RERA_DATA;
const app = document.getElementById("app");
const BY_ID = Object.fromEntries(D.projects.map(p => [p.id, p]));
const state = { filter: "all", sort: "units" };

const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num = n => n == null ? "–" : Number(n).toLocaleString("en-IN");
const pct = n => n == null ? "–" : (Math.round(n * 10) / 10) + "%";
const cr = inr => inr == null ? "–" : "Rs " + (inr / 1e7).toFixed(1) + " Cr";
const crShort = inr => inr == null ? 0 : inr / 1e7;
const shortQ = q => q.replace(/^(Q\d) (\d{4})-(\d{2})$/, "$1 $2-$3").replace(/^(Q\d) 20(\d{2})-(\d{2})$/, "$1 $2-$3");
const qlabel = q => { const m = q.match(/^(Q\d) (\d{4})-(\d{2})$/); return m ? m[1] + " FY" + m[2].slice(2) + "-" + m[3] : q; };

function parseDMY(s){
  if(!s) return null;
  const m = String(s).match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
  if(!m) return null;
  return new Date(+m[3], +m[2]-1, +m[1]);
}
function elapsedPct(p, asOf){
  const s = parseDMY(p.start), e = parseDMY(p.completion), a = parseDMY(asOf);
  if(!s || !e || !a || e <= s) return null;
  return Math.max(0, Math.min(100, (a - s) / (e - s) * 100));
}
function tileStyle(v){
  if(v == null) return {bg:"#d1d5db", fg:"#374151"};
  const l = 90 - v * 0.5;               // 90% light at 0, 40% at 100
  return {bg:`hsl(238 70% ${l}%)`, fg: l > 62 ? "#1f2937" : "#fff"};
}
function badgeFor(tone){ return tone === "warn" ? "warn" : tone === "good" ? "good" : "info"; }
function levelBadge(p){
  if(p.data_level === "full") return '<span class="badge good">Full filing data</span>';
  if(p.data_level === "detail") return '<span class="badge info">Units only</span>';
  return '<span class="badge">Limited data</span>';
}
function ring(v, size=112){
  const r = 46, c = 2*Math.PI*r, val = v == null ? 0 : v;
  return `<svg class="ring" viewBox="0 0 120 120" width="${size}" height="${size}" role="img" aria-label="${pct(v)} built">
    <defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#db2777"/></linearGradient></defs>
    <circle class="track" cx="60" cy="60" r="${r}" fill="none" stroke-width="11"/>
    <circle class="val" data-target="${c*(1-val/100)}" data-c="${c}" cx="60" cy="60" r="${r}" fill="none" stroke-width="11" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c}" transform="rotate(-90 60 60)"/>
    <text x="60" y="66" text-anchor="middle" font-size="22">${v == null ? "–" : Math.round(v) + "%"}</text></svg>`;
}
function animateRings(root){
  root.querySelectorAll("circle.val").forEach(c => requestAnimationFrame(() => setTimeout(() => c.setAttribute("stroke-dashoffset", c.dataset.target), 60)));
}
function animateBars(root){
  root.querySelectorAll(".bar>i").forEach(i => requestAnimationFrame(() => setTimeout(() => i.style.width = i.dataset.w, 60)));
}
function bar(v, warn){ return `<div class="bar${warn?" warn":""}"><i data-w="${Math.max(0, Math.min(100, v || 0))}%"></i></div>`; }

function projectCard(p){
  const L = p.latest;
  const sold = L ? L.sold_pct : null;
  const gap = L && L.schedule_gap_pts;
  const badge = gap >= 5 ? '<span class="badge warn">Behind schedule</span>' : (gap != null && gap <= -5 ? '<span class="badge good">Ahead</span>' : (L ? '<span class="badge good">On track</span>' : ""));
  return `<a class="card tap" href="#/p/${esc(p.id)}">
    <div class="row"><div><div class="bname">${esc(p.name)}</div><div class="meta">${esc(p.promoter || "")}</div></div>${badge}</div>
    <div class="kv"><span>Built</span><b>${L && L.pct != null ? pct(L.pct) : "–"}</b></div>
    ${bar(L ? L.pct : 0, gap >= 5)}
    <div class="kv"><span>Sold</span><b>${sold != null ? pct(sold) + " · " + num(L.booked) + "/" + num(L.total) : "–"}</b></div>
    <div class="meta">${esc(p.taluk || p.district || "")} · ${levelBadgeText(p)}</div>
  </a>`;
}
function levelBadgeText(p){
  if(p.data_level === "full") return "full filing data";
  if(p.data_level === "detail") return "units only, no quarterly filings";
  return "limited data (older format)";
}

function homeView(){
  const L = D.projects.filter(p => p.latest);
  const units = L.reduce((s,p)=>s+p.latest.total,0);
  const booked = L.reduce((s,p)=>s+p.latest.booked,0);
  const wsum = L.reduce((s,p)=>s+(p.latest.pct||0)*p.latest.total,0);
  const wunits = L.filter(p=>p.latest.pct!=null).reduce((s,p)=>s+p.latest.total,0);
  const alerts = D.projects.flatMap(p => p.insights.filter(i=>i.tone==="warn").map(i => ({p, text:i.text}))).slice(0, 6);
  return `<div class="view">
    <div class="topbar"><div><h1>Bengaluru builders</h1><div class="sub">${D.projects.length} projects across ${D.builders.length} builders · from Karnataka RERA</div></div></div>
    <div class="card hero">
      <div class="sub">Sold across tracked projects with quarterly data</div>
      <div style="font-size:34px;font-weight:800;letter-spacing:-.02em;margin-top:4px">${wunits ? pct(booked/units*100) : "–"}</div>
      <div class="stats">
        <div class="stat"><b>${num(booked)}</b><span>units booked of ${num(units)}</span></div>
        <div class="stat"><b>${wunits ? pct(wsum/wunits) : "–"}</b><span>avg. built (unit-weighted)</span></div>
        <div class="stat"><b>${L.length}</b><span>projects with filings</span></div>
      </div>
    </div>
    <h2>Needs attention</h2>
    <div class="card">${alerts.length ? alerts.map(a => `<a class="insight" href="#/p/${esc(a.p.id)}"><span class="dot warn"></span><p><b>${esc(a.p.name)}:</b> ${esc(a.text)}</p></a>`).join("") : '<div class="empty">Nothing flagged.</div>'}</div>
    <h2>Builders</h2>
    <div class="grid2">${D.builders.map(builderCard).join("")}</div>
  </div>`;
}
function builderCard(b){
  return `<a class="card tap bcard" href="#/b/${esc(b.builder)}">
    <div class="bname">${esc(b.builder)}</div>
    <div class="meta">${b.projects} projects · ${b.with_quarterly} with filings</div>
    <div class="kv"><span>Sold</span><b>${pct(b.sold_pct)}</b></div>${bar(b.sold_pct)}
    <div class="kv"><span>Built</span><b>${pct(b.built_pct)}</b></div>${bar(b.built_pct, b.behind>0)}
    <div class="meta">${b.behind ? b.behind + " behind schedule" : "No schedule flags"}</div>
  </a>`;
}
function buildersView(){
  return `<div class="view">
    <div class="topbar"><div><h1>Builders</h1><div class="sub">Tap a builder to see its projects</div></div></div>
    <div class="grid2">${D.builders.map(builderCard).join("")}</div>
    <p class="note">Sold and built figures use projects with quarterly filings only. Projects with limited data are counted in the project total but not in these percentages.</p>
  </div>`;
}
function builderView(name){
  const b = D.builders.find(x => x.builder === name);
  if(!b) return notFound();
  let list = D.projects.filter(p => p.builder === name);
  const f = state.filter;
  if(f === "full") list = list.filter(p => p.data_level === "full");
  if(f === "behind") list = list.filter(p => p.latest && p.latest.schedule_gap_pts >= 5);
  if(f === "limited") list = list.filter(p => p.data_level !== "full");
  const key = {units:p=>-(p.latest?p.latest.total:0), progress:p=>-(p.latest?p.latest.pct||0:0), sold:p=>-(p.latest?p.latest.sold_pct||0:0)}[state.sort];
  list = list.slice().sort((a,b)=> (key(a)-key(b)) || (a.name||"").localeCompare(b.name||""));
  const chips = [["all","All"],["full","Full data"],["behind","Behind schedule"],["limited","Limited data"]];
  return `<div class="view">
    <div class="topbar"><a class="back" href="#/builders" aria-label="Back">&#8249;</a><div><h1>${esc(name)}</h1><div class="sub">${b.projects} projects · ${num(b.units)} units tracked</div></div></div>
    <div class="card"><div class="stats" style="grid-template-columns:1fr 1fr 1fr;color:var(--ink)">
      <div class="stat"><b style="color:var(--ink)">${pct(b.sold_pct)}</b><span style="color:var(--muted)">sold</span></div>
      <div class="stat"><b style="color:var(--ink)">${pct(b.built_pct)}</b><span style="color:var(--muted)">built</span></div>
      <div class="stat"><b style="color:var(--ink)">${b.behind}</b><span style="color:var(--muted)">behind</span></div></div></div>
    <div class="chips" role="tablist">${chips.map(([k,l])=>`<button class="chip${f===k?" on":""}" data-filter="${k}">${l}</button>`).join("")}</div>
    <div class="toolbar"><span class="meta">${list.length} project${list.length===1?"":"s"}</span>
      <select class="select" id="sort" aria-label="Sort"><option value="units"${state.sort==="units"?" selected":""}>Largest first</option><option value="progress"${state.sort==="progress"?" selected":""}>Most built</option><option value="sold"${state.sort==="sold"?" selected":""}>Most sold</option></select></div>
    ${list.length ? list.map(projectCard).join("") : '<div class="empty">No projects match this filter.</div>'}
  </div>`;
}

function trendChart(p){
  const qs = p.quarters;
  if(qs.length < 1) return "";
  const W=320,H=170,pl=34,pr=28,pt=16,pb=26, w=W-pl-pr, h=H-pt-pb;
  const n=qs.length, x=i => n===1 ? pl+w/2 : pl+14 + i*(w-28)/(n-1), y=v => pt + (1 - v/100)*h;
  const built = qs.map((q,i)=>`${x(i)},${y(q.pct||0)}`).join(" ");
  const el = qs.map((q,i)=>{ const e=elapsedPct(p, q.submitted); return e==null?null:`${x(i)},${y(e)}`; }).filter(Boolean).join(" ");
  const grid = [0,50,100].map(g=>`<line x1="${pl}" x2="${W-pr}" y1="${y(g)}" y2="${y(g)}" stroke="var(--line)" stroke-width="1"/><text x="${pl-6}" y="${y(g)+4}" text-anchor="end" font-size="10" fill="var(--muted)">${g}</text>`).join("");
  const dots = qs.map((q,i)=>`<circle cx="${x(i)}" cy="${y(q.pct||0)}" r="4" fill="#4f46e5"/><text x="${x(i)}" y="${y(q.pct||0)-8}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink)">${q.pct!=null?Math.round(q.pct)+"%":""}</text>`).join("");
  const labels = qs.map((q,i)=>`<text x="${x(i)}" y="${H-6}" text-anchor="middle" font-size="9.5" fill="var(--muted)">${esc(shortQ(q.q).replace(/ \d{4}-\d{2}$/,"").replace(/ 20/," "))}</text>`).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Built percent by quarter">${grid}
    ${el?`<polyline points="${el}" fill="none" stroke="var(--warn)" stroke-width="2" stroke-dasharray="4 4"/>`:""}
    <polyline points="${built}" fill="none" stroke="#4f46e5" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}${labels}</svg>
    <div class="legend2"><span><span class="sw" style="background:#4f46e5"></span> Built (filed)</span><span><span class="sw" style="background:var(--warn)"></span> Time elapsed</span></div>`;
}
function salesChart(p){
  const qs = p.quarters; if(!qs.length) return "";
  const W=320,H=150,pl=8,pr=8,pt=18,pb=24,w=W-pl-pr,h=H-pt-pb;
  const max = Math.max(...qs.map(q=>q.total||0),1);
  const bw = Math.min(42, w/qs.length*0.55);
  const bars = qs.map((q,i)=>{
    const cx = pl + (i+0.5)*w/qs.length, bh = (q.booked/max)*h, yy = pt+h-bh;
    return `<rect x="${cx-bw/2}" y="${yy}" width="${bw}" height="${bh}" rx="6" fill="url(#gb)"/>
      <text x="${cx}" y="${yy-5}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink)">${num(q.booked)}</text>
      <text x="${cx}" y="${H-6}" text-anchor="middle" font-size="9.5" fill="var(--muted)">${esc(qlabel(q.q).replace(/ FY/," "))}</text>`;
  }).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Units booked by quarter"><defs><linearGradient id="gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7c3aed"/><stop offset="1" stop-color="#4f46e5"/></linearGradient></defs>${bars}</svg>`;
}
function cashChart(p){
  const qs = p.quarters; if(!qs.length || qs.every(q=>q.collected==null)) return "";
  const W=320,H=160,pl=8,pr=8,pt=18,pb=24,w=W-pl-pr,h=H-pt-pb;
  const max = Math.max(...qs.map(q=>Math.max(crShort(q.collected),crShort(q.withdrawn))),1);
  const slot = w/qs.length, bw = Math.min(16, slot*0.3);
  const bars = qs.map((q,i)=>{
    const cx = pl+(i+0.5)*slot;
    const c = crShort(q.collected), wd = crShort(q.withdrawn);
    const hc = c/max*h, hw = wd/max*h;
    return `<rect x="${cx-bw-2}" y="${pt+h-hc}" width="${bw}" height="${hc}" rx="4" fill="#4f46e5"/>
      <rect x="${cx+2}" y="${pt+h-hw}" width="${bw}" height="${hw}" rx="4" fill="#16a34a"/>
      <text x="${cx}" y="${H-6}" text-anchor="middle" font-size="9.5" fill="var(--muted)">${esc(qlabel(q.q).replace(/ FY/," "))}</text>`;
  }).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Collected and withdrawn by quarter">${bars}</svg>
    <div class="legend2"><span><span class="sw" style="background:#4f46e5"></span> Collected (Rs Cr)</span><span><span class="sw" style="background:#16a34a"></span> Withdrawn (Rs Cr)</span></div>`;
}
let selTower = null;
function towerBlock(p){
  const last = p.quarters[p.quarters.length-1]; if(!last || !last.towers.length) return "";
  const towers = last.towers;
  if(selTower == null || !towers.some(t=>t.name===selTower)) selTower = towers[0].name;
  const t = towers.find(x=>x.name===selTower);
  const tiles = towers.map(tw => {
    const s = tileStyle(tw.pct);
    const short = tw.name.replace(/^Building (\d+) - Tower /,"B$1·T").replace(/^Building (\d+) Tower /,"B$1·T");
    return `<button class="tile${tw.name===selTower?" on":""}" data-tower="${esc(tw.name)}" style="background:${s.bg};color:${s.fg}" aria-label="${esc(tw.name)} ${pct(tw.pct)}">${esc(short)}<br>${pct(tw.pct)}</button>`;
  }).join("");
  const floors = t ? Object.entries(t.floors).sort((a,b)=>Number(b[0])-Number(a[0])).map(([f,v])=>{
    const s = tileStyle(v); return `<div class="fl" style="background:${s.bg};color:${s.fg}">F${f}<br>${pct(v)}</div>`;
  }).join("") : "";
  return `<div class="legend" style="margin:0 0 6px"><span>Tower built % (latest filing)</span></div>
    <div class="heat">${tiles}</div>
    <div class="legend"><span class="sw" style="background:hsl(238 70% 88%)"></span>0%<span class="sw" style="background:hsl(238 70% 40%)"></span>100%</div>
    ${t ? `<h3 style="font-size:14px;margin:14px 0 4px">${esc(t.name)} · floors</h3><div class="meta">${pct(t.pct)} built · ${num(t.units_booked)}/${num(t.units_total)} sold</div><div class="floors">${floors}</div>` : ""}`;
}

function projectView(id){
  const p = BY_ID[id]; if(!p) return notFound();
  const L = p.latest;
  const back = `#/b/${esc(p.builder)}`;
  const head = `<div class="topbar"><a class="back" href="${back}" aria-label="Back">&#8249;</a><div><h1 style="font-size:20px">${esc(p.name)}</h1><div class="sub">${esc(p.promoter||"")}</div></div></div>`;
  const meta = `<div class="card"><div class="row" style="justify-content:flex-start;gap:6px;flex-wrap:wrap">${levelBadge(p)}<span class="badge">${esc(p.status||"Approved")}</span></div>
    <div class="kv"><span>District</span><b>${esc(p.district||"–")}${p.taluk?" · "+esc(p.taluk):""}</b></div>
    <div class="kv"><span>RERA no.</span><b style="font-size:12px;word-break:break-all">${esc(p.reg_no||"–")}</b></div>
    <div class="kv"><span>Start</span><b>${esc(p.start||"–")}</b></div>
    <div class="kv"><span>Proposed completion</span><b>${esc(p.completion||"–")}</b></div>
    <div class="kv"><span>Towers · units</span><b>${p.towers!=null?num(p.towers):"–"} · ${num(p.units)}</b></div>
    <div class="kv"><span>Project cost</span><b>${cr(p.cost_inr)}</b></div></div>`;
  if(!L){
    return `<div class="view">${head}${meta}
      <div class="card"><b>Limited data</b><p class="note" style="margin-top:6px">This project's portal record has no quarterly progress filings in the format we read. We show what the record contains. Check the RERA portal for the full filing.</p></div>
      ${p.flags.map(f=>`<div class="flag">${esc(f)}</div>`).join("")}
      <a class="linkbtn" href="https://rera.karnataka.gov.in/viewAllProjects" target="_blank" rel="noopener">Open K-RERA project list &#8599;</a></div>`;
  }
  const gap = L.schedule_gap_pts;
  const gapTxt = gap==null ? "" : gap>=5 ? `<span class="badge warn">${Math.round(gap)} pts behind time</span>` : gap<=-5 ? `<span class="badge good">${Math.round(-gap)} pts ahead</span>` : `<span class="badge good">On track</span>`;
  const hero = `<div class="card"><div class="ring-wrap">${ring(L.pct)}
      <div><div class="meta">Built, as filed</div><div style="font-size:20px;font-weight:750;margin:2px 0 6px">${pct(L.pct)}</div>
      <div class="meta">Time used</div><div style="font-weight:650;margin:2px 0 6px">${pct(L.time_elapsed_pct)}</div>${gapTxt}
      <div class="meta" style="margin-top:6px">As of filing ${esc(L.as_of)}</div></div></div></div>`;
  const kpis = `<div class="kpis">
      <div class="kpi"><b>${pct(L.sold_pct)}</b><span>${num(L.booked)} of ${num(L.total)} sold</span></div>
      <div class="kpi"><b>${num(L.available)}</b><span>units available</span></div>
      <div class="kpi"><b>${cr(p.quarters[p.quarters.length-1].collected)}</b><span>collected from buyers</span></div>
      <div class="kpi"><b>${cr(p.quarters[p.quarters.length-1].withdrawn)}</b><span>withdrawn for project</span></div></div>`;
  const ins = p.insights.length ? `<h2>Insights</h2><div class="card">${p.insights.map(i=>`<div class="insight"><span class="dot ${i.tone==="warn"?"warn":i.tone==="good"?"good":""}"></span><p>${esc(i.text)}</p></div>`).join("")}</div>` : "";
  const flags = p.flags.map(f=>`<div class="flag">${esc(f)}</div>`).join("");
  return `<div class="view">${head}${meta}${hero}${kpis}${ins}${flags}
    <h2>Progress trend</h2><div class="card">${trendChart(p)}</div>
    <h2>Bookings by quarter</h2><div class="card">${salesChart(p)}</div>
    <h2>Collected vs withdrawn</h2><div class="card">${cashChart(p)}
      <p class="note">Withdrawals above collections are flagged in insights. Check the RERA account split before drawing conclusions.</p></div>
    <h2>Towers and floors</h2><div class="card">${towerBlock(p)}</div>
    <p class="note">Figures are as filed by the promoter on the K-RERA portal for each quarter. We have not verified them independently.</p>
    <a class="linkbtn" href="https://rera.karnataka.gov.in/viewAllProjects" target="_blank" rel="noopener">Open K-RERA project list &#8599;</a>
  </div>`;
}

function alertsView(){
  const rows = D.projects.flatMap(p => p.insights.filter(i=>i.tone==="warn").map(i=>({p,text:i.text})));
  const byB = D.builders.map(b => ({b: b.builder, items: rows.filter(r=>r.p.builder===b.builder)})).filter(x=>x.items.length);
  return `<div class="view">
    <div class="topbar"><div><h1>Alerts</h1><div class="sub">${rows.length} items to check across ${byB.length} builders</div></div></div>
    ${byB.length ? byB.map(g=>`<h2>${esc(g.b)}</h2><div class="card">${g.items.map(r=>`<a class="insight" href="#/p/${esc(r.p.id)}"><span class="dot warn"></span><p><b>${esc(r.p.name)}:</b> ${esc(r.text)}</p></a>`).join("")}</div>`).join("") : '<div class="empty">Nothing flagged.</div>'}
  </div>`;
}
function aboutView(){
  return `<div class="view">
    <div class="topbar"><div><h1>About</h1><div class="sub">Data: Karnataka RERA public records</div></div></div>
    <div class="card"><h2 style="margin-top:0">What this shows</h2><p>Progress and sales for Bengaluru projects by ${D.builders.map(b=>esc(b.builder)).join(", ")}, taken from each project's public RERA record and quarterly progress filings.</p></div>
    <div class="card"><h2 style="margin-top:0">How the numbers are made</h2>
      <p><b>Built %</b> is the project completion the promoter filed. <b>Time used</b> is how far through the project window the filing date falls. Gap is the difference; positive means behind.</p>
      <p style="margin-top:8px"><b>Sold %</b> is units booked divided by total units in the latest filing.</p>
      <p style="margin-top:8px"><b>Collected</b> is advance from buyers. <b>Withdrawn</b> is money taken out of the project account.</p></div>
    <div class="card"><h2 style="margin-top:0">Limits</h2>
      <p>Figures are self-reported by promoters and can contain errors. Some older records use a different format and do not include quarterly filings; they are labelled as limited data.</p>
      <p style="margin-top:8px">Builder matches use the promoter name, or the project name where the promoter is a separate group company. Those are marked.</p></div>
    <p class="note">Updated ${esc(D.generated)}. Source: <a class="linkbtn" style="margin:0" href="${esc(D.source)}" target="_blank" rel="noopener">rera.karnataka.gov.in</a></p>
  </div>`;
}
function notFound(){ return `<div class="view"><div class="topbar"><a class="back" href="#/">&#8249;</a><h1>Not found</h1></div></div>`; }

function setTab(name){
  document.querySelectorAll(".tabbar a").forEach(a => a.classList.toggle("on", a.dataset.tab === name));
}
function render(){
  const h = location.hash.replace(/^#\/?/, "");
  const parts = h.split("/").map(decodeURIComponent);
  let html, tab = "home";
  selTower = (parts[0]==="p") ? selTower : null;
  if(parts[0]==="builders"){ html = buildersView(); tab="builders"; }
  else if(parts[0]==="b"){ html = builderView(parts[1]); tab="builders"; }
  else if(parts[0]==="p"){ html = projectView(parts[1]); tab="builders"; }
  else if(parts[0]==="alerts"){ html = alertsView(); tab="alerts"; }
  else if(parts[0]==="about"){ html = aboutView(); tab="about"; }
  else html = homeView();
  app.innerHTML = html;
  setTab(tab);
  const root = app;
  animateRings(root); animateBars(root);
  window.scrollTo(0,0);
}
document.addEventListener("click", e => {
  const chip = e.target.closest(".chip");
  if(chip){ state.filter = chip.dataset.filter; render(); return; }
  const tile = e.target.closest(".tile");
  if(tile){ selTower = tile.dataset.tower; const p = BY_ID[location.hash.split("/")[2]]; app.querySelectorAll(".tile").forEach(t=>t.classList.toggle("on", t.dataset.tower===selTower));
    if(p){ const last = p.quarters[p.quarters.length-1]; const t = last.towers.find(x=>x.name===selTower);
      const fl = app.querySelector(".floors"); const h3 = app.querySelector(".card h3");
      if(fl && t){ fl.innerHTML = Object.entries(t.floors).sort((a,b)=>Number(b[0])-Number(a[0])).map(([f,v])=>{const s=tileStyle(v); return `<div class="fl" style="background:${s.bg};color:${s.fg}">F${f}<br>${pct(v)}</div>`;}).join(""); }
      if(h3 && t) h3.textContent = t.name + " · floors";
      }
    return; }
});
document.addEventListener("change", e => { if(e.target.id==="sort"){ state.sort = e.target.value; render(); } });
window.addEventListener("hashchange", render);
if(!location.hash) location.hash = "#/";
render();
})();
