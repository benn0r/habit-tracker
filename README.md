# Habit Tracker

> [!IMPORTANT]
> **This entire repository, including the application, design, tests, documentation, and deployment setup was made with AI.**

A Todoist-powered habit dashboard that turns recurring tasks tagged `habit`
into an honest history of completed and missed periods. Habit Tracker supports
Todoist schedules as well as custom rhythms such as every two days or a target
number of completions per week.

![Habit Tracker on desktop](docs/screenshots/habit-tracker-desktop.jpg)

<p align="center">
  <img src="docs/screenshots/habit-tracker-mobile.jpg" alt="Habit Tracker on an iPhone-sized screen" width="390">
</p>

![Habit details in dark mode](docs/screenshots/habit-tracker-dark.jpg)

![Landing page](docs/screenshots/habit-tracker-home.jpg)

The screenshots show the real application UI with deterministic fantasy data;
no personal or production data is included.

## Features

- Todoist OAuth with read-only `data:read` access
- Automatic discovery of active tasks tagged `habit`
- Exact 90-day all-habits summary dashboard
- Twelve-month detail views with heatmap, monthly trend, and recent history tabs
- Daily, interval, and one-to-six-times-per-week rhythm overrides
- Vacation date ranges with per-habit opt-in tracking and excluded analytics periods
- Completion history imported from Todoist activity
- Per-habit manual completion entries that can be added, removed, and combined with Todoist history
- Persistent users, sessions, habits, overrides, synced completions, and manual entries in SQLite
- MCP server with OAuth, so Claude can read habits and manage missed check-ins and vacations
- 23 languages, chosen from the browser or a menu, with a landing page address per language
- Light and dark theme, following the system
- Mobile navigation and recurrence-aware responsive visualizations
- Deployment build number shown in the application and health response
- Gitea Actions pipeline publishing a Docker image for Coolify

## Run locally

Requires Node.js 22 or newer and a Todoist OAuth application.

```sh
cp .env.example .env
npm install
npm run dev
```

Set the Todoist OAuth redirect URL to:

```text
http://localhost:3000/api/auth/callback
```

Then open <http://localhost:3000>.

## Tests

Run formatting and lint checks before the production build:

```sh
npm run format:check
npm run lint
npm run build
```

Then run unit/type tests and the desktop/mobile end-to-end suite. These two commands can run in parallel after the build:

```sh
npm test
npx playwright install chromium
npm run test:e2e
```

Refresh the README screenshots from the fantasy-data fixture after building:

```sh
npm run build
UPDATE_README_SCREENSHOTS=1 npm run test:e2e -- tests/e2e/readme-screenshots.spec.ts
```

## Environment variables

| Variable                | Required    | Description                                                                                                                                     |
| ----------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_URL`               | Production  | Public base URL, for example `https://habits.example.com`.                                                                                      |
| `TODOIST_CLIENT_ID`     | Yes         | Todoist OAuth application client ID.                                                                                                            |
| `TODOIST_CLIENT_SECRET` | Yes         | Todoist OAuth application client secret.                                                                                                        |
| `AUTH_SECRET`           | Recommended | Legacy JWT verification secret used during session migration. New sessions are stored in SQLite.                                                |
| `CRON_SECRET`           | Recommended | Bearer token protecting scheduled `GET /api/sync` requests.                                                                                     |
| `SQLITE_PATH`           | No          | SQLite file. Defaults to `./data/habit.db` locally and `/data/habit.db` in Docker.                                                              |
| `PLAUSIBLE_SCRIPT`      | No          | ID (`pa-...`) of the Plausible tracking script. Pages load it from `/p/js/` and send views to `/p/api/event`, which the reverse proxy forwards. |
| `PLAUSIBLE_DOMAIN`      | No          | Plausible site domain for MCP tool events.                                                                                                      |
| `PLAUSIBLE_API_URL`     | No          | Plausible base URL reachable from the server; with `PLAUSIBLE_DOMAIN`, sends one event per MCP tool call.                                       |
| `APP_VERSION`           | No          | Deployment identifier. The Gitea pipeline supplies the source commit automatically.                                                             |
| `PORT`                  | No          | HTTP port. Defaults to `3000`.                                                                                                                  |

## Connect Claude (MCP)

The app serves an MCP endpoint at `https://YOUR_DOMAIN/mcp`. In Claude, add a
custom connector with that URL, sign in with Todoist and approve the access. No
client ID or secret is needed; clients register themselves. `APP_URL` must be
the public URL, and `/mcp`, `/oauth/*` and `/.well-known/*` must be reachable
from the internet without another login in front of them.

| Scope          | Access                                                                   |
| -------------- | ------------------------------------------------------------------------ |
| `habits:read`  | Read habits, statistics, missed periods, completions and vacations.      |
| `habits:write` | Add and delete manual check-ins for missed habits, and manage vacations. |

Habit settings and Todoist itself cannot be changed. Days follow the time zone of
the browser that approved the connection; reconnect to change it. Review and
disconnect apps under **Connected apps**.

## Languages

Texts live in `lib/i18n/locales`, with English as the source. The type check
requires every message in every language; a unit test also compares placeholders
and plural forms. To add a language, add its file, register it in
`lib/i18n/index.ts` and add its address to the matcher in `proxy.ts`. API errors
and MCP tools stay in English.

## Docker

Build and run the image with a persistent volume:

```sh
docker build --build-arg APP_VERSION="$(git rev-parse HEAD)" -t habit-tracker .
docker run --rm \
  --env-file .env \
  --mount type=volume,source=habit-tracker-data,target=/data \
  --publish 3000:3000 \
  habit-tracker
```

The SQLite database and its WAL files live under `/data`. Do not deploy without
that persistent mount if logins, synced history, and rhythm overrides must
survive container replacement.

## Coolify deployment

1. Create a **Docker Image** application using:
   `registry.example.com/your-account/habit-tracker:main`.
2. Expose port `3000`.
3. Configure the environment variables listed above.
4. Add native Coolify **Persistent Storage** with destination `/data`.
5. Configure the domain and Todoist callback URL:
   `https://YOUR_DOMAIN/api/auth/callback`.
6. Configure the health check as `GET /api/health` on port `3000`.
7. Keep a single replica because SQLite is a single-writer database.

The production health response includes the short deployment build:

```json
{ "status": "ok", "version": "8484901" }
```

For automatic imports, schedule `GET /api/sync` with:

```text
Authorization: Bearer YOUR_CRON_SECRET
```

### Gitea Container Registry

The Gitea Actions workflow uses four jobs: `build`, parallel `test` and
`test-e2e` jobs, then `publish-image`. The production Next.js build, audit
evidence, and Playwright reports are passed between jobs as commit-scoped
packages. E2E packages retain the HTML and JUnit reports plus a screenshot from
every desktop and mobile test. After both test branches pass, the publication
job performs a fresh Dockerfile build and publishes:

```text
registry.example.com/your-account/habit-tracker
```

Every branch receives a sanitized branch tag, and `main` publishes `:main`.
Add a repository Actions secret named `REGISTRY_TOKEN` containing a Gitea token
with package read/write permission.
The registry host and package owner are derived from the Gitea runtime context.
The workflow embeds `gitea.sha` into the image as its deployment build number.

## Data and privacy

Habit Tracker requests Todoist's read-only `data:read` scope and never modifies
tasks. Todoist access tokens, hashed MCP tokens, application sessions, imported and manual
completions, and rhythm overrides are stored in the local SQLite database.
Protect the persistent volume and back it up like any other credential-bearing
datastore.

Todoist's historical activity availability may depend on the user's Todoist
plan. Manual sync is available in the application; scheduled sync is protected
by `CRON_SECRET`.

With the `PLAUSIBLE_*` settings, page views and MCP tool names are counted in
Plausible, without cookies, habit names or other habit data. The OAuth consent
page is never counted.

## License

[MIT](LICENSE)
