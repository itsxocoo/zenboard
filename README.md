# ZenBoard

A collaborative, real-time task-management application (Trello-style boards) built
with a Django REST backend and a React frontend. ZenBoard lets teams organise work
in shared workspaces, collaborate in real time over WebSockets, and connects to
several external services (Unsplash, Cloudinary, Google Calendar, Slack, Twilio,
email) for a production-grade feature set.

---

## Table of contents

1. [Architecture overview](#architecture-overview)
2. [Technology stack](#technology-stack)
3. [Core features](#core-features)
4. [External integrations (what each one does)](#external-integrations)
5. [Data model](#data-model)
6. [Roles & permissions](#roles--permissions)
7. [Real-time layer (WebSockets)](#real-time-layer)
8. [Project setup](#project-setup)
9. [Environment variables](#environment-variables)
10. [Management commands](#management-commands)
11. [API summary](#api-summary)

---

## Architecture overview

ZenBoard is split into two independent applications:

```
To-do-list/
├── backend/      Django + DRF + Channels (REST API + WebSockets)
│   ├── backend/  project config (settings, urls, asgi)
│   └── tasks/    the main app (models, views, serializers, services, consumers)
└── frontend/     React + Vite + Tailwind (single-page app)
```

- The **backend** exposes a REST API under `/api/` and a WebSocket endpoint under
  `/ws/`. It runs on an ASGI server (Daphne) so it can serve HTTP and WebSockets
  from the same process.
- The **frontend** is a Vite single-page app that talks to the API with Axios
  (JWT auth via an interceptor) and opens a WebSocket per workspace to receive
  live updates.
- **Authentication** uses JWT (access + refresh) with token rotation and a
  blacklist for logout.

---

## Technology stack

| Layer | Tech |
|---|---|
| Backend framework | Django 6 + Django REST Framework |
| Auth | SimpleJWT (access 30 min / refresh 7 days, rotation + blacklist) |
| Real-time | Django Channels + Daphne (ASGI / WebSockets) |
| Database | SQLite (development) |
| Frontend | React + Vite + Tailwind CSS + react-router |
| Config | python-decouple (`.env` files) |

---

## Core features

- **Authentication:** register, login, JWT refresh, logout (blacklist), and
  password reset by email with a cryptographically-signed token.
- **Workspaces:** multi-tenant. Each workspace has members, roles, lists and tasks.
- **Lists & tasks:** Kanban-style lists (max 10 per workspace, colour-coded) with
  tasks that carry title, notes, priority, due date/time, subtasks (checklist),
  completion state and a cover image.
- **Comments & mentions:** comment on tasks and mention members with `@username`.
- **Attachments:** upload any file type to a task.
- **Calendar & planner views** on the frontend, plus a board view.
- **Real-time sync:** every create/update/delete is broadcast to all members of
  the workspace who are currently connected.

---

## External integrations

These are the third-party services wired into the backend. **The core app runs
without any of them** — each integration only activates when its credentials are
provided, so the app degrades gracefully.

### 1. Unsplash — task cover images
The backend acts as a **secure proxy** to the Unsplash API: the access key never
reaches the browser. The frontend searches photos through
`GET /api/unsplash/search/`, the user picks one, and it is saved on the task as
`cover_image_url` + `cover_image_attribution` (photographer name/link, required by
Unsplash guidelines). A `POST /api/unsplash/track-download/` call is fired on
selection, as the Unsplash API Terms require.
*Files:* `tasks/services/unsplash.py`, `UnsplashSearchView`, `UnsplashTrackDownloadView`.

### 2. Cloudinary — cloud file storage
Task attachments are stored in the cloud instead of the local disk. When
`USE_CLOUDINARY=True`, Django's default storage is switched to Cloudinary, so every
uploaded file goes to the cloud and the API returns a public `https://res.cloudinary.com/...`
URL. Uses raw storage so any file type (PDF, zip, image, etc.) is supported.
*Files:* `backend/settings.py` (STORAGES block), management command
`migrate_attachments_to_cloud` to move pre-existing local files to the cloud.

### 3. Twilio — SMS deadline reminders
Sends a real SMS to a task owner when one of their **high-priority** tasks is due
within the next hour. Users opt in via their profile (`phone_number` +
`sms_notifications_enabled`). A background command finds due tasks and sends the
SMS once (guarded by a `sms_reminder_sent` flag to avoid duplicates).
*Files:* `tasks/services/twilio_service.py`, command `send_due_sms_alerts`,
`Profile` model.

### 4. Slack — channel notifications
Each workspace can store a Slack Incoming Webhook URL. When set, ZenBoard posts to
that channel in two cases: (a) a high-priority task is completed, and (b) a comment
mentions someone. If no webhook is configured, nothing is sent.
*Files:* `send_slack_high_priority_notification`, `send_slack_mention_notification`
in `tasks/views.py`.

### 5. Google Calendar — task → event sync
`POST /api/tasks/<id>/sync-google/` creates a Google Calendar event from a task
(using the task's schedule). Uses the user's stored Google OAuth credentials.
*Files:* `tasks/services/google_calendar.py`, `GoogleCredentials` model.

### 6. Email (Gmail SMTP) — transactional mail
Used for password-reset links and workspace invitation emails. Configured with a
Gmail account + App Password.

---

## Data model

| Model | Purpose |
|---|---|
| `User` | Django's built-in user. |
| `Profile` | 1-to-1 with User: `phone_number`, `sms_notifications_enabled`. |
| `Workspace` | A team space: `name`, `owner`, optional `slack_webhook_url`. |
| `WorkspaceMember` | Links a user to a workspace with a `role`. |
| `BoardList` | A column on the board: `name`, `color`, `position` (max 10/workspace). |
| `Task` | The core item: title, notes, priority, due date/time, subtasks (JSON), cover image, owner. |
| `Comment` | A comment on a task with `mentions` (JSON). |
| `TaskAttachment` | An uploaded file linked to a task. |
| `GoogleCredentials` | Stored OAuth tokens for Google Calendar sync. |

---

## Roles & permissions

Each member of a workspace has one of three roles, enforced on the backend:

| Role | Can do |
|---|---|
| **Admin** | Everything, plus invite/remove members and change roles. |
| **Editor** | Create/edit/delete tasks, lists, comments and attachments. |
| **Viewer** | Read-only. Any write attempt is rejected with `403`. |

The workspace **owner** is always treated as an admin. The frontend reads the
current user's role from the `my_role` field returned on each workspace object to
hide actions a viewer cannot perform.

---

## Real-time layer

The backend uses Django Channels. The frontend connects to
`ws://host/ws/workspaces/<id>/?token=<access_token>` (the JWT is passed in the
query string because browsers can't set custom headers on WebSockets). The
connection is authenticated and authorised against workspace membership.

Every mutation broadcasts an event to the workspace group, which the frontend
applies to its state live:

`task.created` · `task.updated` · `task.deleted` · `list.created` · `list.updated`
· `list.deleted` · `comment.created` · `comment.deleted` · `attachment.created` ·
`attachment.deleted` · `member.joined` · `member.updated` · `member.left`

---

## Project setup

### Prerequisites
- Python 3.11+
- Node.js 18+ and npm

### Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate            # Windows  (source venv/bin/activate on macOS/Linux)
pip install -r requirements.txt
copy .env.example .env           # then edit (at minimum set DJANGO_SECRET_KEY)
python manage.py migrate
python manage.py createsuperuser # optional, for the Django admin
python manage.py runserver       # serves HTTP + WebSockets at http://127.0.0.1:8000/
```

### Frontend

```bash
cd frontend
npm install
copy .env.example .env
npm run dev                      # http://localhost:5173/
```

> **Minimum to run:** only `DJANGO_SECRET_KEY` is required. With the integration
> keys left blank and `USE_CLOUDINARY=False`, the full core app works (auth,
> workspaces, lists, tasks, comments, local attachments, real-time). Each
> integration only switches on when you add its credentials.

---

## Environment variables

See `backend/.env.example` and `frontend/.env.example` for the full list.

| Variable(s) | Enables |
|---|---|
| `DJANGO_SECRET_KEY` | **required** — Django |
| `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD` | password-reset & invite emails |
| `UNSPLASH_ACCESS_KEY` | Unsplash cover search |
| `USE_CLOUDINARY` + `CLOUDINARY_*` | cloud file storage |
| `TWILIO_*` | SMS reminders |

---

## Management commands

```bash
# Send SMS reminders for HIGH-priority tasks due within the next hour
python manage.py send_due_sms_alerts [--dry-run] [--lead-minutes N]

# Move locally-stored attachments to the cloud (after enabling Cloudinary)
python manage.py migrate_attachments_to_cloud [--dry-run] [--delete-local]
```

The SMS command is meant to be scheduled every ~15 minutes (cron on Linux, Task
Scheduler on Windows).

---

## API summary

| Area | Endpoints |
|---|---|
| Auth | `POST /api/register/`, `/api/login/`, `/api/token/refresh/`, `/api/token/blacklist/`, `/api/password-reset/`, `/api/password-reset-confirm/` |
| Profile | `GET/PATCH /api/profile/me/` |
| Workspaces | `CRUD /api/workspaces/`, `/api/workspaces/<id>/members/`, `/api/workspaces/<id>/invite/` |
| Lists | `CRUD /api/lists/?workspace=<id>` |
| Tasks | `CRUD /api/tasks/?workspace=<id>`, `POST /api/tasks/<id>/sync-google/` |
| Comments | `GET/POST /api/tasks/<id>/comments/`, `DELETE .../<cid>/` |
| Attachments | `GET/POST /api/tasks/<id>/attachments/`, `DELETE .../<aid>/` |
| Unsplash | `GET /api/unsplash/search/`, `POST /api/unsplash/track-download/` |
| WebSocket | `ws://host/ws/workspaces/<id>/?token=<access>` |

---

*ZenBoard — built as a full-stack collaborative task platform with real-time sync
and multiple production-grade third-party integrations.*
