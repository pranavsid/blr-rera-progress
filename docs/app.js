(function(){
"use strict";
const D = window.RERA_DATA;
const app = document.getElementById("app");
const tidy = n => { const t = (n||"").trim(); return t && t === t.toUpperCase() && /\s/.test(t) ? t.toLowerCase().replace(/(^|[\s(\-@])([a-z])/g, (m,a,c)=>a+c.toUpperCase()).replace(/\b(Ii|Iii|Iv|Vi)\b/g, x=>x.toUpperCase()) : t; };
D.projects.forEach(p => { p.name = tidy(p.name); });
const BY_ID = Object.fromEntries(D.projects.map(p => [p.id, p]));
const state = { filter: "all", sort: "units", builder: null, alertB: "all" };
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const BRAND = {
  Prestige:  { c:"#b08d3c", img:"logos/prestige.png",  pad:true,  full:"Prestige Group" },
  Brigade:   { c:"#1c75bc", img:"logos/brigade.png",   pad:true,  full:"Brigade Group" },
  Sobha:     { c:"#9a7b2f", img:"logos/sobha.png",     pad:false, full:"Sobha Limited" },
  Godrej:    { c:"#5b8f2e", img:"logos/godrej.svg",    pad:false, full:"Godrej Properties" },
  Sumadhura: { c:"#d19a2a", img:"logos/sumadhura.png", pad:false, full:"Sumadhura Group" },
  Mahindra:  { c:"#e31837", img:"logos/mahindra.svg",  pad:false, full:"Mahindra Lifespaces" },
  "Total Environment": { c:"#2f6f5e", img:"logos/totalenv.png", pad:true, full:"Total Environment" }
};
const brand = n => BRAND[n] || { c:"#64748b", img:"", pad:false, full:n };

const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num = n => n == null ? "–" : Number(n).toLocaleString("en-IN");
const r1 = n => Math.round(n * 10) / 10;
const pct = n => n == null ? "–" : r1(n) + "%";
const cr = inr => inr == null ? "–" : "₹" + (inr / 1e7).toLocaleString("en-IN", {maximumFractionDigits:1}) + " Cr";
const crN = inr => inr == null ? 0 : inr / 1e7;
const qlabel = q => { const m = String(q).match(/^(Q\d) (\d{4})-(\d{2})$/); return m ? m[1] + " FY" + m[2].slice(2) + "-" + m[3] : q; };
const ICON = {
  back:'<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  search:'<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
  out:'<svg class="i" viewBox="0 0 24 24" aria-hidden="true" style="width:16px;height:16px"><path d="M8 16L16 8M9 8h7v7"/></svg>',
  pin:'<svg class="i" viewBox="0 0 24 24" aria-hidden="true" style="width:16px;height:16px"><path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>'
};

function parseDMY(s){
  const m = String(s || "").match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
  return m ? new Date(+m[3], +m[2]-1, +m[1]) : null;
}
function fmtDate(s){
  const d = parseDMY(s); if(!d) return s || "–";
  return d.toLocaleDateString("en-IN", {day:"numeric", month:"short", year:"numeric"});
}
function elapsedPct(p, asOf){
  const s = parseDMY(p.start), e = parseDMY(p.completion), a = parseDMY(asOf);
  if(!s || !e || !a || e <= s) return null;
  return Math.max(0, Math.min(100, (a - s) / (e - s) * 100));
}
function tileStyle(v){
  if(v == null) return {bg:"#d6d3cb", fg:"#3b3f47"};
  v = Math.max(0, Math.min(100, v));
  const l = 90 - v * 0.62, sat = 55 + v*0.15;
  const a = sat/100*Math.min(l/100, 1 - l/100), f = n => { const k = (n + 172/30) % 12; return l/100 - a*Math.max(-1, Math.min(k-3, 9-k, 1)); };
  const lum = [f(0),f(8),f(4)].map(c => c <= .03928 ? c/12.92 : Math.pow((c+.055)/1.055, 2.4)), L = .2126*lum[0] + .7152*lum[1] + .0722*lum[2];
  const dark = (L+.05)/(0.0185+.05) > 1.05/(L+.05);
  return {bg:`hsl(172 ${sat}% ${l}%)`, fg: dark ? "#10231f" : "#fff"};
}
function logo(name, size){
  const b = brand(name);
  if(!b.img) return `<span class="logo" style="--s:${size}px;background:${b.c}"><i>${esc(name[0])}</i></span>`;
  return `<span class="logo${b.pad?" pad":""}" style="--s:${size}px"><img src="${b.img}" alt="" loading="lazy" onerror="this.parentNode.style.background='${b.c}';this.parentNode.innerHTML='<i>${esc(name[0])}</i>'"></span>`;
}
function status(p){
  const L = p.latest, gap = L && L.schedule_gap_pts;
  if(!L) return {t:"Limited data", k:""};
  if(L.pct != null && L.pct >= 100) return {t:"Completed", k:"good"};
  if(L.overdue) return {t:"Past due date", k:"warn"};
  if(gap == null) return {t:"Filed", k:"info"};
  if(gap >= 5) return {t:"Behind schedule", k:"warn"};
  if(gap <= -5) return {t:"Ahead", k:"good"};
  return {t:"On track", k:"good"};
}
function shortStatus(s){ const t = String(s||"").replace(/\s+/g," ").trim(); const cut = t.split(/\s+(?:As per|Vide|Order|Dated)\b/i)[0]; const w = cut.length > 28 ? cut.slice(0,27).trim() + "…" : cut; return w === w.toUpperCase() ? w.charAt(0) + w.slice(1).toLowerCase() : w; }
function staleFlag(p){ const a = p.latest && parseDMY(p.latest.as_of); if(!a) return ""; const d = Math.floor((Date.now() - a) / 864e5); return d > 200 ? `<div class="flag">Latest filing is ${d} days old (${esc(fmtDate(p.latest.as_of))}). Progress may have moved on.</div>` : ""; }
function levelBadge(p){
  if(p.data_level === "full") return '<span class="pill good">Full filing data</span>';
  if(p.data_level === "detail") return '<span class="pill info">Units only</span>';
  return '<span class="pill">Limited data</span>';
}
function mini(v, size, warn){
  const r = 20, c = 2*Math.PI*r, has = v != null;
  return `<svg class="mini${warn?" warn":""}${has?"":" off"}" viewBox="0 0 50 50" width="${size}" height="${size}" role="img" aria-label="${has ? pct(v)+" built" : "No progress data"}">
    <circle class="track" cx="25" cy="25" r="${r}" fill="none" stroke-width="5.5"/>
    <circle class="val" data-target="${c*(1-(has?v:0)/100)}" cx="25" cy="25" r="${r}" fill="none" stroke-width="5.5" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}" transform="rotate(-90 25 25)"/>
    <text x="25" y="29" text-anchor="middle" font-size="${has?12:13}">${has ? Math.round(v) : "–"}</text></svg>`;
}
function ring(v){
  const r = 52, c = 2*Math.PI*r, val = v == null ? 0 : v;
  return `<svg class="ring" viewBox="0 0 132 132" role="img" aria-label="${pct(v)} built">
    <circle class="track" cx="66" cy="66" r="${r}" fill="none" stroke-width="13"/>
    <circle class="val" data-target="${c*(1-val/100)}" cx="66" cy="66" r="${r}" fill="none" stroke-width="13" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}" transform="rotate(-90 66 66)"/>
    <text x="66" y="68" text-anchor="middle" font-size="30" letter-spacing="-1">${v == null ? "–" : Math.round(v) + "%"}</text>
    <text x="66" y="87" text-anchor="middle" font-size="11" style="fill:var(--muted);font-weight:600">built</text></svg>`;
}
const meter = (v, cls) => `<div class="meter"><i class="${cls||"built"}" data-w="${Math.max(0, Math.min(100, v || 0))}%"></i></div>`;
const mrow = (label, v, cls) => `<div class="m"><span>${label}</span><div class="meter"><i class="${cls}" data-w="${Math.max(0, Math.min(100, v || 0))}%"></i></div><b class="num">${pct(v)}</b></div>`;

function projectCard(p){
  const L = p.latest, st = status(p);
  return `<a class="card pc" href="#/p/${esc(p.id)}" aria-label="${esc(p.name)}, ${esc(st.t)}">
    ${mini(L ? L.pct : null, 56, st.k === "warn")}
    <div class="grow">
      <div class="row" style="align-items:flex-start"><div class="name">${esc(p.name)}</div></div>
      <div class="meta">${esc(p.taluk || p.district || "Bengaluru")}${p.units ? " · " + num(p.units) + " units" : ""}</div>
      ${L && L.sold_pct != null ? meter(L.sold_pct, "sold") + `<div class="l2"><span><b>${pct(L.sold_pct)}</b> sold</span><span class="pill ${st.k}">${st.t}</span></div>` : `<div class="l2"><span>${p.data_level === "detail" ? "Units only, no quarterly filings" : "Older filing format"}</span><span class="pill">${st.t}</span></div>`}
    </div></a>`;
}

/* ---------- search ---------- */
const INDEX = D.projects.map(p => ({p, t: (p.name + " " + (p.promoter||"") + " " + (p.taluk||"") + " " + p.builder).toLowerCase()}));
function searchBox(){
  return `<div class="search" role="search"><span aria-hidden="true">${ICON.search}</span>
    <input id="q" type="search" inputmode="search" autocomplete="off" enterkeyhint="search" placeholder="Search ${D.projects.length} projects" aria-label="Search projects" aria-controls="sr">
    <div id="sr" aria-live="polite"></div></div>`;
}
const qByHash = {};
function runSearch(q){
  qByHash[location.hash || "#/"] = q;
  const out = document.getElementById("sr"); if(!out) return;
  const toks = q.toLowerCase().split(/\s+/).filter(Boolean);
  if(!toks.length){ out.innerHTML = ""; return; }
  const hit = INDEX.filter(x => toks.every(t => x.t.includes(t))).sort((a,b) => (b.p.units||0) - (a.p.units||0));
  out.innerHTML = `<div class="results">${hit.length ? hit.slice(0,8).map(({p}) => `<a href="#/p/${esc(p.id)}">${logo(p.builder,36)}<div class="grow"><div class="name" style="font-size:14.5px">${esc(p.name)}</div><div class="meta">${esc(p.builder)} · ${esc(p.taluk||"Bengaluru")}</div></div>${p.latest&&p.latest.pct!=null?`<span class="pill">${Math.round(p.latest.pct)}% built</span>`:""}</a>`).join("") + (hit.length>8?`<div class="none">+ ${hit.length-8} more, refine your search</div>`:"") : '<div class="none">No project matches that search.</div>'}</div>`;
}

/* ---------- views ---------- */
function homeView(){
  const L = D.projects.filter(p => p.latest);
  const units = L.reduce((s,p)=>s+p.latest.total,0), booked = L.reduce((s,p)=>s+p.latest.booked,0);
  const wp = L.filter(p=>p.latest.pct!=null), wsum = wp.reduce((s,p)=>s+p.latest.pct*p.latest.total,0), wunits = wp.reduce((s,p)=>s+p.latest.total,0);
  const soldAll = units ? booked/units*100 : null;
  const behind = L.filter(p => p.latest.schedule_gap_pts >= 5).sort((a,b)=>b.latest.schedule_gap_pts-a.latest.schedule_gap_pts).slice(0,8);
  const nBehind = L.filter(p => p.latest.schedule_gap_pts >= 5).length;
  return `<div class="view">
    <div class="head"><div class="eyebrow">Karnataka RERA · Bengaluru</div><h1 id="h1" tabindex="-1" style="margin-top:8px">Builder tracker</h1>
      <div class="sub">${D.projects.length} projects · ${D.builders.length} builders · updated ${esc(fmtUpdated())}</div></div>
    ${searchBox()}
    <section class="card hero" aria-label="Headline numbers">
      <div class="eyebrow">Units sold, projects with filings</div>
      <div class="big num"><span data-count="${soldAll==null?"":soldAll.toFixed(1)}" data-fmt="pct1">${pct(soldAll).replace("%","")}</span><small>%</small></div>
      <p class="sub">${num(booked)} of ${num(units)} units booked</p>
      <div class="stats">
        <div class="stat"><b class="num">${pct(wunits ? wsum/wunits : null)}</b><span>average built, unit-weighted</span></div>
        <div class="stat"><b class="num">${L.length}</b><span>projects with quarterly filings</span></div>
        <div class="stat"><b class="num">${nBehind}</b><span>running behind schedule</span></div>
      </div></section>
    <h2>Builders at a glance <small>Tap for projects</small></h2>
    <div class="card cmp-card"><div class="cmp">${D.builders.map(b => `<a href="#/b/${esc(b.builder)}" aria-label="${esc(b.builder)}, ${pct(b.sold_pct)} sold, ${pct(b.built_pct)} built">
      <div class="gap">${logo(b.builder,44)}<div class="grow"><div class="name">${esc(b.builder)}</div><div class="meta">${b.projects} projects · ${b.with_quarterly} with filings</div></div>${b.behind?`<span class="pill warn">${b.behind} behind</span>`:`<span class="pill good">On track</span>`}</div>
      ${mrow("Sold", b.sold_pct, "sold")}${mrow("Built", b.built_pct, "built")}</a>`).join("")}</div></div>
    <p class="note">Percentages cover projects with quarterly filings only.</p>
    ${behind.length ? `<h2>Furthest behind schedule <small><a href="#/alerts" style="text-decoration:underline">All alerts</a></small></h2>
    <div class="snap" tabindex="0" aria-label="Projects furthest behind schedule">${behind.map(p => `<a class="card alertc" href="#/p/${esc(p.id)}">
      <div class="gap">${logo(p.builder,34)}<div class="grow"><div class="meta" style="margin:0">${esc(p.builder)}</div></div></div>
      <div class="gapnum num">${r1(p.latest.schedule_gap_pts)}<small> pts behind</small></div>
      <div class="name" style="margin-top:6px">${esc(p.name)}</div>
      <div class="meta" style="margin-top:6px">${pct(p.latest.pct)} built, ${pct(p.latest.time_elapsed_pct)} of time used</div></a>`).join("")}</div>` : ""}
  </div>`;
}
function fmtUpdated(){ const d = new Date(D.generated); return isNaN(d) ? D.generated : d.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"}); }

function builderCard(b){
  const br = brand(b.builder);
  return `<a class="card bcard" style="--bc:${br.c}" href="#/b/${esc(b.builder)}" aria-label="${esc(b.builder)}, ${b.projects} projects">
    <div class="gap">${logo(b.builder,52)}<div class="grow"><div class="name" style="font-size:18px">${esc(b.builder)}</div><div class="meta">${b.builder===br.full?`${b.projects} projects`:esc(br.full)}</div></div></div>
    <div class="rings"><div class="rg">${mini(b.sold_pct,50,false).replace('class="mini','class="mini sold-ring')}<div><b class="num">${pct(b.sold_pct)}</b><span>sold</span></div></div>
      <div class="rg">${mini(b.built_pct,50,false)}<div><b class="num">${pct(b.built_pct)}</b><span>built</span></div></div></div>
    <div class="row" style="margin-top:14px"><span class="meta" style="margin:0">${b.projects} projects · ${b.with_quarterly} with filings</span>${b.behind?`<span class="pill warn">${b.behind} behind</span>`:`<span class="pill good">On track</span>`}</div></a>`;
}
function buildersView(){
  return `<div class="view"><div class="head"><div class="eyebrow">Tier-1 developers</div><h1 id="h1" tabindex="-1" style="margin-top:8px">Builders</h1><div class="sub">Tap a builder to see every project</div></div>
    ${searchBox()}<div class="bgrid">${D.builders.map(builderCard).join("")}</div>
    <p class="note">Sold and built figures use projects with quarterly filings only. Other projects count in the totals but not in these percentages. Logos belong to their owners and are used for identification.</p></div>`;
}
function builderView(raw){
  const b = D.builders.find(x => x.builder.toLowerCase() === String(raw||"").toLowerCase());
  if(!b) return notFound();
  const name = b.builder;
  if(state.builder !== name){ state.builder = name; state.filter = "all"; state.sort = "units"; }
  const br = brand(name);
  let list = D.projects.filter(p => p.builder === name);
  const f = state.filter;
  if(f === "full") list = list.filter(p => p.data_level === "full");
  if(f === "behind") list = list.filter(p => p.latest && p.latest.schedule_gap_pts >= 5);
  if(f === "limited") list = list.filter(p => p.data_level !== "full");
  const key = {units:p=>-(p.latest?p.latest.total:(p.units||0)), progress:p=>-(p.latest?p.latest.pct||0:-1), sold:p=>-(p.latest?p.latest.sold_pct||0:-1)}[state.sort];
  list = list.slice().sort((a,c)=> (key(a)-key(c)) || (a.name||"").localeCompare(c.name||""));
  const counts = {all:b.projects, full:D.projects.filter(p=>p.builder===name&&p.data_level==="full").length, behind:b.behind, limited:D.projects.filter(p=>p.builder===name&&p.data_level!=="full").length};
  const chips = [["all","All"],["full","Full data"],["behind","Behind schedule"],["limited","Limited data"]];
  return `<div class="view" style="--bc:${br.c}">
    <div class="topbar"><a class="back" href="#/builders" aria-label="Back to builders">${ICON.back}</a><span class="eyebrow">Builder</span></div>
    <section class="card bhead"><div class="gap">${logo(name,64)}<div class="grow"><h1 id="h1" tabindex="-1" style="font-size:26px">${esc(name)}</h1><div class="sub" style="margin-top:4px">${name===br.full?"":esc(br.full)+" · "}${b.projects} projects · ${num(b.units)} units tracked</div></div></div>
      <div class="stats light" style="margin-top:18px"><div class="stat"><b class="num" style="color:var(--sold)">${pct(b.sold_pct)}</b><span>sold</span></div><div class="stat"><b class="num" style="color:var(--built)">${pct(b.built_pct)}</b><span>built</span></div><div class="stat"><b class="num" style="color:${b.behind?"var(--warn)":"var(--good)"}">${b.behind}</b><span>behind schedule</span></div></div></section>
    <div class="chips" role="group" aria-label="Filter projects">${chips.map(([k,l])=>`<button class="chip" data-filter="${k}" aria-pressed="${f===k}">${l} · ${counts[k]}</button>`).join("")}</div>
    <div class="toolbar"><span class="meta" style="margin:0" aria-live="polite">${list.length} project${list.length===1?"":"s"}</span>
      <select class="select" id="sort" aria-label="Sort projects"><option value="units"${state.sort==="units"?" selected":""}>Largest first</option><option value="progress"${state.sort==="progress"?" selected":""}>Most built</option><option value="sold"${state.sort==="sold"?" selected":""}>Most sold</option></select></div>
    <div id="plist">${list.length ? list.map(projectCard).join("") : '<div class="empty">No projects match this filter.</div>'}</div></div>`;
}

/* ---------- charts ---------- */
function trendChart(p){
  const qs = p.quarters; if(qs.length < 1) return "";
  const W=320,H=180,pl=32,pr=24,pt=22,pb=28,w=W-pl-pr,h=H-pt-pb, n=qs.length;
  const x = i => n===1 ? pl+w/2 : pl+12 + i*(w-24)/(n-1), y = v => pt + (1 - v/100)*h;
  const pts = qs.map((q,i)=>[x(i), y(q.pct||0)]);
  const line = pts.map(p=>p.join(",")).join(" ");
  const area = `M${pts[0][0]},${pt+h} L${line.replace(/ /g," L")} L${pts[n-1][0]},${pt+h}Z`;
  const el = qs.map((q,i)=>{ const e=elapsedPct(p, q.submitted); return e==null?null:`${x(i)},${y(e)}`; }).filter(Boolean);
  const grid = [0,50,100].map(g=>`<line x1="${pl}" x2="${W-pr}" y1="${y(g)}" y2="${y(g)}" stroke="var(--line)" stroke-dasharray="${g?"3 4":"0"}"/><text x="${pl-8}" y="${y(g)+3.5}" text-anchor="end" font-size="10" fill="var(--muted)">${g}%</text>`).join("");
  const dots = qs.map((q,i)=>`<circle cx="${x(i)}" cy="${y(q.pct||0)}" r="4.5" fill="var(--card)" stroke="var(--built)" stroke-width="2.5"/><text x="${x(i)}" y="${y(q.pct||0)-11}" text-anchor="middle" font-size="10.5" font-weight="800" fill="var(--ink)">${q.pct!=null?Math.round(q.pct)+"%":""}</text>`).join("");
  const labels = qs.map((q,i)=>`<text x="${x(i)}" y="${H-8}" text-anchor="middle" font-size="9.5" fill="var(--muted)">${esc(qlabel(q.q).replace(/ FY/," '"))}</text>`).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Built percent by quarter: ${qs.map(q=>qlabel(q.q)+" "+pct(q.pct)).join(", ")}"><defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--built)" stop-opacity=".28"/><stop offset="1" stop-color="var(--built)" stop-opacity="0"/></linearGradient></defs>${grid}
    ${n>1?`<path d="${area}" fill="url(#ag)"/>`:""}
    ${el.length>1?`<polyline points="${el.join(" ")}" fill="none" stroke="var(--time)" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"/>`:""}
    ${n>1?`<polyline points="${line}" fill="none" stroke="var(--built)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`:""}${dots}${labels}</svg>
    <div class="legend2"><span><span class="sw" style="background:var(--built)"></span>Built (as filed)</span><span><span class="sw" style="background:var(--time)"></span>Time elapsed</span></div>`;
}
function salesChart(p){
  const qs = p.quarters; if(!qs.length) return "";
  if(qs.every(q => !q.total)) return '<p class="note" style="margin:0">These filings carry no unit counts, so there is nothing to chart.</p>';
  const W=320,H=160,pl=8,pr=8,pt=22,pb=26,w=W-pl-pr,h=H-pt-pb;
  const max = Math.max(...qs.map(q=>q.total||0),1), bw = Math.min(44, w/qs.length*0.56);
  const bars = qs.map((q,i)=>{
    const cx = pl + (i+0.5)*w/qs.length, bh = Math.max(2,(q.booked/max)*h), yy = pt+h-bh;
    return `<rect x="${cx-bw/2}" y="${yy}" width="${bw}" height="${bh}" rx="8" fill="url(#gb)"/>
      <text x="${cx}" y="${yy-6}" text-anchor="middle" font-size="10.5" font-weight="800" fill="var(--ink)">${num(q.booked)}</text>
      <text x="${cx}" y="${H-8}" text-anchor="middle" font-size="9.5" fill="var(--muted)">${esc(qlabel(q.q).replace(/ FY/," '"))}</text>`;
  }).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Units booked by quarter: ${qs.map(q=>qlabel(q.q)+" "+num(q.booked)).join(", ")}"><defs><linearGradient id="gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--sold2)"/><stop offset="1" stop-color="var(--sold)"/></linearGradient></defs>${bars}</svg>
    <div class="legend2"><span>Units booked of ${num(qs[qs.length-1].total)} in the latest filing</span></div>`;
}
function cashChart(p){
  const qs = p.quarters; if(!qs.length || qs.every(q=>q.collected==null)) return "";
  const W=320,H=164,pl=8,pr=8,pt=18,pb=26,w=W-pl-pr,h=H-pt-pb;
  const max = Math.max(...qs.map(q=>Math.max(crN(q.collected),crN(q.withdrawn))),1);
  const slot = w/qs.length, bw = Math.min(18, slot*0.3);
  const bars = qs.map((q,i)=>{
    const cx = pl+(i+0.5)*slot, hc = crN(q.collected)/max*h, hw = crN(q.withdrawn)/max*h;
    return `<rect x="${cx-bw-2}" y="${pt+h-hc}" width="${bw}" height="${hc}" rx="5" fill="var(--sold)"/><rect x="${cx+2}" y="${pt+h-hw}" width="${bw}" height="${hw}" rx="5" fill="var(--time)"/>
      <text x="${cx}" y="${H-8}" text-anchor="middle" font-size="9.5" fill="var(--muted)">${esc(qlabel(q.q).replace(/ FY/," '"))}</text>`;
  }).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Collected and withdrawn by quarter in rupees crore">${bars}</svg>
    <div class="legend2"><span><span class="sw" style="background:var(--sold)"></span>Collected (₹ Cr)</span><span><span class="sw" style="background:var(--time)"></span>Withdrawn (₹ Cr)</span></div>`;
}
let selTower = null;
function floorsHtml(t){
  return Object.entries(t.floors).sort((a,b)=>Number(b[0])-Number(a[0])).map(([f,v])=>{ const s=tileStyle(v); return `<div class="fl" style="background:${s.bg};color:${s.fg}">F${esc(f)}<br>${pct(v)}</div>`; }).join("");
}
function towerBlock(p){
  const last = p.quarters[p.quarters.length-1]; if(!last || !last.towers.length) return "";
  const towers = last.towers;
  if(selTower == null || !towers.some(t=>t.name===selTower)) selTower = towers[0].name;
  const t = towers.find(x=>x.name===selTower);
  const tiles = towers.map(tw => { const s = tileStyle(tw.pct);
    const short = tw.name.replace(/Building\s*/i,"B").replace(/Tower\s*/i,"T").replace(/\s*-\s*/g,"·").replace(/·+/g,"·").replace(/\s+/g," ").trim();
    return `<button class="tile" aria-pressed="${tw.name===selTower}" data-tower="${esc(tw.name)}" style="background:${s.bg};color:${s.fg}" aria-label="${esc(tw.name)}, ${pct(tw.pct)} built">${esc(short)}<br>${pct(tw.pct)}</button>`; }).join("");
  return `<div class="meta" style="margin:0 0 4px">${towers.length} tower${towers.length===1?"":"s"}, built % per latest filing. Tap one for floors.</div>
    <div class="heat">${tiles}</div><div class="scale">0%<i></i>100%</div>
    ${t ? `<h3 id="ftitle" style="font-size:15px;margin:18px 0 2px;font-weight:800">${esc(t.name)} · floors</h3><div class="meta" id="fmeta" style="margin:0">${pct(t.pct)} built · ${num(t.units_booked)}/${num(t.units_total)} sold</div><div class="floors" id="floors">${floorsHtml(t)}</div>` : ""}`;
}

function projectView(id){
  const p = BY_ID[id]; if(!p) return notFound();
  const L = p.latest, br = brand(p.builder), st = status(p), lastQ = p.quarters[p.quarters.length-1];
  const head = `<div class="topbar"><a class="back" href="#/b/${esc(p.builder)}" aria-label="Back to ${esc(p.builder)}">${ICON.back}</a>${logo(p.builder,36)}<span class="eyebrow">${esc(p.builder)}</span></div>
    <div class="head" style="margin-top:0"><h1 id="h1" tabindex="-1" style="font-size:26px">${esc(p.name)}</h1><div class="sub">${esc(p.promoter||"")}${p.taluk?" · "+esc(p.taluk):""}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px">${levelBadge(p)}<span class="pill ${st.k}">${st.t}</span>${p.status?`<span class="pill">${esc(shortStatus(p.status))}</span>`:""}</div></div>`;
  const maps = (p.lat && p.lon) ? `<a class="btn ghost" href="https://www.google.com/maps?q=${p.lat},${p.lon}" target="_blank" rel="noopener">${ICON.pin} View on map</a>` : "";
  const links = `<div>${maps}<a class="btn ghost" href="https://rera.karnataka.gov.in/viewAllProjects" target="_blank" rel="noopener">K-RERA portal ${ICON.out}</a></div>`;
  const details = `<h2>Project details</h2><div class="card"><dl class="dl">
    <dt>RERA number</dt><dd style="font-size:12.5px">${esc(p.reg_no||"–")}</dd>
    <dt>District</dt><dd>${esc(p.district||"–")}</dd>
    <dt>Start</dt><dd>${esc(fmtDate(p.start))}</dd>
    <dt>Proposed completion</dt><dd>${esc(fmtDate(p.completion))}</dd>
    <dt>Towers · units</dt><dd>${p.towers!=null?num(p.towers):"–"} · ${num(p.units)}</dd>
    <dt>Project cost</dt><dd>${cr(p.cost_inr)}</dd></dl></div>`;
  if(!L){
    return `<div class="view" style="--bc:${br.c}">${head}
      <div class="card"><div class="name">Limited data</div><p class="note" style="margin:8px 0 0">This record has no quarterly progress filings in the format we read, so there is no built or sold percentage to show. Check the RERA portal for the full filing.</p></div>
      ${staleFlag(p)}${p.flags.map(f=>`<div class="flag">${esc(f)}</div>`).join("")}${details}${links}</div>`;
  }
  const gap = L.schedule_gap_pts;
  const gapTxt = gap==null ? "" : gap>=5 ? `<span class="pill warn">${Math.round(gap)} pts behind time</span>` : gap<=-5 ? `<span class="pill good">${Math.round(-gap)} pts ahead</span>` : `<span class="pill good">On track</span>`;
  const hero = `<section class="card"><div class="ringbox">${ring(L.pct)}<div class="grow"><div class="meta" style="margin:0">As of filing</div><div style="font-weight:800;font-size:17px;letter-spacing:-.02em;margin-bottom:10px">${esc(fmtDate(L.as_of))}</div>${gapTxt}</div></div>
    <div class="sched"><div class="row"><b style="font-size:14px">Schedule</b><span class="meta" style="margin:0">built vs time used</span></div>
      ${mrow("Built", L.pct, "built")}${mrow("Time", L.time_elapsed_pct, "time")}
      <div class="ends"><span>${esc(fmtDate(p.start))}</span><span>${esc(fmtDate(p.completion))}</span></div></div></section>`;
  const kpis = `<div class="kpis">
      <div class="kpi"><b class="num">${pct(L.sold_pct)}</b><span>${num(L.booked)} of ${num(L.total)} units sold</span></div>
      <div class="kpi"><b class="num">${num(L.available)}</b><span>units still available</span></div>
      <div class="kpi"><b class="num">${cr(lastQ.collected)}</b><span>collected from buyers</span></div>
      <div class="kpi"><b class="num">${cr(lastQ.withdrawn)}</b><span>withdrawn for project</span></div></div>`;
  const ins = p.insights.length ? `<h2>Insights</h2><div class="card">${p.insights.map(i=>`<div class="insight"><span class="dot ${i.tone==="warn"?"warn":i.tone==="good"?"good":""}"></span><p>${esc(i.text)}</p></div>`).join("")}</div>` : "";
  const flags = staleFlag(p) + p.flags.map(f=>`<div class="flag">${esc(f)}</div>`).join("");
  return `<div class="view" style="--bc:${br.c}">${head}${hero}${kpis}${ins}${flags}
    <h2>Progress trend</h2><div class="card">${trendChart(p)}</div>
    <h2>Bookings by quarter</h2><div class="card">${salesChart(p)}</div>
    <h2>Collected vs withdrawn</h2><div class="card">${cashChart(p)}<p class="note" style="margin-bottom:0">Withdrawals above collections are flagged in insights. Check the RERA account split before drawing conclusions.</p></div>
    ${towerBlock(p) ? `<h2>Towers and floors</h2><div class="card">${towerBlock(p)}</div>` : ""}
    ${details}<p class="note">Figures are as filed by the promoter on the K-RERA portal for each quarter. They are not independently verified.</p>${links}</div>`;
}

function alertsView(){
  const rows = D.projects.flatMap(p => p.insights.filter(i=>i.tone==="warn").map(i=>({p,text:i.text})));
  const opts = D.builders.filter(b => rows.some(r=>r.p.builder===b.builder));
  const sel = state.alertB;
  const shown = sel==="all" ? rows : rows.filter(r=>r.p.builder===sel);
  const byB = opts.map(b => ({b:b.builder, items: shown.filter(r=>r.p.builder===b.builder)})).filter(x=>x.items.length);
  return `<div class="view"><div class="head"><div class="eyebrow">Worth a closer look</div><h1 id="h1" tabindex="-1" style="margin-top:8px">Alerts</h1><div class="sub">${shown.length} item${shown.length===1?"":"s"} to check. These are prompts to verify on the portal, not conclusions.</div></div>
    <div class="chips" role="group" aria-label="Filter by builder"><button class="chip" data-alertb="all" aria-pressed="${sel==="all"}">All · ${rows.length}</button>${opts.map(b=>`<button class="chip" data-alertb="${esc(b.builder)}" aria-pressed="${sel===b.builder}">${esc(b.builder)} · ${rows.filter(r=>r.p.builder===b.builder).length}</button>`).join("")}</div>
    ${byB.length ? byB.map(g=>`<h2 style="display:flex;align-items:center;justify-content:flex-start;gap:10px">${logo(g.b,30)}${esc(g.b)}</h2><div class="card">${g.items.map(r=>`<a class="insight" href="#/p/${esc(r.p.id)}"><span class="dot warn"></span><p><b>${esc(r.p.name)}</b><br>${esc(r.text)}</p></a>`).join("")}</div>`).join("") : '<div class="empty">Nothing flagged.</div>'}</div>`;
}
function aboutView(){
  return `<div class="view"><div class="head"><div class="eyebrow">Data and method</div><h1 id="h1" tabindex="-1" style="margin-top:8px">About</h1><div class="sub">Karnataka RERA public records</div></div>
    <div class="card"><div class="name">What this shows</div><p style="margin-top:6px">Progress and sales for Bengaluru projects by ${D.builders.map(b=>esc(b.builder)).join(", ")}, taken from each project's public RERA record and quarterly progress filings.</p></div>
    <div class="card"><div class="name">How the numbers are made</div>
      <p style="margin-top:6px"><b>Built %</b> is the completion the promoter filed. <b>Time used</b> is how far through the project window the filing date falls. The gap is the difference; positive means behind.</p>
      <p style="margin-top:8px"><b>Sold %</b> is units booked divided by total units in the latest filing.</p>
      <p style="margin-top:8px"><b>Collected</b> is money received from buyers. <b>Withdrawn</b> is money taken out of the project account.</p></div>
    <div class="card"><div class="name">Limits</div>
      <p style="margin-top:6px">Figures are self-reported by promoters and can contain errors. Older records use a different format with no quarterly filings; they are labelled limited data.</p>
      <p style="margin-top:8px">Builders are matched by promoter name, or by project name where the promoter is a separate group company.</p>
      <p style="margin-top:8px">Logos belong to their respective owners and are used only to identify each builder. This is an independent tool, not affiliated with any builder or with K-RERA.</p></div>
    <p class="note">Updated ${esc(fmtUpdated())}. Source: <a href="${esc(D.source)}" target="_blank" rel="noopener" style="text-decoration:underline">rera.karnataka.gov.in</a></p></div>`;
}
function notFound(){ return `<div class="view"><div class="topbar"><a class="back" href="#/" aria-label="Home">${ICON.back}</a></div><h1 id="h1" tabindex="-1">Not found</h1><p class="sub">That page does not exist. <a href="#/" style="text-decoration:underline">Go home</a>.</p></div>`; }

/* ---------- motion ---------- */
function animate(root){
  root.querySelectorAll("circle.val").forEach(c => requestAnimationFrame(() => setTimeout(() => c.setAttribute("stroke-dashoffset", c.dataset.target), reduceMotion?0:60)));
  root.querySelectorAll(".meter>i").forEach(i => requestAnimationFrame(() => setTimeout(() => i.style.width = i.dataset.w, reduceMotion?0:60)));
  root.querySelectorAll("[data-count]").forEach(el => {
    const to = parseFloat(el.dataset.count); if(isNaN(to) || reduceMotion) return;
    const t0 = performance.now(), dur = 900;
    const tick = t => { const k = Math.min(1,(t-t0)/dur), e = 1-Math.pow(1-k,3); el.textContent = (to*e).toFixed(1); if(k<1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
}

/* ---------- routing ---------- */
const scrollPos = {};
let curHash = null;
const TITLES = {home:"Bengaluru Builder Tracker", builders:"Builders", alerts:"Alerts", about:"About"};
function render(opts){
  opts = opts || {};
  const hash = location.hash || "#/";
  if(!opts.keep && curHash != null) scrollPos[curHash] = window.scrollY;
  const parts = hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  let html, tab = "home", title = TITLES.home;
  if(parts[0] !== "p") selTower = null;
  if(parts[0]==="builders"){ html = buildersView(); tab="builders"; title="Builders · "+TITLES.home; }
  else if(parts[0]==="b"){ html = builderView(parts[1]); tab="builders"; title=((D.builders.find(x=>x.builder.toLowerCase()===String(parts[1]||"").toLowerCase())||{}).builder||"Builder")+" · "+TITLES.home; }
  else if(parts[0]==="p"){ html = projectView(parts[1]); tab="builders"; const p = BY_ID[parts[1]]; title=(p?p.name:"Project")+" · "+TITLES.home; }
  else if(parts[0]==="alerts"){ html = alertsView(); tab="alerts"; title="Alerts · "+TITLES.home; }
  else if(parts[0]==="about"){ html = aboutView(); tab="about"; title="About · "+TITLES.home; }
  else if(parts[0] === "" || parts[0] === undefined) html = homeView();
  else { html = notFound(); title = "Not found · " + TITLES.home; }
  app.innerHTML = html;
  document.title = title;
  document.querySelectorAll(".tabbar a").forEach(a => { const on = a.dataset.tab === tab; if(on) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current"); });
  animate(app);
  const qi = document.getElementById("q"); if(qi && opts.popped && qByHash[hash]){ qi.value = qByHash[hash]; runSearch(qByHash[hash]); } else if(!opts.keep) delete qByHash[hash];
  if(opts.keep){ window.scrollTo(0, opts.y || 0); }
  else {
    const restore = (parts[0] !== "p" && scrollPos[hash] != null && opts.popped) ? scrollPos[hash] : 0;
    window.scrollTo(0, restore);
    const h1 = document.getElementById("h1"); if(h1) h1.focus({preventScroll:true});
  }
  curHash = hash;
}

document.addEventListener("click", e => {
  const chip = e.target.closest(".chip");
  if(chip){
    const y = window.scrollY;
    if(chip.dataset.filter){ state.filter = chip.dataset.filter; }
    else if(chip.dataset.alertb){ state.alertB = chip.dataset.alertb; }
    render({keep:true, y});
    const again = app.querySelector(`.chip[aria-pressed="true"]`); if(again) again.focus({preventScroll:true});
    return;
  }
  const tile = e.target.closest(".tile");
  if(tile){
    selTower = tile.dataset.tower;
    const p = BY_ID[location.hash.split("/")[2]]; if(!p) return;
    app.querySelectorAll(".tile").forEach(t => t.setAttribute("aria-pressed", String(t.dataset.tower===selTower)));
    const t = p.quarters[p.quarters.length-1].towers.find(x=>x.name===selTower);
    if(t){ document.getElementById("floors").innerHTML = floorsHtml(t); document.getElementById("ftitle").textContent = t.name + " · floors"; document.getElementById("fmeta").textContent = pct(t.pct) + " built · " + num(t.units_booked) + "/" + num(t.units_total) + " sold"; }
  }
});
document.addEventListener("change", e => { if(e.target.id==="sort"){ const y = window.scrollY; state.sort = e.target.value; render({keep:true, y}); const s = document.getElementById("sort"); if(s) s.focus({preventScroll:true}); } });
document.addEventListener("input", e => { if(e.target.id==="q") runSearch(e.target.value); });
document.addEventListener("keydown", e => { if(e.key === "Enter" && e.target.id === "q"){ const a = document.querySelector("#sr .results a"); if(a){ e.preventDefault(); viaLink = true; location.hash = a.getAttribute("href"); } } });
let depth = 0;
document.addEventListener("click", e => { const b = e.target.closest("a.back"); if(b && depth > 0){ e.preventDefault(); depth--; history.back(); } });
let viaLink = false;
document.addEventListener("click", e => { const a = e.target.closest('a[href^="#/"]'); viaLink = !!a && !a.classList.contains("back"); }, true);
window.addEventListener("hashchange", () => { if(viaLink) depth++; render({popped: !viaLink}); viaLink = false; });
if(!location.hash) history.replaceState(null, "", "#/");
render();
})();
