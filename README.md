# RowZero

RowZero is a full-stack platform for discovering events, booking tickets, and managing events and their teams.

## Features

- **Discover events** by category, city, or date. Event pages show the venue, schedule, and ticket availability.
- **Book tickets** for general admission or choose assigned seats where available. Review a temporary hold (expiry time = 10 minutes) before confirming, then manage the booking under **My tickets**.
- **Manage events** from an organizer account. Create drafts, publish events, configure seating layouts, and invite team members.

## Tech stack and project structure

- `backend/` contains the Django REST API, backed by PostgreSQL with JWT authentication. See [requirements.txt](backend/requirements.txt) for Python dependencies.
- `frontend/` contains the React and TypeScript app, built with Vite. See [INTEGRATION.md](frontend/INTEGRATION.md) for API details.

## Run locally

For the full app, configure PostgreSQL and start Django, then run Vite in a separate terminal. Follow the [local setup guide](frontend/README.md#local-development).

To browse sample events in read-only mode, run these commands from the repository root.

```sh
cd frontend
npm ci
npm run demo
```

Open [localhost:5174](http://localhost:5174).
