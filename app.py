"""WorkFlow – Smart Project & Task Management System (Flask + SQLite)."""
import csv
import io
import os
import hmac
import secrets
import sqlite3
from datetime import date, timedelta
from flask import Flask, g, jsonify, render_template, request, Response, redirect, url_for, session, flash

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "workflow.db")
app = Flask(__name__)
def _load_secret():
    """Use env var if set, otherwise persist a random key so sessions survive restarts."""
    env = os.environ.get("WORKFLOW_SECRET_KEY")
    if env:
        return env
    path = os.path.join(BASE, ".secret_key")
    try:
        with open(path) as f:
            key = f.read().strip()
            if key:
                return key
    except OSError:
        pass
    key = secrets.token_hex(32)
    try:
        with open(path, "w") as f:
            f.write(key)
    except OSError:
        pass
    return key


app.secret_key = _load_secret()
app.config["JSON_SORT_KEYS"] = False
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("WORKFLOW_HTTPS_ONLY", "0") == "1",
    PERMANENT_SESSION_LIFETIME=__import__("datetime").timedelta(hours=8),
)
ADMIN_USERNAME = os.environ.get("WORKFLOW_ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.environ.get("WORKFLOW_ADMIN_PASSWORD", "Admin@12345")


@app.before_request
def require_admin():
    if request.endpoint in {"index", "admin_login", "static", "health"}:
        return None
    if not session.get("is_admin"):
        if request.path.startswith("/api/"):
            return jsonify(error="Administrator login required.", login_url=url_for("admin_login")), 401
        return redirect(url_for("admin_login", next=request.path))


@app.after_request
def security_headers(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response


@app.route("/admin/login", methods=["GET", "POST"])
def admin_login():
    if session.get("is_admin"):
        return redirect(url_for("dashboard_page"))
    if request.method == "POST":
        username = request.form.get("username", "")
        password = request.form.get("password", "")
        if hmac.compare_digest(username, ADMIN_USERNAME) and hmac.compare_digest(password, ADMIN_PASSWORD):
            session.clear()
            session["is_admin"] = True
            session["admin_username"] = ADMIN_USERNAME
            session.permanent = True
            next_url = request.args.get("next", "")
            if next_url.startswith("/") and not next_url.startswith("//"):
                return redirect(next_url)
            return redirect(url_for("dashboard_page"))
        flash("Invalid administrator username or password.", "error")
    return render_template("admin_login.html")


@app.post("/admin/logout")
def admin_logout():
    session.clear()
    return redirect(url_for("index"))


@app.get("/health")
def health():
    return jsonify(ok=True)


STATUSES = ["todo", "progress", "review", "done"]
PRIORITIES = ["low", "medium", "high"]
PROJECT_COLORS = ["#4f5bff", "#0fa97f", "#f0803c", "#d6409f", "#1d9bd1", "#8b5cf6"]


def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


@app.teardown_appcontext
def close_db(_):
    conn = g.pop("db", None)
    if conn:
        conn.close()


def log_activity(action, details):
    db().execute(
        "INSERT INTO activities(action, details) VALUES(?, ?)",
        (action[:60], details[:240])
    )


def seed_sample(conn):
    """Insert the demo projects, tasks, comments and activity. Skips projects that already exist.
    Returns the number of projects added."""
    d = lambda n: (date.today() + timedelta(days=n)).isoformat()
    sample = [
        ("Website Redesign", "New marketing site with faster pages and a clearer story.", "#4f5bff", d(21), [
            ("Audit current site content", "Inventory every page and decide keep / merge / remove.", "done", "medium", "Aarav Shah", d(-3)),
            ("Design homepage wireframes", "Three layout options for stakeholder review.", "review", "high", "Meera Iyer", d(2)),
            ("Build responsive navigation", "Mobile menu, keyboard support and sticky header.", "progress", "high", "Rohan Patil", d(5)),
            ("Set up analytics events", "Track sign-ups, demo requests and downloads.", "todo", "low", "Aarav Shah", d(12)),
            ("Write new homepage copy", "Headline, value props and customer proof points.", "progress", "medium", "Kabir Mehta", d(6)),
        ]),
        ("Mobile App v2", "Offline mode, push notifications and a new onboarding.", "#0fa97f", d(45), [
            ("Write offline sync spec", "Conflict rules and retry strategy.", "done", "high", "Sana Khan", d(-5)),
            ("Implement push notifications", "FCM integration for Android and iOS.", "progress", "high", "Rohan Patil", d(9)),
            ("Redesign onboarding flow", "Reduce steps from six to three.", "todo", "medium", "Meera Iyer", d(18)),
            ("Beta tester recruitment", "Invite 50 users from the waitlist.", "todo", "low", "Sana Khan", d(25)),
            ("Fix login crash on Android 12", "Crash reported by three beta users.", "review", "high", "Rohan Patil", d(-1)),
        ]),
        ("Q4 Marketing Launch", "Campaign assets, email sequence and launch event.", "#f0803c", d(14), [
            ("Draft launch email sequence", "Five emails over two weeks.", "review", "medium", "Kabir Mehta", d(1)),
            ("Book launch event venue", "Shortlist three venues and compare costs.", "progress", "high", "Kabir Mehta", d(-1)),
            ("Produce product video", "60-second explainer with captions.", "todo", "medium", "Meera Iyer", d(8)),
            ("Finalize campaign budget", "Get approval from finance.", "done", "high", "Aarav Shah", d(-2)),
            ("Social media content calendar", "Plan four weeks of posts across three channels.", "progress", "low", "Sana Khan", d(4)),
        ]),
        ("Customer Support Portal", "Self-service help centre with ticket tracking.", "#d6409f", d(60), [
            ("Collect top 20 support questions", "Pull the most common tickets from the last quarter.", "done", "medium", "Sana Khan", d(-7)),
            ("Design ticket status page", "Show open, waiting and resolved tickets.", "progress", "medium", "Meera Iyer", d(10)),
            ("Set up knowledge base search", "Full-text search with suggested articles.", "todo", "high", "Rohan Patil", d(20)),
            ("Write 15 help articles", "Cover billing, accounts and getting started.", "todo", "low", "Kabir Mehta", d(30)),
        ]),
        ("Data Analytics Revamp", "Unified reporting for sales, product and finance.", "#1d9bd1", d(35), [
            ("Define core KPI list", "Agree on 10 metrics with department heads.", "done", "high", "Aarav Shah", d(-4)),
            ("Build revenue dashboard", "Monthly revenue by region and product line.", "review", "high", "Rohan Patil", d(3)),
            ("Clean customer data export", "Remove duplicates and fix missing fields.", "progress", "medium", "Sana Khan", d(0)),
            ("Schedule weekly report email", "Automated summary every Monday 9 AM.", "todo", "low", "Aarav Shah", d(15)),
        ]),
    ]
    existing = {r[0] for r in conn.execute("SELECT name FROM projects")}
    comments = {
        "Design homepage wireframes": [("Meera Iyer", "Option B looks cleanest. Sharing with stakeholders today."), ("Aarav Shah", "Please keep the call-to-action above the fold.")],
        "Book launch event venue": [("Kabir Mehta", "Two venues are available on the launch date. Waiting on final quotes.")],
        "Implement push notifications": [("Rohan Patil", "Android is working. iOS certificates still need to be generated.")],
        "Fix login crash on Android 12": [("Rohan Patil", "Fix is ready, needs a quick review before release.")],
        "Build revenue dashboard": [("Rohan Patil", "First version ready. Feedback welcome on the chart layout.")],
    }
    added = 0
    for name, desc, color, deadline, tasks in sample:
        if name in existing:
            continue
        pid = conn.execute("INSERT INTO projects(name,description,color,deadline) VALUES(?,?,?,?)", (name, desc, color, deadline)).lastrowid
        for pos, (title, tdesc, status, priority, who, due) in enumerate(tasks):
            tid = conn.execute(
                "INSERT INTO tasks(project_id,title,description,status,priority,assignee,due,position) VALUES(?,?,?,?,?,?,?,?)",
                (pid, title, tdesc, status, priority, who, due, pos)).lastrowid
            for author, body in comments.get(title, []):
                conn.execute("INSERT INTO comments(task_id,author,body) VALUES(?,?,?)", (tid, author, body))
        conn.execute("INSERT INTO activities(action,details) VALUES(?,?)", ("Project created", f'Created project "{name}" with {len(tasks)} sample tasks'))
        added += 1
    if added:
        conn.execute("INSERT INTO activities(action,details) VALUES('Sample data loaded',?)", (f"{added} sample project(s) added to your workspace.",))
    return added


def init_db():
    conn = sqlite3.connect(DB)
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS projects(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL, description TEXT DEFAULT '',
            color TEXT DEFAULT '#4f5bff', deadline TEXT DEFAULT '',
            created TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS tasks(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            title TEXT NOT NULL, description TEXT DEFAULT '',
            status TEXT DEFAULT 'todo', priority TEXT DEFAULT 'medium',
            assignee TEXT DEFAULT '', due TEXT DEFAULT '',
            position INTEGER DEFAULT 0,
            created TEXT DEFAULT CURRENT_TIMESTAMP,
            updated TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS comments(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
            author TEXT NOT NULL DEFAULT 'You',
            body TEXT NOT NULL,
            created TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS activities(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            action TEXT NOT NULL,
            details TEXT NOT NULL,
            created TEXT DEFAULT CURRENT_TIMESTAMP);
    """)
    # Safe migrations for databases created by earlier versions.
    task_columns = {r[1] for r in conn.execute("PRAGMA table_info(tasks)")}
    if "updated" not in task_columns:
        conn.execute("ALTER TABLE tasks ADD COLUMN updated TEXT DEFAULT ''")
        conn.execute("UPDATE tasks SET updated=CURRENT_TIMESTAMP WHERE updated=''")
    if "created" not in {r[1] for r in conn.execute("PRAGMA table_info(projects)")}:
        conn.execute("ALTER TABLE projects ADD COLUMN created TEXT DEFAULT ''")
        conn.execute("UPDATE projects SET created=CURRENT_TIMESTAMP WHERE created=''")

    if conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0] == 0:
        seed_sample(conn)
    conn.commit()
    conn.close()


def rows(sql, *args):
    return [dict(r) for r in db().execute(sql, args).fetchall()]


def clean(body, allowed):
    body = body or {}
    return {k: (body[k].strip() if isinstance(body[k], str) else body[k]) for k in allowed if k in body}


def not_found(table, item_id):
    return db().execute(f"SELECT id FROM {table} WHERE id=?", (item_id,)).fetchone() is None


@app.route("/")
def index():
    """Dashboard-styled public overview with live sample workspace metrics."""
    stats = {
        "projects": db().execute("SELECT COUNT(*) FROM projects").fetchone()[0],
        "tasks": db().execute("SELECT COUNT(*) FROM tasks").fetchone()[0],
        "progress": db().execute("SELECT COUNT(*) FROM tasks WHERE status='progress'").fetchone()[0],
        "done": db().execute("SELECT COUNT(*) FROM tasks WHERE status='done'").fetchone()[0],
        "review": db().execute("SELECT COUNT(*) FROM tasks WHERE status='review'").fetchone()[0],
    }
    recent_projects = rows("SELECT p.*, COUNT(t.id) AS task_count FROM projects p LEFT JOIN tasks t ON t.project_id=p.id GROUP BY p.id ORDER BY p.id DESC LIMIT 3")
    sample_tasks = []
    for statuses, limit in ((("todo",), 2), (("progress",), 2), (("review", "done"), 2)):
        marks = ",".join("?" * len(statuses))
        sample_tasks += rows(
            f"SELECT t.title, t.status, t.priority, t.due, p.name AS project_name FROM tasks t "
            f"JOIN projects p ON p.id=t.project_id WHERE t.status IN ({marks}) ORDER BY t.id DESC LIMIT {limit}",
            *statuses,
        )
    return render_template(
        "index.html",
        signed_in=bool(session.get("is_admin")),
        stats=stats,
        recent_projects=recent_projects,
        sample_tasks=sample_tasks,
    )


@app.route("/dashboard")
def dashboard_page():
    """Admin workspace (protected by require_admin)."""
    return render_template("dashboard.html", admin_name=session.get("admin_username", "Admin"))


@app.get("/api/data")
def data():
    return jsonify(
        projects=rows("SELECT * FROM projects ORDER BY id DESC"),
        tasks=rows("SELECT * FROM tasks ORDER BY position, id"),
        activities=rows("SELECT * FROM activities ORDER BY id DESC LIMIT 12")
    )


@app.get("/api/activity")
def activity():
    return jsonify(rows("SELECT * FROM activities ORDER BY id DESC LIMIT 100"))


@app.get("/api/tasks/<int:tid>/comments")
def get_comments(tid):
    if not_found("tasks", tid):
        return jsonify(error="Task not found."), 404
    return jsonify(rows("SELECT * FROM comments WHERE task_id=? ORDER BY id DESC", tid))


@app.post("/api/tasks/<int:tid>/comments")
def add_comment(tid):
    if not_found("tasks", tid):
        return jsonify(error="Task not found."), 404
    b = clean(request.get_json(silent=True), ["author", "body"])
    if not b.get("body"):
        return jsonify(error="Write a comment first."), 400
    author = b.get("author") or "You"
    cur = db().execute("INSERT INTO comments(task_id,author,body) VALUES(?,?,?)", (tid, author, b["body"]))
    task = db().execute("SELECT title FROM tasks WHERE id=?", (tid,)).fetchone()
    log_activity("Comment added", f'{author} commented on "{task["title"]}"')
    db().commit()
    return jsonify(rows("SELECT * FROM comments WHERE id=?", cur.lastrowid)[0]), 201


@app.post("/api/sample-data")
def load_sample_data():
    added = seed_sample(db())
    db().commit()
    return jsonify(added=added)


@app.post("/api/reset-demo")
def reset_demo():
    conn = db()
    for table in ("comments", "tasks", "projects", "activities"):
        conn.execute(f"DELETE FROM {table}")
    conn.execute("DELETE FROM sqlite_sequence")
    seed_sample(conn)
    conn.commit()
    return jsonify(ok=True)


@app.get("/api/export/tasks.csv")
def export_tasks():
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Task ID", "Task", "Project", "Assignee", "Status", "Priority", "Due date", "Description"])
    result = db().execute("""
        SELECT t.id,t.title,p.name,t.assignee,t.status,t.priority,t.due,t.description
        FROM tasks t JOIN projects p ON p.id=t.project_id ORDER BY p.name,t.due,t.id
    """)
    writer.writerows(result.fetchall())
    return Response(
        "\ufeff" + output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=workflow_tasks.csv"}
    )


@app.post("/api/projects")
def add_project():
    b = clean(request.get_json(silent=True), ["name", "description", "color", "deadline"])
    if not b.get("name"):
        return jsonify(error="Project name is required."), 400
    color = b.get("color", "#4f5bff")
    if color not in PROJECT_COLORS:
        color = "#4f5bff"
    cur = db().execute(
        "INSERT INTO projects(name,description,color,deadline) VALUES(?,?,?,?)",
        (b["name"], b.get("description", ""), color, b.get("deadline", "")),
    )
    log_activity("Project created", f'Created project "{b["name"]}"')
    db().commit()
    return jsonify(rows("SELECT * FROM projects WHERE id=?", cur.lastrowid)[0]), 201


@app.put("/api/projects/<int:pid>")
def edit_project(pid):
    if not_found("projects", pid):
        return jsonify(error="Project not found."), 404
    b = clean(request.get_json(silent=True), ["name", "description", "color", "deadline"])
    if "name" in b and not b["name"]:
        return jsonify(error="Project name is required."), 400
    if "color" in b and b["color"] not in PROJECT_COLORS:
        return jsonify(error="Choose a valid project color."), 400
    if b:
        sets = ",".join(f"{k}=?" for k in b)
        db().execute(f"UPDATE projects SET {sets} WHERE id=?", (*b.values(), pid))
        log_activity("Project updated", f'Updated project "{b.get("name", "project details")}"')
        db().commit()
    return jsonify(rows("SELECT * FROM projects WHERE id=?", pid)[0])


@app.delete("/api/projects/<int:pid>")
def del_project(pid):
    if not_found("projects", pid):
        return jsonify(error="Project not found."), 404
    name = db().execute("SELECT name FROM projects WHERE id=?", (pid,)).fetchone()["name"]
    db().execute("DELETE FROM projects WHERE id=?", (pid,))
    log_activity("Project deleted", f'Deleted project "{name}" and its tasks')
    db().commit()
    return jsonify(ok=True)


@app.post("/api/tasks")
def add_task():
    b = clean(request.get_json(silent=True), ["project_id", "title", "description", "status", "priority", "assignee", "due"])
    if not b.get("title") or not b.get("project_id"):
        return jsonify(error="Task title and project are required."), 400
    if not_found("projects", b["project_id"]):
        return jsonify(error="Select a valid project."), 400
    if b.get("status", "todo") not in STATUSES or b.get("priority", "medium") not in PRIORITIES:
        return jsonify(error="Invalid task status or priority."), 400
    cur = db().execute(
        "INSERT INTO tasks(project_id,title,description,status,priority,assignee,due) VALUES(?,?,?,?,?,?,?)",
        (b["project_id"], b["title"], b.get("description", ""), b.get("status", "todo"), b.get("priority", "medium"), b.get("assignee", ""), b.get("due", "")),
    )
    log_activity("Task created", f'Created task "{b["title"]}"')
    db().commit()
    return jsonify(rows("SELECT * FROM tasks WHERE id=?", cur.lastrowid)[0]), 201


@app.put("/api/tasks/<int:tid>")
def edit_task(tid):
    if not_found("tasks", tid):
        return jsonify(error="Task not found."), 404
    b = clean(request.get_json(silent=True), ["project_id", "title", "description", "status", "priority", "assignee", "due"])
    if "project_id" in b and not_found("projects", b["project_id"]):
        return jsonify(error="Select a valid project."), 400
    if "status" in b and b["status"] not in STATUSES:
        return jsonify(error="Invalid task status."), 400
    if "priority" in b and b["priority"] not in PRIORITIES:
        return jsonify(error="Invalid task priority."), 400
    if "title" in b and not b["title"]:
        return jsonify(error="Task title is required."), 400
    old = db().execute("SELECT title,status FROM tasks WHERE id=?", (tid,)).fetchone()
    if b:
        sets = ",".join(f"{k}=?" for k in b)
        db().execute(f"UPDATE tasks SET {sets}, updated=CURRENT_TIMESTAMP WHERE id=?", (*b.values(), tid))
        if b.get("status") and b["status"] != old["status"]:
            log_activity("Task status changed", f'"{old["title"]}" moved to {b["status"]}')
        else:
            log_activity("Task updated", f'Updated task "{b.get("title", old["title"])}"')
        db().commit()
    return jsonify(rows("SELECT * FROM tasks WHERE id=?", tid)[0])


@app.delete("/api/tasks/<int:tid>")
def del_task(tid):
    if not_found("tasks", tid):
        return jsonify(error="Task not found."), 404
    title = db().execute("SELECT title FROM tasks WHERE id=?", (tid,)).fetchone()["title"]
    db().execute("DELETE FROM tasks WHERE id=?", (tid,))
    log_activity("Task deleted", f'Deleted task "{title}"')
    db().commit()
    return jsonify(ok=True)


init_db()

if __name__ == "__main__":
    app.run(debug=os.environ.get("FLASK_DEBUG", "0") == "1", port=5000)
