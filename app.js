/* ===== Speicher (lokal, im Browser) =====
   Alle Daten liegen in einem Objekt D, das in localStorage gespeichert wird.
   Später ersetzen wir nur diesen Block durch Firebase. */
// Firebase ist aktiv, sobald in config.js echte Zugangsdaten stehen – sonst läuft alles lokal
const FB = typeof firebase !== "undefined" && typeof firebaseConfig !== "undefined" && !firebaseConfig.apiKey.startsWith("DEIN");
let fdb; if (FB) { firebase.initializeApp(firebaseConfig); fdb = firebase.database(); }
let D = FB ? {} : JSON.parse(localStorage.getItem("data") || "{}");
const save = q => { localStorage.setItem("data", JSON.stringify(D)); if (!q) render(); };
const newKey = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// W("posts/abc/likes/tim", true) schreibt; null löscht
function W(path, val, quiet) {
  const parts = path.split("/"), last = parts.pop();
  let o = D;
  parts.forEach(p => o = o[p] ??= {});
  if (val === null) delete o[last];
  else o[last] = JSON.parse(JSON.stringify(val, (k, v) => v === null ? undefined : v)); // null-Felder entfernen
  if (FB) fdb.ref(path).set(val === null ? null : o[last]);
  save(quiet);
}
// P("posts", {...}) legt einen neuen Eintrag an und gibt den Schlüssel zurück
function P(path, val) { const k = newKey(); W(path + "/" + k, val); return k; }

// Änderungen aus anderen Tabs übernehmen
if (FB) fdb.ref("/").on("value", s => { D = s.val() || {}; render(); }); // Live-Sync
window.addEventListener("storage", e => { if (!FB && e.key === "data") { D = JSON.parse(e.newValue || "{}"); render(); } });

/* ===== Helfer ===== */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const key = n => n.replace(/[.#$\[\]\/]/g, "_");
const list = o => Object.entries(o || {}).map(([id, v]) => ({ ...v, id }));

const H = 36, SLOTS = 28;                                   // Zeilenhöhe, 08:00–22:00 in 30 Min
const hm = s => { const m = 480 + s * 30; return String(m / 60 | 0).padStart(2, "0") + ":" + (m % 60 ? "30" : "00"); };
const BASE = [{ id: "workshop", n: "Workshop", c: "#2f5bff" }, { id: "training", n: "Gemeinsames Training", c: "#12a37f" }, { id: "comp", n: "Competition", c: "#e5484d" }];
const PAL = ["#8b5cf6", "#f59e0b", "#0ea5e9", "#db2777", "#475569"];
const CATS = { Programm: "#2f5bff", Unterkunft: "#12a37f", Sonstiges: "#f59e0b" };
const UNIS = ["Uni Regensburg", "TU München", "LMU München", "THI Ingolstadt", "FAU Erlangen-Nürnberg"];

let tab = "feed", day = 1, sel = null, pending = false, dragged = null, sortBy = "neu", replyTo = null, calM = [new Date().getFullYear(), new Date().getMonth()];
let user = JSON.parse(localStorage.getItem("user") || "null");

const types = () => [...BASE, ...list(D.types).map(t => ({ id: t.id, n: t.n, c: t.c }))];
const typeOf = id => types().find(t => t.id === id) || { n: "Weitere", c: "#475569" };

/* ===== Grundgerüst ===== */
function render() {
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && $("#app").contains(a)) { pending = true; return; } // nicht beim Tippen stören
  pending = false;
  if (!user) return;
  $("#me").textContent = user.name + " · " + user.uni;
  $("#nav").innerHTML = [["feed", "Ideen"], ["plan", "Programm"], ["cal", "Kalender"], ["stats", "Übersicht"]]
    .map(([k, l]) => `<button class="${tab === k ? "on" : ""}" data-tab="${k}">${l}</button>`).join("");
  $("#app").innerHTML = { feed, plan, cal, stats }[tab]();
  if (replyTo) { const r = $("#rin"); if (r) { r.focus(); r.setSelectionRange(r.value.length, r.value.length); } }
}
document.addEventListener("focusout", () => setTimeout(() => pending && render(), 100));

/* ===== Ideen-Feed ===== */
function feed() {
  const me = key(user.name), nl = p => Object.keys(p.likes || {}).length, cats = Object.keys(CATS);
  const posts = list(D.posts).sort((a, b) => b.ts - a.ts);
  if (sortBy === "likes") posts.sort((a, b) => nl(b) - nl(a) || b.ts - a.ts);
  if (sortBy === "kat") posts.sort((a, b) => cats.indexOf(a.cat) - cats.indexOf(b.cat) || b.ts - a.ts);
  return `<div class="card">
    <textarea id="ptext" placeholder="Idee, Frage oder Vorschlag …"></textarea>
    <div class="row"><select id="pcat">${cats.map(c => `<option>${c}</option>`).join("")}</select>
    <label style="margin:0"><input type="checkbox" id="ispoll" style="width:auto" onchange="document.getElementById('popts').hidden=!this.checked"> Abstimmung</label></div>
    <textarea id="popts" hidden placeholder="Optionen, eine pro Zeile (2–6)"></textarea>
    <button class="btn" data-act="post">Posten</button></div>
    <div class="row" style="margin-bottom:12px"><span class="meta" style="flex:none">Sortieren:</span><select id="sort">${[["neu", "Neueste"], ["likes", "Meiste Daumen"], ["kat", "Kategorie"]].map(([v, l]) => `<option value="${v}" ${sortBy === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>` +
    (posts.map(p => {
      const likes = Object.keys(p.likes || {}), votes = Object.values(p.votes || {}), tot = votes.length;
      const cms = list(p.comments).sort((a, b) => a.ts - b.ts);
      const cm = (c, rep) => `<div class="cm ${rep ? "rep" : ""}"><b>${esc(c.author)}</b> ${esc(c.text)} <button class="act" style="padding:2px 6px;font-size:.8rem" data-act="reply" data-id="${p.id}" data-c="${rep ? c.re : c.id}" data-to="${esc(c.author)}" data-rep="${rep ? 1 : ""}">Antworten</button>${c.author === user.name ? `<button class="act" style="padding:2px 6px;font-size:.8rem" data-act="delcm" data-id="${p.id}" data-c="${c.id}">Löschen</button>` : ""}</div>`;
      const thread = c => cm(c, 0) + cms.filter(r => r.re === c.id).map(r => cm(r, 1)).join("") +
        (replyTo && replyTo.p === p.id && replyTo.c === c.id ? `<div class="row rep" style="margin:4px 0"><input id="rin" value="${esc(replyTo.pre)}" placeholder="Antwort …"><button class="btn ghost" data-act="sendreply">Senden</button><button class="act" style="flex:none" data-act="cancelreply">✕</button></div>` : "");
      return `<div class="card post" style="--c:${CATS[p.cat] || "#6b7280"}"><div class="meta">${esc(p.author)} · ${esc(p.uni)} · <span class="chip cat">${esc(p.cat)}</span></div>
      <p style="white-space:pre-wrap;margin:8px 0">${esc(p.text)}</p>
      ${(p.poll || []).map((o, i) => { const n = votes.filter(v => v === i).length;
        return `<button class="opt ${(p.votes || {})[me] === i ? "mine" : ""}" data-act="vote" data-id="${p.id}" data-i="${i}"><i style="width:${tot ? n / tot * 100 : 0}%"></i><span>${esc(o)}<b>${n}</b></span></button>`; }).join("")}
      <div class="row" style="margin-top:8px"><span class="meta">${cms.length} Kommentar${cms.length === 1 ? "" : "e"}</span>${p.author === user.name ? `<button class="act" style="flex:none;font-size:.85rem" data-act="delpost" data-id="${p.id}">Beitrag löschen</button>` : ""}
        <button class="act ${likes.includes(me) ? "on" : ""}" style="flex:none" data-act="like" data-id="${p.id}">👍 ${likes.length}</button></div>
      ${cms.filter(c => !c.re).map(thread).join("")}
      <div class="row" style="margin-top:6px"><input placeholder="Kommentieren …" data-cm="${p.id}"><button class="btn ghost" data-act="comment" data-id="${p.id}">Senden</button></div></div>`;
    }).join("") || `<p class="meta">Noch keine Beiträge. Starte die erste Diskussion.</p>`);
}

/* ===== Programm ===== */
// Überlappende Elemente: jedem eine Spalte (l) und die Spaltenzahl der Gruppe (n) geben
function layout(arr) {
  const a = arr.map(i => ({ ...i })).sort((x, y) => x.s - y.s || y.d - x.d);
  const groups = []; let end = -1;
  a.forEach(i => {
    if (i.s >= end) { groups.push([]); end = 0; }
    const g = groups[groups.length - 1]; end = Math.max(end, i.s + i.d);
    const used = g.filter(o => o.s + o.d > i.s).map(o => o.l);
    i.l = 0; while (used.includes(i.l)) i.l++;
    g.push(i);
  });
  groups.forEach(g => { const n = Math.max(...g.map(i => i.l)) + 1; g.forEach(i => i.n = n); });
  return a;
}
// Teile eines Elements laufen nacheinander ab dem Start
function subsHtml(i) {
  let t = i.s;
  return i.subs?.length ? `<div class="subs">${i.subs.map(x => { const r = `<span>${hm(t)} ${esc(x.t)}</span>`; t += x.d; return r; }).join("")}</div>` : "";
}
const durOpt = v => Array.from({ length: 8 }, (_, k) => `<option value="${k + 1}" ${k + 1 === v ? "selected" : ""}>${(k + 1) * 30} Min</option>`).join("");
const subRow = (s = {}) => `<div class="row sub"><input class="s-t" placeholder="Teil, z. B. Aufwärmen" value="${esc(s.t)}"><select class="s-d" style="flex:none;width:auto">${durOpt(s.d || 2)}</select><button class="act" style="flex:none" data-act="rmsub">✕</button></div>`;

function plan() {
  const items = list(D.items);
  const col = d => `<div class="d ${day === d ? "on" : ""}"><div class="ch">Tag ${d}</div><div class="col" data-day="${d}" style="height:${SLOTS * H}px">
    ${layout(items.filter(i => i.day === d)).map(i => `<div class="it ${i.n > 1 ? "ov" : ""}" draggable="true" data-item="${i.id}" style="top:${i.s * H}px;height:${i.d * H - 2}px;left:calc(${i.l / i.n * 100}% + 3px);width:calc(${100 / i.n}% - 6px);background:${i.color || typeOf(i.type).c}">
      <b>${esc(i.title)}</b><small>${hm(i.s)}–${hm(i.s + i.d)}${i.org ? " · " + esc(i.org) : ""}${i.by ? "<br>von " + esc(i.by) : ""}</small>${subsHtml(i)}<div class="rz" data-rz="${i.id}"></div></div>`).join("")}</div></div>`;
  return `<div class="pal">${types().map(t => `<span class="pt ${sel === t.id ? "sel" : ""}" draggable="true" data-type="${t.id}" style="background:${t.c}">${esc(t.n)}</span>`).join("")}
    <button class="btn ghost" data-act="newtype">+ Weitere</button></div>
    <p class="meta">Baustein ins Raster ziehen – oder am Handy antippen und dann eine Zeit im Raster antippen.</p>
    <div class="days">${[1, 2].map(d => `<button class="btn ${day === d ? "" : "ghost"}" data-day-tab="${d}">Tag ${d}</button>`).join("")}</div>
    <div class="grid"><div class="tl"><div class="ch">&nbsp;</div>${Array.from({ length: SLOTS / 2 }, (_, i) => `<span style="top:${i * 2 * H + 34}px">${hm(i * 2)}</span>`).join("")}</div>${col(1)}${col(2)}</div>`;
}
const slotAt = (e, colEl, off = 0) => Math.max(0, Math.min(SLOTS - 1, Math.floor((e.clientY - colEl.getBoundingClientRect().top) / H) - off));

function dropOn(colEl, e) {
  const d = +colEl.dataset.day;
  if (dragged?.item) {                                       // vorhandenes Element verschieben
    const it = D.items[dragged.item]; const s = Math.min(slotAt(e, colEl, dragged.off), SLOTS - it.d);
    W("items/" + dragged.item, { ...it, day: d, s });
  } else if (dragged?.type) addItem(dragged.type, d, slotAt(e, colEl));
  dragged = null;
}
function addItem(type, d, s) {
  const k = P("items", { title: typeOf(type).n, type, day: d, s, d: Math.min(4, SLOTS - s), org: "", by: user.name });
  sel = null; render(); openItem(k);
}

function openItem(id) {
  const i = D.items?.[id]; const dl = $("#dlg"); if (!i) return;
  const opt = (n, v) => Array.from({ length: n }, (_, k) => `<option value="${k}" ${k === v ? "selected" : ""}>${hm(k)}</option>`).join("");
  dl.innerHTML = `<h3 style="margin-top:0">Element bearbeiten</h3>
  <label>Titel</label><input id="f-t" value="${esc(i.title)}"><label>Typ</label>
  <select id="f-ty">${types().map(t => `<option value="${t.id}" ${t.id === i.type ? "selected" : ""}>${esc(t.n)}</option>`).join("")}</select>
  <div class="row"><div><label>Tag</label><select id="f-d"><option value="1" ${i.day == 1 ? "selected" : ""}>Tag 1</option><option value="2" ${i.day == 2 ? "selected" : ""}>Tag 2</option></select></div>
  <div><label>Start</label><select id="f-s">${opt(SLOTS, i.s)}</select></div>
  <div><label>Ende</label><select id="f-e">${opt(SLOTS + 1, i.s + i.d).replace(/<option value="0"[^>]*>[^<]*<\/option>/, "")}</select></div></div>
  <label>Organisator</label><input id="f-o" value="${esc(i.org)}"><label>Farbe</label><input type="color" id="f-c" value="${i.color || typeOf(i.type).c}" style="height:44px">
  <label>Beschreibung</label><textarea id="f-desc" placeholder="Worum geht es, was muss man mitbringen …">${esc(i.desc)}</textarea>
  <label>Aufteilung in Teile (laufen nacheinander ab dem Start)</label>
  <div id="subs">${(i.subs || []).map(subRow).join("")}</div>
  <button class="btn ghost" style="margin-top:6px" data-act="addsub">+ Teil hinzufügen</button>
  <p class="meta" style="margin:10px 0 0">${i.by ? "Erstellt von " + esc(i.by) : ""}</p>
  <div class="row" style="margin-top:14px"><button class="btn del" data-act="delitem" data-id="${id}">Löschen</button><button class="btn ghost" data-act="close">Abbrechen</button><button class="btn" data-act="saveitem" data-id="${id}">Speichern</button></div>`;
  dl.showModal();
}

/* ===== Übersicht (nur Anzeige, Daten kommen aus dem Kalender) ===== */
function stats() {
  const days = D.days || {}, fmt = (ds, o) => new Date(ds + "T12:00").toLocaleDateString("de-DE", o);
  const addDay = (ds, n) => { const d = new Date(ds + "T12:00"); d.setDate(d.getDate() + n); return dstr(d.getFullYear(), d.getMonth(), d.getDate()); };
  const names = [...new Set([...UNIS, ...list(D.unis).map(u => u.n), user.uni])];
  const used = names.filter(u => Object.values(days).some(v => +v[key(u)] > 0));
  // Wochenende = Samstag + Sonntag; Wert = Personen, die an beiden Tagen können
  const sats = [...new Set(Object.keys(days).map(ds => { const w = new Date(ds + "T12:00").getDay(); return w === 6 ? ds : w === 0 ? addDay(ds, -1) : null; }).filter(Boolean))].sort();
  const val = (s, u) => Math.min(+days[s]?.[key(u)] || 0, +days[addDay(s, 1)]?.[key(u)] || 0);
  const tot = sats.map(s => used.reduce((a, u) => a + val(s, u), 0)), max = Math.max(1, ...sats.flatMap(s => used.map(u => val(s, u))));
  const bestW = Math.max(0, ...tot), bi = tot.indexOf(bestW);
  const bestDay = Object.keys(days).sort().reduce((b, ds) => dayTot(ds) > (b ? dayTot(b) : 0) ? ds : b, null);
  const heat = v => v ? `background:color-mix(in srgb,var(--acc) ${v / max * 80}%,transparent);color:${v / max > .5 ? "#fff" : "inherit"}` : "";
  const lb = localStorage.getItem("lastBackup");
  return `<div class="stats">
    <div class="card"><div class="big">${bestW || "–"}</div><span class="meta">${bestW ? "Personen am besten Wochenende (" + fmt(sats[bi], { day: "numeric", month: "short" }) + ")" : "bestes Wochenende"}</span></div>
    <div class="card"><div class="big">${bestDay && dayTot(bestDay) ? dayTot(bestDay) : "–"}</div><span class="meta">${bestDay && dayTot(bestDay) ? "am besten Tag (" + fmt(bestDay, { weekday: "short", day: "numeric", month: "short" }) + ")" : "bester Tag"}</span></div>
    <div class="card"><div class="big">${used.length}</div><span class="meta">Hochschulen mit Einträgen</span></div></div>
  <div class="card"><b>Wochenenden im Vergleich</b>
    <p class="meta" style="margin:4px 0 0">Personen pro Hochschule, die am Samstag und Sonntag können. Je dunkler, desto mehr. Das beste Wochenende ist umrandet. Eintragen im Tab „Kalender“.</p>
    ${sats.length ? `<div class="heatwrap"><table class="heat"><thead><tr><th></th>${sats.map(s => `<th>${fmt(s, { day: "2-digit", month: "2-digit" })}–${fmt(addDay(s, 1), { day: "2-digit", month: "2-digit" })}</th>`).join("")}</tr></thead>
    <tbody>${used.map(u => `<tr><th>${esc(u)}</th>${sats.map(s => { const v = val(s, u); return `<td><span class="hc" style="${heat(v)}">${v || "–"}</span></td>`; }).join("")}</tr>`).join("")}
    <tr><th>Gesamt</th>${tot.map((v, i) => `<td class="${bestW && i === bi ? "best" : ""}" style="padding-top:8px"><b>${v}</b></td>`).join("")}</tr></tbody></table></div>`
      : '<p class="meta" style="margin-top:12px">Noch keine Einträge für Wochenenden. Trage im Kalender ein, wer an welchen Tagen kann.</p>'}</div>
  <div class="card"><b>Backup</b><p class="meta" style="margin:4px 0 10px">${lb ? "Letztes Backup: " + new Date(+lb).toLocaleString("de-DE") : "Noch kein Backup erstellt."}</p>
    <div class="row"><button class="btn" data-act="backup">Backup speichern</button><button class="btn ghost" data-act="restore">Backup laden</button></div>
    <input type="file" id="bfile" accept=".json" hidden></div>`;
}

/* ===== Backup ===== */
function backup() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ data: D }, null, 2)], { type: "application/json" }));
  a.download = "cali-backup-" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-") + ".json"; a.click();
  localStorage.setItem("lastBackup", Date.now()); render();
}
function restore(f) {
  if (!f) return;
  f.text().then(txt => {
    try { const j = JSON.parse(txt), d = j.data || j; if (typeof d !== "object") throw 0;
      if (!confirm("Alle aktuellen Daten werden durch das Backup ersetzt. Fortfahren?")) return render();
      D = d; if (FB) fdb.ref("/").set(D); save();
    } catch { alert("Diese Datei ist kein gültiges Backup."); }
  });
}

/* ===== Kalender (Monat, Tag anklicken) ===== */
const dstr = (y, m, d) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const dayTot = ds => Object.values(D.days?.[ds] || {}).reduce((a, b) => a + (+b || 0), 0);
function cal() {
  const [y, m] = calM, off = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
  const max = Math.max(1, ...Array.from({ length: n }, (_, i) => dayTot(dstr(y, m, i + 1))));
  const today = dstr(...[new Date().getFullYear(), new Date().getMonth(), new Date().getDate()]);
  return `<div class="card"><div class="mh"><button class="btn ghost" data-act="mprev">‹</button><b>${new Date(y, m, 1).toLocaleDateString("de-DE", { month: "long", year: "numeric" })}</b><button class="btn ghost" data-act="mnext">›</button></div>
  <div class="cal">${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map(w => `<div class="wd">${w}</div>`).join("")}${"<div></div>".repeat(off)}
  ${Array.from({ length: n }, (_, i) => { const ds = dstr(y, m, i + 1), v = dayTot(ds), p = v / max * 80;
    return `<button class="day ${ds === today ? "today" : ""}" data-act="day" data-d="${ds}" style="${v ? `background:color-mix(in srgb,var(--acc) ${p}%,transparent);color:${p > 40 ? "#fff" : "inherit"}` : ""}">${i + 1}${v ? `<small>${v}</small>` : ""}</button>`; }).join("")}</div>
  <p class="meta" style="margin:12px 0 0">Tag antippen: eintragen, wie viele Personen pro Hochschule können. Die Zahl im Feld ist die Summe, je dunkler desto mehr.</p></div>`;
}
function openDay(ds) {
  const rows = [...new Set([...UNIS, ...list(D.unis).map(u => u.n), user.uni])], v = D.days?.[ds] || {};
  $("#dlg").innerHTML = `<h3 style="margin-top:0">${new Date(ds + "T12:00").toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</h3>
  <p class="meta">Wie viele Personen pro Hochschule können an diesem Tag?</p>
  ${rows.map(u => `<div class="row"><span>${esc(u)}</span><input type="number" min="0" placeholder="–" style="width:80px;flex:none" value="${v[key(u)] || ""}" data-dv="${ds}" data-u="${esc(key(u))}"></div>`).join("")}
  <button class="btn ghost" style="margin-top:8px" data-act="newuni" data-d="${ds}">+ Hochschule</button><p class="meta" id="dtot" style="margin:10px 0"></p><button class="btn" style="width:100%" data-act="close">Fertig</button>`;
  if (!$("#dlg").open) $("#dlg").showModal(); dtot();
}
const dtot = () => { const t = $("#dtot"); if (t) t.innerHTML = "Summe: <b>" + [...document.querySelectorAll("[data-dv]")].reduce((a, i) => a + (+i.value || 0), 0) + "</b> Personen"; };

/* ===== Klicks ===== */
document.addEventListener("click", e => {
  const t = e.target.closest("[data-tab],[data-act],[data-day-tab],[data-type],[data-item],.col");
  if (!t || e.target.closest("dialog") && !t.dataset.act) return;
  const S = t.dataset, id = S.id, me = user && key(user.name);
  if (S.tab) { tab = S.tab; return render(); }
  if (S.dayTab) { day = +S.dayTab; return render(); }
  if (S.type) { sel = sel === S.type ? null : S.type; return render(); }
  if (S.item && !e.target.closest(".rz")) return openItem(S.item);
  if (t.classList.contains("col")) { if (sel) addItem(sel, +S.day, slotAt(e, t)); return; }
  switch (S.act) {
    case "post": {
      const text = $("#ptext").value.trim(); if (!text) return;
      const poll = $("#ispoll").checked ? $("#popts").value.split("\n").map(s => s.trim()).filter(Boolean).slice(0, 6) : null;
      if (poll && poll.length < 2) return alert("Bitte mindestens 2 Optionen angeben.");
      P("posts", { text, cat: $("#pcat").value, author: user.name, uni: user.uni, ts: Date.now(), ...(poll && { poll }) }); break; }
    case "vote": W(`posts/${id}/votes/${me}`, (D.posts[id].votes || {})[me] === +S.i ? null : +S.i); break;
    case "like": W(`posts/${id}/likes/${me}`, (D.posts[id].likes || {})[me] ? null : true); break;
    case "comment": { const i = document.querySelector(`[data-cm="${id}"]`); if (i.value.trim()) { const v = i.value.trim(); i.value = ""; document.activeElement.blur(); P(`posts/${id}/comments`, { text: v, author: user.name, ts: Date.now() }); } break; }
    case "newtype": { const n = prompt("Name des neuen Typs (z. B. Essen, Anreise):"); if (n) P("types", { n, c: PAL[list(D.types).length % PAL.length] }); break; }
    case "saveitem": {
      const s = +$("#f-s").value, en = +$("#f-e").value; if (en <= s) return alert("Ende muss nach dem Start liegen.");
      const ty = $("#f-ty").value, c = $("#f-c").value;
      W("items/" + id, { ...D.items[id], title: $("#f-t").value, type: ty, day: +$("#f-d").value, s, d: en - s, org: $("#f-o").value, desc: $("#f-desc").value.trim(), color: c === typeOf(ty).c ? null : c,
        subs: [...document.querySelectorAll("#subs .sub")].map(r => ({ t: r.querySelector(".s-t").value.trim(), d: +r.querySelector(".s-d").value })).filter(x => x.t) });
      $("#dlg").close(); break; }
    case "addsub": $("#subs").insertAdjacentHTML("beforeend", subRow()); break;
    case "rmsub": t.closest(".sub").remove(); break;
    case "delitem": W("items/" + id, null); $("#dlg").close(); break;
    case "reply": replyTo = { p: id, c: S.c, pre: S.rep ? "@" + S.to + " " : "" }; render(); break;
    case "sendreply": { const v = $("#rin").value.trim(), r = replyTo; if (!v) break; document.activeElement.blur(); replyTo = null; P(`posts/${r.p}/comments`, { text: v, author: user.name, ts: Date.now(), re: r.c }); break; }
    case "delcm": if (confirm("Kommentar (inklusive Antworten darauf) löschen?")) list(D.posts[id].comments).filter(c => c.id === S.c || c.re === S.c).forEach(c => W(`posts/${id}/comments/${c.id}`, null)); break;
    case "delpost": if (confirm("Beitrag mit allen Kommentaren löschen?")) W("posts/" + id, null); break;
    case "cancelreply": document.activeElement.blur(); replyTo = null; render(); break;
    case "newuni": { const n = prompt("Name der Hochschule:"); if (n && n.trim()) { P("unis", { n: n.trim() }); if (S.d) openDay(S.d); } break; }
    case "backup": backup(); break;
    case "restore": $("#bfile").click(); break;
    case "mprev": case "mnext": { const d = new Date(calM[0], calM[1] + (S.act === "mnext" ? 1 : -1), 1); calM = [d.getFullYear(), d.getMonth()]; render(); break; }
    case "day": openDay(S.d); break;
    case "close": $("#dlg").close(); break;
  }
});

/* ===== Drag & Drop + Dauer ändern ===== */
document.addEventListener("dragstart", e => {
  const p = e.target.closest?.("[data-type]"), i = e.target.closest?.("[data-item]");
  if (p) dragged = { type: p.dataset.type };
  else if (i) dragged = { item: i.dataset.item, off: Math.floor((e.clientY - i.getBoundingClientRect().top) / H) };
  e.dataTransfer?.setData("text/plain", "x");
});
document.addEventListener("dragover", e => { const c = e.target.closest?.(".col"); if (c) { e.preventDefault(); c.classList.add("over"); } });
document.addEventListener("dragleave", e => e.target.closest?.(".col")?.classList.remove("over"));
document.addEventListener("drop", e => { const c = e.target.closest?.(".col"); if (c) { e.preventDefault(); c.classList.remove("over"); dropOn(c, e); } });

document.addEventListener("pointerdown", e => {
  const h = e.target.closest?.("[data-rz]"); if (!h) return;
  e.preventDefault(); e.stopPropagation();
  const el = h.parentElement, it = D.items[h.dataset.rz], top = el.getBoundingClientRect().top; el.draggable = false; h.setPointerCapture(e.pointerId);
  let d = it.d;
  const mv = ev => { d = Math.max(1, Math.min(SLOTS - it.s, Math.round((ev.clientY - top) / H))); el.style.height = d * H - 2 + "px"; };
  const up = () => { h.removeEventListener("pointermove", mv); h.removeEventListener("pointerup", up); el.draggable = true; W(`items/${h.dataset.rz}/d`, d); };
  h.addEventListener("pointermove", mv); h.addEventListener("pointerup", up);
});

/* ===== Eingaben (Heatmap, Sortierung, Backup-Datei, Enter) ===== */
document.addEventListener("input", e => { if (e.target.dataset?.dv) dtot(); });
$("#dlg").addEventListener("close", () => render()); // Kalender nach dem Schließen aktualisieren
document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset?.dv) W(`days/${t.dataset.dv}/${t.dataset.u}`, Math.max(0, Math.round(+t.value) || 0), true);
  else if (t.id === "sort") { sortBy = t.value; t.blur(); render(); }
  else if (t.id === "bfile") restore(t.files[0]);
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches?.("[data-cm],#rin")) e.target.closest(".row").querySelector("button").click(); });

/* ===== Erster Start: Name + Hochschule ===== */
function login() {
  const dl = $("#dlg");
  dl.innerHTML = `<h3 style="margin-top:0">Willkommen!</h3><label>Dein Name</label><input id="l-n" value="${esc(user?.name)}">
  <label>Hochschule</label><input id="l-u" list="unis" value="${esc(user?.uni)}"><datalist id="unis">${UNIS.map(u => `<option value="${u}">`).join("")}</datalist>
  <button class="btn" style="margin-top:14px;width:100%" id="l-ok">Los geht’s</button>`;
  dl.oncancel = e => { if (!user) e.preventDefault(); };
  $("#l-ok").onclick = () => {
    const n = $("#l-n").value.trim(), u = $("#l-u").value.trim(); if (!n || !u) return;
    user = { name: n, uni: u }; localStorage.setItem("user", JSON.stringify(user)); dl.close(); render();
  };
  dl.showModal();
}
$("#me").onclick = login;
if (!user) login();
render();