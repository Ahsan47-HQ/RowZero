# RowZero frontend

Run the React and TypeScript app with Node.js and npm. This project was tested on Windows with Node 24.12, npm 11.6 and Chrome.

## Local development

Start the existing Django project using its configured Python environment and database. From the workspace root on Windows, use a separate PowerShell terminal.

```powershell
cd E:\Event_mgmt_platform\backend
..\rz_env\Scripts\python.exe manage.py runserver 127.0.0.1:8000
```

If Django is already running, keep that server. In the frontend terminal, install the locked dependencies and start Vite.

```powershell
cd E:\Event_mgmt_platform\frontend
npm.cmd ci
npm.cmd run dev
```

Open the address Vite prints, normally http://localhost:5173. The development server reloads changes as you edit. An empty catalogue is expected when Django has no published events.

## Local settings

The defaults work without an environment file. To override them, copy `.env.example` to `.env.local` in this directory and restart Vite.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Blank | Use the same origin. If needed, supply a public backend origin without a route suffix. |
| `DJANGO_ORIGIN` | `http://127.0.0.1:8000` | Target of the local Vite proxy. |

Keep secrets out of Vite variables. See [INTEGRATION.md](INTEGRATION.md) for endpoints, payloads, timezone handling, availability and session behavior.

## Read-only demo

```powershell
npm.cmd run demo
```

Open http://localhost:5174 to explore sample cards and details without Django. This development mode ignores stored credentials and blocks backend requests. Use the normal development server for accounts and bookings. The production build excludes the sample catalogue.

## Verification

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
```

The Playwright suite starts its own Vite instance on port 5188 and uses isolated browser responses. It requires installed Chrome. For installed Edge, set `$env:PW_CHANNEL = "msedge"` before testing. The responsive tests refresh the main captures in `screenshots/` and other inspection images in the ignored `.qa/` directory.

## Build and preview

```powershell
npm.cmd run build
npm.cmd run preview
```

The build checks TypeScript and writes optimized files to `dist/`. Preview serves those files locally. Rebuild after editing source files to see changes in preview.

## Screenshots

These captures use sample data and the supplied brand artwork. The logo is the original RowZero-04C.svg, with separate lettering and a simplified favicon. Event photos are illustrative crops from the supplied designs.

| Screen | Desktop | Mobile |
| --- | --- | --- |
| Discovery | [1536 px](screenshots/home.png) | [390 px](screenshots/home-mobile.png) |
| Event details | [1536 px](screenshots/details.png) | [390 px](screenshots/details-mobile.png) |
| My tickets | [1536 px](screenshots/tickets.png) | [390 px](screenshots/tickets-mobile.png) |
