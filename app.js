(function () {
"use strict";

/* ---------- Definitions ---------- */
const JOB_STATUS = { todo: "Apply karna hai", applied: "Applied", interview: "Interview", offer: "Offer", rejected: "Rejected" };
const UNI_STATUS = { shortlist: "Shortlist", preparing: "Documents tayyar", applied: "Applied", accepted: "Accepted", enrolled: "Enrolled", rejected: "Rejected" };
const AREAS = { jobs: "Job", university: "University aur visa", property: "Property aur kaghzat", health: "Sehat", money: "Paisa", buy: "Kharidari", work: "Kaam", other: "Doosre kaam" };
const DOCS = ["CV", "Transcript", "Degree", "Passport", "Motivation letter", "Recommendation letters", "IELTS / MOI letter"];
const KINDS = ["jobs", "unis", "goals", "tasks"];
const NAV = [["aaj", "Aaj"], ["jobs", "Jobs"], ["university", "University"], ["goals", "Goals"], ["tasks", "Tasks"], ["settings", "Settings"]];

/* ---------- Helpers ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = u => { u = String(u || "").trim(); if (!u) return ""; if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = "https://" + u; return /^https?:\/\//i.test(u) ? u : ""; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const today = () => iso(new Date());
const daysTo = s => Math.round((new Date(s + "T12:00") - new Date(today() + "T12:00")) / 864e5);
const nice = s => new Date(s + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const store = {
  get(k, d) { try { const v = localStorage.getItem("portal." + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("portal." + k, JSON.stringify(v)); return true; } catch (e) { toast("Is browser mein save nahi ho saka."); return false; } },
  del(k) { try { localStorage.removeItem("portal." + k); } catch (e) {} }
};
const blank = () => ({ jobs: [], unis: [], goals: [], tasks: [] });
function clean(d) { const o = blank(); KINDS.forEach(k => { if (d && Array.isArray(d[k])) o[k] = d[k].filter(x => x && x.id && typeof x === "object").map(x => Object.assign({}, x, { id: String(x.id) })); }); return o; }
let toastTimer;
function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("on"), 3500); }

/* ---------- State ---------- */
const fixedUrl = (window.PORTAL_CONFIG && window.PORTAL_CONFIG.apiUrl) || "";
let apiUrl = fixedUrl || store.get("apiUrl", "");
let token = store.get("token", "");
let data = clean(store.get("data", null));
let pending = store.get("pending", []);
let syncState = apiUrl ? "wait" : "local";
let showLogin = !!apiUrl && !token;
const view = { jobs: "all", unis: "all", tasks: "open", area: "all", q: "" };

/* ---------- Google Sheet connection ---------- */
async function api(action, body) {
  const r = await fetch(apiUrl, { method: "POST", body: JSON.stringify(Object.assign({ action, token }, body)) });
  const j = await r.json();
  if (!j.ok) { const e = new Error(j.error || "Error"); e.code = j.code; throw e; }
  return j;
}
function signedOut(msg) { token = ""; store.del("token"); showLogin = true; render(); if (msg) toast(msg); }
function setSync(s) { syncState = s; const el = $(".sync"); if (el) el.textContent = syncText(); }
function syncText() {
  if (syncState === "local") return "Sirf is browser mein save";
  if (pending.length) return pending.length + " tabdeeli sync honi baaqi";
  return { wait: "Sync ho raha hai…", ok: "Google Sheet se synced", off: "Google Sheet se rabta nahi" }[syncState];
}
function applyPending() {
  pending.forEach(p => {
    data[p.kind] = data[p.kind].filter(x => x.id !== p.id);
    if (p.item) data[p.kind].push(p.item);
  });
}
async function pull() {
  if (!apiUrl || !token) return;
  setSync("wait");
  try {
    await flush();
    const r = await api("load");
    data = clean(r.data); applyPending(); store.set("data", data);
    setSync("ok");
    if (!$("#editor").open) render();
  } catch (e) { if (e.code === "auth") signedOut("Dobara login karein."); else setSync("off"); }
}
let flushing = null;
function flush() {
  if (!apiUrl || !token || !pending.length) return Promise.resolve();
  if (flushing) return flushing;
  flushing = (async () => {
    while (pending.length) {
      const batch = pending.slice(0, 50);
      await api("save", { changes: batch });
      const sent = new Set(batch.map(p => p.n));
      pending = pending.filter(p => !sent.has(p.n)); store.set("pending", pending);
    }
  })().finally(() => { flushing = null; });
  return flushing;
}
function push() {
  if (!apiUrl || !token) return;
  flush().then(() => setSync("ok")).catch(e => { if (e.code === "auth") signedOut("Dobara login karein."); else setSync("off"); });
  setSync("wait");
}
function queue(kind, id, item) {
  if (!apiUrl) return;
  pending = pending.filter(p => !(p.kind === kind && p.id === id));
  pending.push({ n: uid(), kind, id, item }); store.set("pending", pending);
}
function save(kind, item) {
  item.updated = new Date().toISOString();
  const i = data[kind].findIndex(x => x.id === item.id);
  if (i < 0) data[kind].push(item); else data[kind][i] = item;
  store.set("data", data); queue(kind, item.id, item); push();
}
function remove(kind, id) { data[kind] = data[kind].filter(x => x.id !== id); store.set("data", data); queue(kind, id, null); push(); }
window.addEventListener("online", pull);
document.addEventListener("visibilitychange", () => { if (!document.hidden && syncState !== "wait") pull(); });

/* ---------- Progress ---------- */
const steps = g => Array.isArray(g.steps) ? g.steps : [];
const goalDone = g => steps(g).length ? steps(g).every(s => s.done) : !!g.done;
const isApplied = j => j.status && j.status !== "todo";
const uniApplied = u => !["shortlist", "preparing"].includes(u.status || "shortlist");
function counts() {
  const c = (list, f) => ({ done: list.filter(f).length, all: list.length });
  return { jobs: c(data.jobs, isApplied), university: c(data.unis, uniApplied), goals: c(data.goals, goalDone), tasks: c(data.tasks, t => t.done) };
}
function nextUp() {
  const out = [];
  data.tasks.filter(t => !t.done).forEach(t => { if (t.due || t.priority) out.push({ kind: "tasks", id: t.id, title: t.title, sub: AREAS[t.area] || "Task", due: t.due, pr: t.priority }); });
  data.jobs.forEach(j => {
    if (j.followUp && !["offer", "rejected"].includes(j.status)) out.push({ kind: "jobs", id: j.id, title: (j.company || "Job") + (j.role ? ", " + j.role : ""), sub: "Job follow-up", due: j.followUp });
  });
  data.unis.forEach(u => { if (u.deadline && !uniApplied(u)) out.push({ kind: "unis", id: u.id, title: u.name, sub: "University deadline", due: u.deadline }); });
  data.goals.forEach(g => { if (g.target && !goalDone(g)) out.push({ kind: "goals", id: g.id, title: g.title, sub: "Goal", due: g.target }); });
  return out.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999") || (b.pr ? 1 : 0) - (a.pr ? 1 : 0));
}
function when(d) {
  if (!d || !/^\d{4}-\d\d-\d\d$/.test(d)) return "";
  const n = daysTo(d);
  const t = n < 0 ? -n + " din late" : n === 0 ? "Aaj" : n === 1 ? "Kal" : n <= 14 ? n + " din baaqi" : nice(d);
  return `<span class="when ${n < 0 ? "late" : n <= 14 ? "soon" : ""}" title="${esc(nice(d))}">${t}</span>`;
}
const bar = (d, a) => `<div class="bar"><i style="width:${a ? Math.round(d / a * 100) : 0}%"></i></div>`;
const options = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${esc(l)}</option>`).join("");
const link = (u, t) => safeUrl(u) ? `<a href="${esc(safeUrl(u))}" target="_blank" rel="noopener noreferrer">${t}</a>` : "";

/* ---------- Pages ---------- */
function pageAaj() {
  const c = counts(), st = data.goals.flatMap(steps), up = nextUp(), shown = up.slice(0, 8);
  if (st.length) c.goals = { done: st.filter(s => s.done).length, all: st.length };
  const rows = [["jobs", "Jobs", "apply kiye"], ["university", "University", "apply kiye"], ["goals", "Goals", "qadam ho gaye"], ["tasks", "Tasks", "ho gaye"]];
  const recent = data.tasks.filter(t => t.done && t.doneAt).map(t => ({ t: t.title, d: t.doneAt }))
    .concat(data.goals.flatMap(g => steps(g).filter(s => s.done && s.doneAt).map(s => ({ t: s.t, d: s.doneAt, g: g.title }))))
    .concat(data.jobs.filter(j => isApplied(j) && j.applied).map(j => ({ t: "Apply kiya: " + (j.company || "Job"), d: j.applied })))
    .sort((a, b) => b.d.localeCompare(a.d)).slice(0, 6);
  return head("Aaj", new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }), `<button class="btn main" data-new="tasks">Naya task</button>`) +
  `<div class="stack">
    <section class="panel ledger" aria-label="Progress">${rows.map(([k, l, w]) => `<a href="#${k}"><b>${l}</b>${bar(c[k].done, c[k].all)}<em>${c[k].done} ${w}, ${c[k].all - c[k].done} baaqi</em></a>`).join("")}</section>
    <section class="panel"><header><h2>Ab kya karna hai</h2>${up.length > 8 ? `<span class="muted small">${up.length - 8} aur bhi hain</span>` : ""}</header>
      ${shown.length ? `<ul class="rows">${shown.map(x => `<li class="row next"><button class="open" data-edit="${x.kind}" data-id="${esc(x.id)}"><b>${esc(x.title)}</b><span class="sub">${esc(x.sub)}${x.pr && !x.due ? ", zaroori" : ""}</span></button><div class="end">${when(x.due)}</div></li>`).join("")}</ul>` : `<p class="empty">Koi deadline ya zaroori task nahi. Kisi task par tareekh ya "Zaroori" lagayein, woh yahan aa jayega.</p>`}
    </section>
    ${recent.length ? `<section class="panel"><header><h2>Haal hi mein ho gaya</h2></header><ul class="rows">${recent.map(r => `<li class="row next"><div><b>${esc(r.t)}</b>${r.g ? `<span class="sub">${esc(r.g)}</span>` : ""}</div><span class="muted small">${esc(nice(r.d))}</span></li>`).join("")}</ul></section>` : ""}
  </div>`;
}
const head = (t, sub, btn) => `<div class="top"><div><h1>${t}</h1><p class="muted">${sub}</p></div>${btn || ""}</div>`;
const search = () => `<input class="search" type="search" placeholder="Talash karein" aria-label="Talash karein" value="${esc(view.q)}">`;
const match = (...f) => !view.q || f.join(" ").toLowerCase().includes(view.q.toLowerCase());
function chips(key, list, map) {
  const n = k => list.filter(x => k === "all" || x.status === k).length;
  return `<div class="tools">${[["all", "Sab"]].concat(Object.entries(map)).filter(([k]) => k === "all" || n(k) || view[key] === k).map(([k, l]) => `<button class="chip" data-filter="${key}" data-v="${k}" aria-pressed="${view[key] === k}">${esc(l)} ${n(k)}</button>`).join("")}${search()}</div>`;
}
function pageJobs() {
  const c = counts().jobs;
  const list = data.jobs.filter(j => (view.jobs === "all" || j.status === view.jobs) && match(j.company, j.role, j.country, j.notes)).sort((a, b) => (b.applied || "").localeCompare(a.applied || "") || (b.updated || "").localeCompare(a.updated || ""));
  return head("Jobs", `${c.done} par apply ho gaya, ${c.all - c.done} par karna hai`, `<button class="btn main" data-new="jobs">Nayi job</button>`) + chips("jobs", data.jobs, JOB_STATUS) +
  `<section class="panel">${list.length ? `<ul class="rows">${list.map(j => {
    const sub = [j.country, j.applied && "applied " + nice(j.applied), j.match && "CV match " + j.match + "%", j.emailed && "email aa gayi"].filter(Boolean).map(esc);
    if (safeUrl(j.link)) sub.push(link(j.link, "Job kholein"));
    return `<li class="row"><div><button class="open" data-edit="jobs" data-id="${esc(j.id)}"><b>${esc(j.company || "Company likhein")}${j.role ? ", " + esc(j.role) : ""}</b></button><span class="sub">${sub.join(" · ")}</span></div><div class="end">${["offer", "rejected"].includes(j.status) ? "" : when(j.followUp)}<select data-status="jobs" data-id="${esc(j.id)}" aria-label="Status">${options(JOB_STATUS, j.status)}</select></div></li>`;
  }).join("")}</ul>` : `<p class="empty">${data.jobs.length ? "Is filter mein koi job nahi." : "Abhi koi job nahi. Jis job par apply karein, yahan daal dein."}</p>`}</section>`;
}
function pageUni() {
  const c = counts().university;
  const list = data.unis.filter(u => (view.unis === "all" || u.status === view.unis) && match(u.name, u.program, u.country, u.notes))
    .sort((a, b) => (b.status === "enrolled") - (a.status === "enrolled") || (a.deadline || "9999").localeCompare(b.deadline || "9999") || a.name.localeCompare(b.name));
  return head("University", `${c.done} par apply ho gaya, ${c.all - c.done} par karna hai`, `<button class="btn main" data-new="unis">Nayi university</button>`) + chips("unis", data.unis, UNI_STATUS) +
  `<section class="panel">${list.length ? `<ul class="rows">${list.map(u => {
    const d = (u.docs || []).length, sub = [u.program, u.country, u.scholarship, u.status === "enrolled" ? "" : `documents ${d}/${DOCS.length}`].filter(Boolean).map(esc);
    if (safeUrl(u.link)) sub.push(link(u.link, "Website"));
    return `<li class="row"><div><button class="open" data-edit="unis" data-id="${esc(u.id)}"><b>${esc(u.name)}</b></button><span class="sub">${sub.join(" · ")}</span></div><div class="end">${uniApplied(u) ? "" : when(u.deadline)}<select data-status="unis" data-id="${esc(u.id)}" aria-label="Status">${options(UNI_STATUS, u.status)}</select></div></li>`;
  }).join("")}</ul>` : `<p class="empty">${data.unis.length ? "Is filter mein koi university nahi." : "Abhi koi university nahi."}</p>`}</section>`;
}
function pageGoals() {
  const c = counts().goals, st = data.goals.flatMap(steps), d = st.filter(s => s.done).length;
  return head("Goals", `${c.done} mukammal, ${c.all - c.done} chal rahe hain. Qadam: ${d} ho gaye, ${st.length - d} baaqi`, `<button class="btn main" data-new="goals">Naya goal</button>`) +
  `<div class="stack">${data.goals.slice().sort((a, b) => goalDone(a) - goalDone(b) || (a.order || 99) - (b.order || 99)).map(g => {
    const s = steps(g), n = s.filter(x => x.done).length;
    return `<section class="panel goal"><div class="head"><button class="open" data-edit="goals" data-id="${esc(g.id)}">${esc(g.title)}</button><div>${goalDone(g) ? `<span class="when">Mukammal</span>` : when(g.target)}</div></div>
      ${s.length ? bar(n, s.length) + `<p class="muted small" style="margin-top:.4rem">${n} ho gaye, ${s.length - n} baaqi</p>` : `<label class="small"><input type="checkbox" data-goal="${esc(g.id)}" ${g.done ? "checked" : ""}> Mukammal</label>`}
      ${g.notes ? `<p class="small" style="margin-top:.5rem">${esc(g.notes)}</p>` : ""}
      ${s.length ? `<ul class="steps">${s.map((x, i) => `<li><label class="${x.done ? "on" : ""}"><input type="checkbox" data-step="${i}" data-id="${esc(g.id)}" ${x.done ? "checked" : ""}><span>${esc(x.t)}</span></label></li>`).join("")}</ul>` : ""}</section>`;
  }).join("") || `<section class="panel"><p class="empty">Abhi koi goal nahi. Goal banayein aur us ke chhote qadam likhein.</p></section>`}</div>`;
}
function pageTasks() {
  const open = data.tasks.filter(t => !t.done), done = data.tasks.filter(t => t.done);
  const base = view.tasks === "open" ? open : done;
  const list = base.filter(t => (view.area === "all" || t.area === view.area) && match(t.title, t.notes))
    .sort((a, b) => view.tasks === "done" ? (b.doneAt || "").localeCompare(a.doneAt || "") : (a.due || "9999").localeCompare(b.due || "9999") || (b.priority ? 1 : 0) - (a.priority ? 1 : 0) || a.title.localeCompare(b.title));
  const areas = Object.keys(AREAS).filter(k => base.some(t => t.area === k) || view.area === k);
  return head("Tasks", `${done.length} ho gaye, ${open.length} reh gaye`) +
  `<form class="quick" data-quick><input name="title" required maxlength="300" placeholder="Naya task likhein" aria-label="Naya task" autocomplete="off" class="search" style="max-width:none;margin:0"><select name="area" aria-label="Hissa">${options(AREAS, view.area === "all" ? "other" : view.area)}</select><button class="btn main">Add karein</button></form>
  <div class="tools"><button class="chip" data-filter="tasks" data-v="open" aria-pressed="${view.tasks === "open"}">Reh gaye ${open.length}</button><button class="chip" data-filter="tasks" data-v="done" aria-pressed="${view.tasks === "done"}">Ho gaye ${done.length}</button>
  <select class="btn" data-area aria-label="Hissa chunein"><option value="all">Sab hissay</option>${areas.map(k => `<option value="${k}"${view.area === k ? " selected" : ""}>${AREAS[k]} (${base.filter(t => t.area === k).length})</option>`).join("")}</select>${search()}</div>
  <section class="panel">${list.length ? `<ul class="rows">${list.map(t => `<li class="row task ${t.done ? "done" : ""}"><input type="checkbox" data-task="${esc(t.id)}" ${t.done ? "checked" : ""} aria-label="${esc(t.title)}"><button class="open" data-edit="tasks" data-id="${esc(t.id)}"><b>${esc(t.title)}</b><span class="sub">${esc(AREAS[t.area] || "Doosre kaam")}${t.priority && !t.done ? ", zaroori" : ""}</span></button><div class="end">${t.done ? (t.doneAt ? `<span class="muted small">${esc(nice(t.doneAt))}</span>` : "") : when(t.due)}</div></li>`).join("")}</ul>` : `<p class="empty">${view.tasks === "done" ? "Abhi yahan koi mukammal task nahi." : "Yahan kuch baaqi nahi."}</p>`}</section>`;
}
function pageSettings() {
  return head("Settings", "Data kahan save hota hai aur backup") + `<div class="stack">
  <section class="panel set"><h2>Google Sheet</h2>${fixedUrl ? `<p>${token ? "Connected. Data aap ki Google Sheet mein save hota hai." : "Login karein to data sync hoga."}</p>` : `<p class="muted">Apps Script ka Web App URL yahan lagayein. Tareeqa README mein hai.</p><input type="url" id="api" value="${esc(apiUrl)}" placeholder="https://script.google.com/macros/s/…/exec" aria-label="Web App URL"><button class="btn main" data-act="connect">Connect karein</button>`}
  ${token ? `<div class="tools" style="margin:0"><button class="btn" data-act="sync">Abhi sync karein</button><button class="btn" data-act="logout">Logout</button></div>` : ""}</section>
  <section class="panel set"><h2>Backup</h2><p class="muted">Saara data ek file mein. Import se mojooda data ke sath mil jata hai, kuch delete nahi hota.</p><div class="tools" style="margin:0"><button class="btn" data-act="export">Backup download</button><button class="btn" data-act="import">Backup import</button></div><input type="file" id="file" accept=".json,application/json" hidden></section></div>`;
}
function pageLogin() {
  return `<main class="login"><form class="panel" data-login><h1>Mera Portal</h1><label class="field"><span>Email</span><input type="email" name="email" autocomplete="username" required></label><label class="field"><span>Password</span><input type="password" name="password" autocomplete="current-password" required></label><p class="err small" role="alert" hidden></p><button class="btn main">Login</button>${fixedUrl ? "" : `<button type="button" class="btn" data-act="disconnect">Google Sheet ke baghair chalayein</button>`}</form></main>`;
}

const PAGES = { aaj: pageAaj, jobs: pageJobs, university: pageUni, goals: pageGoals, tasks: pageTasks, settings: pageSettings };
const route = () => { const r = location.hash.slice(1); return PAGES[r] ? r : "aaj"; };
function render() {
  if (showLogin) { $("#app").innerHTML = pageLogin(); return; }
  const r = route(), c = counts();
  $("#app").innerHTML = `<div class="shell"><aside class="side"><div class="brand">Mera Portal</div><nav class="nav" aria-label="Menu">${NAV.map(([k, l]) => `<a href="#${k}"${k === r ? ' aria-current="page"' : ""}>${l}${c[k] ? `<span title="Baaqi">${c[k].all - c[k].done}</span>` : ""}</a>`).join("")}</nav><div class="sync">${esc(syncText())}</div></aside><main class="page">${PAGES[r]()}</main></div>`;
}

/* ---------- Editor ---------- */
const f = (label, name, v, type, extra) => `<label class="field"><span>${label}</span><input name="${name}" type="${type || "text"}" value="${esc(v)}" ${extra || ""}></label>`;
const sel = (label, name, o, v) => `<label class="field"><span>${label}</span><select name="${name}">${options(o, v)}</select></label>`;
const area = (label, name, v, ph) => `<label class="field"><span>${label}</span><textarea name="${name}" placeholder="${esc(ph || "")}">${esc(v)}</textarea></label>`;
const chk = (label, name, v) => `<label class="checks"><span style="display:flex;gap:.6rem;align-items:center"><input type="checkbox" name="${name}" ${v ? "checked" : ""}>${label}</span></label>`;
const FORMS = {
  jobs: ["Job", j => f("Company", "company", j.company, "text", "required") + f("Role", "role", j.role) + f("Link", "link", j.link, "text", 'inputmode="url"') + `<div class="two">${sel("Status", "status", JOB_STATUS, j.status || "todo")}${f("Mulk", "country", j.country)}</div><div class="two">${f("Apply ki tareekh", "applied", j.applied, "date")}${f("Follow-up kab", "followUp", j.followUp, "date")}</div>` + f("CV match %", "match", j.match, "number", 'min="0" max="100"') + chk("Company ki email aa gayi", "emailed", j.emailed) + area("Notes", "notes", j.notes)],
  unis: ["University", u => f("University", "name", u.name, "text", "required") + f("Program", "program", u.program) + `<div class="two">${f("Mulk", "country", u.country)}${sel("Status", "status", UNI_STATUS, u.status || "shortlist")}</div><div class="two">${f("Deadline", "deadline", u.deadline, "date")}${f("Scholarship", "scholarship", u.scholarship)}</div>` + f("Link", "link", u.link, "text", 'inputmode="url"') + `<fieldset class="field" style="border:0;padding:0;margin:0"><legend class="small" style="font-weight:600;margin-bottom:.4rem">Tayyar documents</legend><div class="checks">${DOCS.map(d => `<label><input type="checkbox" name="docs" value="${esc(d)}" ${(u.docs || []).includes(d) ? "checked" : ""}>${esc(d)}</label>`).join("")}</div></fieldset>` + area("Notes", "notes", u.notes)],
  goals: ["Goal", g => f("Goal", "title", g.title, "text", "required") + f("Kab tak", "target", g.target, "date") + area("Qadam, har line mein ek", "steps", steps(g).map(s => s.t).join("\n"), "Pehla qadam\nDoosra qadam") + area("Notes", "notes", g.notes)],
  tasks: ["Task", t => f("Task", "title", t.title, "text", "required") + `<div class="two">${sel("Hissa", "area", AREAS, t.area || "other")}${f("Kab tak", "due", t.due, "date")}</div>` + chk("Zaroori", "priority", t.priority) + area("Notes", "notes", t.notes)]
};
let editing = null;
function openEditor(kind, id) {
  const item = id ? data[kind].find(x => x.id === id) : {};
  if (!item) return;
  editing = { kind, id };
  const [name, form] = FORMS[kind], dlg = $("#editor");
  dlg.innerHTML = `<form method="dialog" data-editor><div class="head"><h2 id="editor-title">${id ? name + " edit karein" : name + " add karein"}</h2></div><div class="body">${form(item)}</div><div class="foot"><button class="btn main">Save karein</button><button type="button" class="btn" data-act="close">Cancel</button>${id ? `<button type="button" class="btn danger" data-act="delete">Delete</button>` : ""}</div></form>`;
  dlg.showModal();
}
function submitEditor(form) {
  const { kind, id } = editing, old = id ? data[kind].find(x => x.id === id) : null, fd = new FormData(form);
  const item = Object.assign({ id: uid(), created: today() }, old);
  for (const el of form.elements) {
    if (!el.name || el.name === "docs") continue;
    item[el.name] = el.type === "checkbox" ? el.checked : el.value.trim();
  }
  if (kind === "unis") item.docs = fd.getAll("docs");
  if (kind === "goals") { const prev = steps(old || {}).slice(); item.steps = item.steps.split("\n").map(s => s.trim()).filter(Boolean).map(t => { const i = prev.findIndex(p => p.t === t); return i >= 0 ? prev.splice(i, 1)[0] : { t, done: false }; }); }
  if (kind === "jobs" && isApplied(item) && !item.applied && !(old && isApplied(old))) item.applied = today();
  save(kind, item); $("#editor").close(); render(); toast("Save ho gaya");
}

/* ---------- Events ---------- */
window.addEventListener("hashchange", () => { view.q = ""; render(); scrollTo(0, 0); });
document.addEventListener("click", e => {
  const b = e.target.closest("[data-new],[data-edit],[data-filter],[data-act]"); if (!b) return;
  const d = b.dataset;
  if (d.new) openEditor(d.new);
  else if (d.edit) openEditor(d.edit, d.id);
  else if (d.filter) { view[d.filter] = d.v; if (d.filter === "tasks") view.area = "all"; render(); }
  else ACT[d.act](b);
});
document.addEventListener("change", e => {
  const el = e.target, d = el.dataset;
  if (d.status) { const it = Object.assign({}, data[d.status].find(x => x.id === d.id), { status: el.value }); if (d.status === "jobs" && isApplied(it) && !it.applied) it.applied = today(); save(d.status, it); render(); toast("Status badal gaya"); }
  else if (d.task) { const t = data.tasks.find(x => x.id === d.task); save("tasks", Object.assign({}, t, { done: el.checked, doneAt: el.checked ? today() : "" })); render(); toast(el.checked ? "Ho gaya: " + t.title : "Wapas baaqi mein"); }
  else if (d.step) { const g = data.goals.find(x => x.id === d.id), y = scrollY; save("goals", Object.assign({}, g, { steps: steps(g).map((s, i) => i === +d.step ? { t: s.t, done: el.checked, doneAt: el.checked ? today() : "" } : s) })); render(); scrollTo(0, y); }
  else if (d.goal) { const g = data.goals.find(x => x.id === d.goal); save("goals", Object.assign({}, g, { done: el.checked })); render(); }
  else if ("area" in d) { view.area = el.value; render(); }
  else if (el.id === "file") importFile(el.files[0]);
});
document.addEventListener("input", e => {
  if (!e.target.matches("input[type=search]")) return;
  view.q = e.target.value; const p = e.target.selectionStart; render(); const s = $("input[type=search]"); s.focus(); s.setSelectionRange(p, p);
});
document.addEventListener("submit", async e => {
  const fm = e.target; e.preventDefault();
  if ("editor" in fm.dataset) submitEditor(fm);
  else if ("quick" in fm.dataset) { const t = fm.elements.title.value.trim(); if (!t) return; save("tasks", { id: uid(), created: today(), title: t, area: fm.elements.area.value, done: false }); view.tasks = "open"; render(); $("[data-quick] input").focus(); }
  else if ("login" in fm.dataset) {
    const btn = $("button", fm), err = $(".err", fm); btn.disabled = true; err.hidden = true;
    try {
      const r = await api("login", { email: fm.elements.email.value.trim(), password: fm.elements.password.value });
      token = r.token; store.set("token", token); showLogin = false;
      const local = data, had = KINDS.some(k => local[k].length), remote = clean(r.data);
      if (had && KINDS.every(k => !remote[k].length)) { KINDS.forEach(k => local[k].forEach(x => queue(k, x.id, x))); toast("Aap ka data Google Sheet mein ja raha hai"); }
      else if (had && !store.get("linked", false)) KINDS.forEach(k => local[k].forEach(x => { if (!remote[k].some(y => y.id === x.id || (k === "jobs" && same(x, y)))) queue(k, x.id, x); }));
      store.set("linked", true); data = remote; applyPending(); store.set("data", data); syncState = "wait"; render(); await pull();
    } catch (x) { err.textContent = x.code ? x.message : "Server se rabta nahi hua. Internet ya Web App URL check karein."; err.hidden = false; btn.disabled = false; }
  }
});
const bare = u => safeUrl(u).split(/[?#]/)[0].replace(/\/+$/, "").toLowerCase();
const same = (a, b) => !!bare(a.link) && bare(a.link) === bare(b.link);
const ACT = {
  close() { $("#editor").close(); },
  delete(b) { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Pakka delete?"; return; } remove(editing.kind, editing.id); $("#editor").close(); render(); toast("Delete ho gaya"); },
  connect() { const u = $("#api").value.trim(); if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u)) return toast("Yeh Web App URL nahi lagta. Aakhir mein /exec hona chahiye."); apiUrl = u; store.set("apiUrl", u); store.del("linked"); syncState = "wait"; showLogin = true; render(); },
  disconnect() { apiUrl = ""; token = ""; store.del("apiUrl"); store.del("token"); syncState = "local"; showLogin = false; render(); },
  sync() { pull().then(() => toast(syncText())); },
  async logout(b) {
    if (pending.length && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = pending.length + " tabdeeli sync nahi hui. Phir bhi logout?"; return; }
    try { await api("logout"); } catch (e) {}
    data = blank(); pending = []; ["data", "pending"].forEach(store.del); store.set("linked", true); signedOut();
  },
  export() { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })); a.download = "portal-" + today() + ".backup.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); },
  import() { $("#file").click(); }
};
async function importFile(file) {
  if (!file) return;
  try {
    const d = clean(JSON.parse(await file.text())); let n = 0;
    KINDS.forEach(k => d[k].forEach(x => { if (!data[k].some(y => y.id === x.id)) { data[k].push(x); queue(k, x.id, x); n++; } }));
    store.set("data", data); push(); render(); toast(n + " cheezein import huin");
  } catch (e) { toast("Yeh file parhi nahi ja saki."); }
}

/* ---------- Start ---------- */
function start() { render(); pull(); }
const local = location.protocol === "file:" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
if (local && !token && !store.get("seeded", false) && KINDS.every(k => !data[k].length)) {
  const s = document.createElement("script"); s.src = "private/my-data.js";
  s.onload = () => { data = clean(window.PORTAL_SEED); store.set("data", data); store.set("seeded", true); start(); };
  s.onerror = start; document.head.append(s);
} else start();
})();
