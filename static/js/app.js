/* WorkFlow front end – vanilla JS single-page app talking to the Flask API */
const STATUS = {
  todo: { label: "To do", color: "var(--todo)" },
  progress: { label: "In progress", color: "var(--progress)" },
  review: { label: "In review", color: "var(--review)" },
  done: { label: "Done", color: "var(--done)" },
};
const COLORS = ["#4f5bff", "#0fa97f", "#f0803c", "#d6409f", "#1d9bd1", "#8b5cf6"];
const $ = (s, r = document) => r.querySelector(s);
const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const state = { projects: [], tasks: [], activities: [], view: "dashboard", filter: "all", only: "", q: "" };
const TITLES = { dashboard: "Dashboard", board: "Task board", projects: "Projects", activity: "Activity", reports: "Reports" };

async function api(url, method = "GET", body) {
  let res;
  try {
    res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, credentials: "same-origin" });
  } catch (_) { throw new Error("Network error. Check your connection and try again."); }
  let data = {};
  try { data = await res.json(); } catch (_) { /* empty or non-JSON body */ }
  if (res.status === 401) { window.location.href = data.login_url || "/admin/login"; throw new Error("Session expired. Redirecting to sign in…"); }
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
async function load() {
  const d = await api("/api/data");
  state.projects = d.projects; state.tasks = d.tasks; state.activities = d.activities || []; render();
}
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2200);
}

/* helpers */
const proj = id => state.projects.find(p => p.id === id) || { name: "Unknown", color: "#999" };
const today = () => new Date().toISOString().slice(0, 10);
const overdue = t => t.due && t.status !== "done" && t.due < today();
const fmt = d => d ? new Date(d + "T00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "No date";
const initials = n => (n || "?").split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
const progress = pid => { const t = state.tasks.filter(x => x.project_id === pid); return t.length ? Math.round(t.filter(x => x.status === "done").length / t.length * 100) : 0; };
const matchesOnly = t => !state.only || (state.only === "overdue" ? overdue(t) : t.status === state.only);
const visibleTasks = () => state.tasks.filter(t =>
  (state.filter === "all" || t.project_id === +state.filter) && matchesOnly(t) &&
  (!state.q || (t.title + t.description + t.assignee).toLowerCase().includes(state.q)));

/* views */
function render() {
  $("#title").textContent = TITLES[state.view];
  document.querySelectorAll(".nav").forEach(n => n.classList.toggle("active", n.dataset.view === state.view));
  document.title = TITLES[state.view] + " | WorkFlow";
  $("#view").innerHTML = { dashboard, board, projects, activity: activityView, reports: reportsView }[state.view]();
  if (state.view === "board") bindBoard();
}

function dashboard() {
  const t = state.tasks, done = t.filter(x => x.status === "done").length;
  const active = t.filter(x => x.status === "progress").length;
  const late = t.filter(overdue).length;
  const counts = Object.keys(STATUS).map(k => ({ k, n: t.filter(x => x.status === k).length }));
  const total = t.length || 1, R = 52, C = 2 * Math.PI * R; let off = 0;
  const arcs = counts.map(c => {
    const len = c.n / total * C, el = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${STATUS[c.k].color}" stroke-width="20" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`;
    off += len; return el;
  }).join("");
  const soon = t.filter(x => x.status !== "done" && x.due).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6);
  return `
  <p class="hello">${new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} – here is where your work stands.</p>
  <div class="grid stats">
    <button type="button" class="card stat link" data-go="projects" title="View all projects"><span class="muted">Projects</span><span class="big">${state.projects.length}</span></button>
    <button type="button" class="card stat link" style="--c:var(--progress)" data-only="progress" title="Show tasks in progress"><span class="muted">In progress</span><span class="big">${active}</span></button>
    <button type="button" class="card stat link" style="--c:var(--done)" data-only="done" title="Show completed tasks"><span class="muted">Completed</span><span class="big">${done}<small class="muted" style="font-size:16px"> / ${t.length}</small></span></button>
    <button type="button" class="card stat link" style="--c:var(--high)" data-only="overdue" title="Show overdue tasks"><span class="muted">Overdue</span><span class="big">${late}</span></button>
  </div>
  <div class="quick">
    <button type="button" class="btn" data-act="sample">Load sample data</button>
    <button type="button" class="btn" data-act="refresh">Refresh</button>
    <button type="button" class="btn danger" data-act="reset">Reset demo data</button>
    <span class="muted">${state.projects.length} projects · ${t.length} tasks · ${state.activities.length} recent activities</span>
  </div>
  <div class="grid two">
    <div class="card"><h2>Project progress</h2>
      ${state.projects.map(p => `<button type="button" class="prow link" style="--c:${p.color}" data-open="${p.id}" title="Open ${esc(p.name)} board"><header><span>${esc(p.name)}</span><span class="muted">${progress(p.id)}%</span></header><div class="bar"><span style="width:${progress(p.id)}%"></span></div></button>`).join("") || '<div class="empty">No projects yet. Use “Load sample data” or create one.</div>'}
    </div>
    <div class="card"><h2>Tasks by status</h2>
      <div class="donut-wrap"><svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Task status chart"><circle r="${R}" cx="70" cy="70" fill="none" stroke="var(--line)" stroke-width="20"/>${arcs}<text x="70" y="76" text-anchor="middle" font-size="26" font-weight="800" fill="currentColor" font-family="Bricolage Grotesque">${t.length}</text></svg>
      <div class="legend">${counts.map(c => `<button type="button" class="legend-btn" data-only="${c.k}" title="Show ${STATUS[c.k].label.toLowerCase()} tasks"><i class="dot" style="--c:${STATUS[c.k].color}"></i>${STATUS[c.k].label}: <b>${c.n}</b></button>`).join("")}</div></div>
    </div>
  </div>
  <div class="card" style="margin-top:18px"><div class="section-head"><h2 style="margin:0">Coming up</h2><button type="button" class="btn" data-go="board">View board</button></div>
    ${soon.map(x => `<div class="list-item" data-edit="${x.id}"><i class="dot" style="--c:${proj(x.project_id).color}"></i><div class="t"><b>${esc(x.title)}</b><span class="muted">${esc(proj(x.project_id).name)}</span></div>${overdue(x) ? '<span class="chip overdue">Overdue</span>' : ""}<span class="chip ${x.priority}">${x.priority}</span><span class="muted">${fmt(x.due)}</span></div>`).join("") || '<div class="empty">Nothing due. Add a task or load sample data to see items here.</div>'}
  </div>`;
}

function projects() {
  if (!state.projects.length) return '<div class="card empty">No projects yet. Select “New project” to create your first one.</div>';
  return `<div class="grid projects">${state.projects.map(p => {
    const ts = state.tasks.filter(x => x.project_id === p.id);
    return `<article class="card pcard" style="--c:${p.color}">
      <h3>${esc(p.name)}</h3><p class="muted">${esc(p.description) || "No description."}</p>
      <div class="meta"><span class="chip">${ts.length} tasks</span><span class="chip">Due ${fmt(p.deadline)}</span></div>
      <div><div class="prow" style="margin:0"><header><span class="muted">Progress</span><b>${progress(p.id)}%</b></header><div class="bar"><span style="width:${progress(p.id)}%"></span></div></div></div>
      <div class="acts"><button class="btn" data-open="${p.id}">Open board</button><button class="btn" data-pedit="${p.id}">Edit</button></div></article>`;
  }).join("")}</div>`;
}

function activityView() {
  return `<div class="card"><div class="section-head"><div><h2>Workspace activity</h2><p class="muted">A timeline of recent changes across your workspace.</p></div><button class="btn" id="refreshActivity">Refresh</button></div>
  ${state.activities.map(a => `<div class="activity-row"><span class="activity-mark"></span><div><b>${esc(a.action)}</b><p class="muted">${esc(a.details)}</p><small class="muted">${new Date(a.created.replace(" ", "T") + "Z").toLocaleString()}</small></div></div>`).join("") || '<div class="empty">No activity yet. Create a project or task to get started.</div>'}</div>`;
}
function reportsView() {
  const total = state.tasks.length;
  const done = state.tasks.filter(t => t.status === "done").length;
  const open = total - done;
  const late = state.tasks.filter(overdue).length;
  const high = state.tasks.filter(t => t.priority === "high" && t.status !== "done").length;
  const pct = total ? Math.round(done / total * 100) : 0;
  return `<div class="grid stats">
    <div class="card stat"><span class="muted">Total tasks</span><span class="big">${total}</span></div>
    <div class="card stat" style="--c:var(--done)"><span class="muted">Completion rate</span><span class="big">${pct}%</span></div>
    <div class="card stat" style="--c:var(--high)"><span class="muted">Overdue tasks</span><span class="big">${late}</span></div>
    <div class="card stat" style="--c:var(--medium)"><span class="muted">Open high priority</span><span class="big">${high}</span></div>
  </div>
  <div class="grid two">
    <div class="card"><h2>Project performance</h2>
      ${state.projects.map(p => `<div class="prow" style="--c:${p.color}"><header><span>${esc(p.name)}</span><b>${progress(p.id)}%</b></header><div class="bar"><span style="width:${progress(p.id)}%"></span></div><small class="muted">${state.tasks.filter(t=>t.project_id===p.id && t.status==="done").length} of ${state.tasks.filter(t=>t.project_id===p.id).length} tasks completed</small></div>`).join("") || '<div class="empty">Create a project to see performance.</div>'}
    </div>
    <div class="card"><h2>Task breakdown</h2>
      ${Object.entries(STATUS).map(([k,s]) => { const n=state.tasks.filter(t=>t.status===k).length; return `<div class="prow" style="--c:${s.color}"><header><span>${s.label}</span><b>${n}</b></header><div class="bar"><span style="width:${total?n/total*100:0}%"></span></div></div>`; }).join("")}
      <button class="btn primary" id="exportReport">Export task report (CSV)</button>
    </div>
  </div>`;
}

function board() {
  const list = visibleTasks();
  const pills = [`<button class="pill ${state.filter === "all" ? "on" : ""}" data-f="all">All projects</button>`]
    .concat(state.projects.map(p => `<button class="pill ${state.filter == p.id ? "on" : ""}" data-f="${p.id}">${esc(p.name)}</button>`)).join("");
  const cols = Object.entries(STATUS).map(([k, s]) => {
    const items = list.filter(t => t.status === k);
    return `<div class="col" data-status="${k}" style="--c:${s.color}"><h3>${s.label}<em>${items.length}</em></h3>${items.map(card).join("")}</div>`;
  }).join("");
  const focus = state.only ? `<div class="focus-note">Showing: <b>${state.only === "overdue" ? "Overdue tasks" : STATUS[state.only].label}</b> <button type="button" class="btn" data-clear-only>Clear filter</button></div>` : "";
  return `<div class="filters">${pills}</div>${focus}<div class="board">${cols}</div>`;
}
const card = t => `<div class="task" draggable="true" data-id="${t.id}" data-edit="${t.id}" style="--c:${proj(t.project_id).color}">
  <span class="proj-tag">${esc(proj(t.project_id).name)}</span><b>${esc(t.title)}</b>${t.description ? `<p>${esc(t.description)}</p>` : ""}
  <div class="foot"><span class="chip ${t.priority}">${t.priority}</span><span class="chip ${overdue(t) ? "overdue" : ""}">${fmt(t.due)}</span>${t.assignee ? `<span class="avatar" title="${esc(t.assignee)}">${initials(t.assignee)}</span>` : ""}</div></div>`;

function bindBoard() {
  document.querySelectorAll(".task").forEach(el => {
    el.addEventListener("dragstart", e => { e.dataTransfer.setData("text/plain", el.dataset.id); el.classList.add("dragging"); });
    el.addEventListener("dragend", () => el.classList.remove("dragging"));
  });
  document.querySelectorAll(".col").forEach(col => {
    col.addEventListener("dragover", e => { e.preventDefault(); col.classList.add("over"); });
    col.addEventListener("dragleave", () => col.classList.remove("over"));
    col.addEventListener("drop", async e => {
      e.preventDefault(); col.classList.remove("over");
      const t = state.tasks.find(x => x.id === +e.dataTransfer.getData("text/plain"));
      if (!t || t.status === col.dataset.status) return;
      const old = t.status; t.status = col.dataset.status; render();
      try { await api(`/api/tasks/${t.id}`, "PUT", { status: t.status }); toast(`Moved to ${STATUS[t.status].label}`); }
      catch (err) { t.status = old; render(); toast(err.message); }
    });
  });
}

/* modal forms */
function openModal(html, onSubmit) {
  const m = $("#modal"); m.innerHTML = html + '<div class="err" id="err"></div>';
  $("#modalBg").hidden = false;
  const first = m.querySelector("input,select"); first && first.focus();
  m.onsubmit = async e => {
    e.preventDefault();
    const submit = m.querySelector("button.primary:not([data-comment])");
    if (submit && submit.disabled) return;
    if (submit) submit.disabled = true;
    try { await onSubmit(Object.fromEntries(new FormData(m))); closeModal(); }
    catch (err) { $("#err").textContent = err.message; }
    finally { if (submit) submit.disabled = false; }
  };
  m.querySelector("[data-cancel]").onclick = closeModal;
}
const closeModal = () => { $("#modalBg").hidden = true; };

function taskForm(t = {}) {
  if (!state.projects.length) return toast("Create a project first.");
  const isEdit = !!t.id;
  const opt = (arr, cur) => arr.map(([v, l]) => `<option value="${v}" ${v == cur ? "selected" : ""}>${esc(l)}</option>`).join("");
  openModal(`<h2>${isEdit ? "Edit task" : "New task"}</h2>
    <label>Title<input name="title" value="${esc(t.title)}" required></label>
    <label>Description<textarea name="description">${esc(t.description)}</textarea></label>
    <div class="row2">
      <label>Project<select name="project_id">${opt(state.projects.map(p => [p.id, p.name]), t.project_id || (state.filter !== "all" ? state.filter : state.projects[0].id))}</select></label>
      <label>Assignee<input name="assignee" value="${esc(t.assignee)}" placeholder="Name"></label>
      <label>Status<select name="status">${opt(Object.entries(STATUS).map(([k, s]) => [k, s.label]), t.status || "todo")}</select></label>
      <label>Priority<select name="priority">${opt([["low", "Low"], ["medium", "Medium"], ["high", "High"]], t.priority || "medium")}</select></label>
    </div>
    <label>Due date<input type="date" name="due" value="${t.due || ""}"></label>
    <div class="mfoot">${isEdit ? '<button type="button" class="btn danger" id="del">Delete task</button>' : ""}<button type="button" class="btn" data-cancel>Cancel</button><button class="btn primary">${isEdit ? "Save changes" : "Create task"}</button></div>`,
    async d => {
      d.project_id = +d.project_id;
      if (!d.title.trim()) throw new Error("Enter a task title.");
      if (isEdit) { const r = await api(`/api/tasks/${t.id}`, "PUT", d); Object.assign(t, r); toast("Task saved"); }
      else { state.tasks.push(await api("/api/tasks", "POST", d)); toast("Task created"); }
      render();
    });
  if (isEdit) {
    const panel = document.createElement("section");
    panel.className = "comments-panel";
    panel.innerHTML = `<h3>Task discussion</h3><div class="comment-list muted">Loading comments…</div><div class="comment-form"><input name="author" maxlength="40" placeholder="Your name" aria-label="Your name"><input name="body" maxlength="500" required placeholder="Write a comment…" aria-label="Write a comment"><button type="button" class="btn primary" data-comment>Add comment</button></div>`;
    $("#modal").insertBefore(panel, $("#err"));
    const list = panel.querySelector(".comment-list");
    const refreshComments = async () => {
      const comments = await api(`/api/tasks/${t.id}/comments`);
      list.innerHTML = comments.length ? comments.map(c => `<div class="comment"><b>${esc(c.author)}</b><p>${esc(c.body)}</p><small class="muted">${new Date(c.created.replace(" ", "T") + "Z").toLocaleString()}</small></div>`).join("") : '<p class="muted">No comments yet. Start the discussion.</p>';
    };
    refreshComments().catch(err => { list.textContent = err.message; });
    const postComment = async () => {
      const author = panel.querySelector('[name="author"]').value || "You";
      const body = panel.querySelector('[name="body"]').value.trim();
      if (!body) return toast("Write a comment first.");
      try {
        await api(`/api/tasks/${t.id}/comments`, "POST", { author, body });
        panel.querySelector('[name="body"]').value = "";
        await refreshComments();
        toast("Comment added");
      } catch (err) { toast(err.message); }
    };
    panel.querySelector("[data-comment]").onclick = postComment;
    panel.querySelectorAll("input").forEach(inp => inp.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); postComment(); }
    }));
  }
  if (isEdit) $("#del").onclick = async () => {
    if (!confirm("Delete this task? This can't be undone.")) return;
    try {
      await api(`/api/tasks/${t.id}`, "DELETE");
      state.tasks = state.tasks.filter(x => x.id !== t.id); closeModal(); render(); toast("Task deleted");
    } catch (err) { $("#err").textContent = err.message; }
  };
}

function projectForm(p = {}) {
  const isEdit = !!p.id, cur = p.color || COLORS[0];
  openModal(`<h2>${isEdit ? "Edit project" : "New project"}</h2>
    <label>Name<input name="name" value="${esc(p.name)}" required></label>
    <label>Description<textarea name="description">${esc(p.description)}</textarea></label>
    <div class="row2"><label>Deadline<input type="date" name="deadline" value="${p.deadline || ""}"></label>
    <label>Color<select name="color">${COLORS.map(c => `<option value="${c}" style="color:${c}" ${c === cur ? "selected" : ""}>● ${c}</option>`).join("")}</select></label></div>
    <div class="mfoot">${isEdit ? '<button type="button" class="btn danger" id="del">Delete project</button>' : ""}<button type="button" class="btn" data-cancel>Cancel</button><button class="btn primary">${isEdit ? "Save changes" : "Create project"}</button></div>`,
    async d => {
      if (!d.name.trim()) throw new Error("Enter a project name.");
      if (isEdit) { Object.assign(p, await api(`/api/projects/${p.id}`, "PUT", d)); toast("Project saved"); }
      else { state.projects.push(await api("/api/projects", "POST", d)); toast("Project created"); }
      render();
    });
  if (isEdit) $("#del").onclick = async () => {
    if (!confirm(`Delete "${p.name}" and all its tasks?`)) return;
    try {
      await api(`/api/projects/${p.id}`, "DELETE");
      state.projects = state.projects.filter(x => x.id !== p.id); state.tasks = state.tasks.filter(x => x.project_id !== p.id);
      if (state.filter == p.id) state.filter = "all";
      closeModal(); render(); toast("Project deleted");
    } catch (err) { $("#err").textContent = err.message; }
  };
}

async function runAction(act) {
  try {
    if (act === "sample") {
      const r = await api("/api/sample-data", "POST");
      await load();
      toast(r.added ? `Added ${r.added} sample project${r.added > 1 ? "s" : ""}` : "Sample data is already loaded");
    } else if (act === "reset") {
      if (!confirm("Reset the workspace? All current projects, tasks and comments will be replaced with fresh sample data.")) return;
      await api("/api/reset-demo", "POST");
      state.filter = "all"; state.only = ""; await load(); toast("Demo data restored");
    } else if (act === "refresh") {
      await load(); toast("Dashboard refreshed");
    }
  } catch (err) { toast(err.message); }
}

/* events */
document.addEventListener("click", e => {
  const g = s => e.target.closest(s);
  if (g("[data-clear-only]")) { state.only = ""; render(); }
  else if (g("[data-act]")) runAction(g("[data-act]").dataset.act);
  else if (g("[data-only]")) { state.only = g("[data-only]").dataset.only; state.filter = "all"; state.view = "board"; render(); }
  else if (g("[data-go]")) { state.view = g("[data-go]").dataset.go; if (state.view === "board") state.only = ""; render(); }
  else if (g("[data-view]")) {
    state.view = g("[data-view]").dataset.view; if (state.view === "board") state.only = "";
    setSide(false);
    if (state.view === "activity") api("/api/activity").then(a => { state.activities = a; render(); }).catch(err => toast(err.message));
    else render();
  }
  else if (g("[data-f]")) { state.filter = g("[data-f]").dataset.f; render(); }
  else if (g("[data-open]")) { state.filter = g("[data-open]").dataset.open; state.only = ""; state.view = "board"; render(); }
  else if (g("[data-pedit]")) projectForm(proj(+g("[data-pedit]").dataset.pedit));
  else if (g("[data-edit]")) taskForm(state.tasks.find(t => t.id === +g("[data-edit]").dataset.edit));
});
$("#newTask").onclick = () => taskForm();
$("#exportBtn").onclick = () => { window.location.href = "/api/export/tasks.csv"; };
document.addEventListener("click", async e => {
  if (e.target.closest("#exportReport")) window.location.href = "/api/export/tasks.csv";
  if (e.target.closest("#refreshActivity")) {
    try { state.activities = await api("/api/activity"); render(); }
    catch (err) { toast(err.message); }
  }
});
$("#newProject").onclick = () => projectForm();
const setSide = open => { $("#side").classList.toggle("open", open); $("#backdrop").classList.toggle("show", open); $("#burger").setAttribute("aria-expanded", open); };
$("#burger").onclick = () => setSide(!$("#side").classList.contains("open"));
$("#backdrop").onclick = () => setSide(false);
$("#search").oninput = e => { state.q = e.target.value.trim().toLowerCase(); if (state.q && state.view !== "board") state.view = "board"; render(); };
$("#modalBg").addEventListener("mousedown", e => { if (e.target.id === "modalBg") closeModal(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") { closeModal(); setSide(false); } });

const setTheme = t => { document.documentElement.dataset.theme = t; try { localStorage.setItem("wf-theme", t); } catch (_) {} $("#themeBtn").textContent = t === "dark" ? "Switch to light mode" : "Switch to dark mode"; };
$("#themeBtn").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
setTheme((() => { try { return localStorage.getItem("wf-theme"); } catch (_) { return null; } })() || "light");
load().catch(err => { $("#view").innerHTML = `<div class="card empty">${esc(err.message)} <button class="btn" type="button" onclick="location.reload()">Retry</button></div>`; });
