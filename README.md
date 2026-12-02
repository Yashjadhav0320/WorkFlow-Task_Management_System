# WorkFlow — Admin Project & Task Management

A responsive Flask + SQLite project-management dashboard with a **single administrator sign-in**. There is no public registration and all dashboard pages and API endpoints require an authenticated admin session.

## What's new in this version
- **Index header fixed** – logo, links and buttons now sit on one line at every screen width (a global `nav` style was stacking the links).
- **Dashboard buttons all work** – stat cards, the status chart legend and project rows are clickable shortcuts to a filtered Task board; plus **Load sample data**, **Refresh** and **Reset demo data** buttons.
- **Richer sample data** – 5 projects, 23 tasks, comments and activity history. *Load sample data* only adds projects that are missing, so it never creates duplicates.
- Sidebar footer buttons (Home page / theme) are readable again; theme storage no longer errors when browser storage is blocked.

## Features
- Dashboard-colour public home page with live workspace snapshot, sample metrics and recent projects
- Interactive Kanban preview cards, responsive navigation and working light/dark theme toggle
- Premium administrator sign-in screen with password show/hide
- Admin-only dashboard, protected APIs, sign out and session expiry
- Dashboard metrics, project progress visualisation and task-status chart
- Kanban board with drag-and-drop status updates
- Create, edit and delete projects and tasks
- Task priorities, assignees, due dates and overdue highlighting
- Task discussions/comments and activity timeline
- Reports with completion, overdue and priority summaries
- CSV export for Excel / Google Sheets
- Global task search and project filters
- Light/dark theme, responsive layout and keyboard-friendly controls
- SQLite database auto-creation and safe upgrades for existing databases

## Run on Windows (VS Code terminal)
```powershell
python -m pip install -r requirements.txt
$env:WORKFLOW_ADMIN_USERNAME="admin"
$env:WORKFLOW_ADMIN_PASSWORD="Choose-A-Strong-Password"
$env:WORKFLOW_SECRET_KEY="replace-this-with-a-long-random-secret"
python app.py
```
Open **http://127.0.0.1:5000** for the dashboard-styled home page. The home page shows live SQLite counts and recent project data, plus an interactive sample board preview. Use **Admin sign in** (or go to `/dashboard`) to reach the workspace; unauthenticated visits are redirected to `/admin/login`.

### Default demo login
If environment variables are not set: username `admin`, password `Admin@12345`. **Change these before sharing or deploying.** For deployment, set `WORKFLOW_HTTPS_ONLY=1` behind HTTPS and provide a long random `WORKFLOW_SECRET_KEY`. Do not use Flask's debug server in production.

## Admin access design
- Only one admin account is configured through environment variables.
- No register, member login, or public account creation route exists.
- All `/api/*` endpoints are protected; unauthenticated API calls receive HTTP 401.
- Browser requests are redirected to `/admin/login`; sign out clears the session.
- For public production deployment, add CSRF protection, rate limiting and a password-hash based account store or managed identity provider.

## Database
The app stores data in `workflow.db`: `projects`, `tasks`, `comments` and `activities`. Delete it only if you intentionally want to reset the workspace and restore sample data.

## Demo / temporary data
On the first run, the app automatically creates three sample projects and twelve example tasks in SQLite when the projects table is empty. The home page reads its metric cards and recent project list from this database, so the sample numbers update as you create, edit or delete records in the admin dashboard. This is demonstration data; replace it with your own project records.
