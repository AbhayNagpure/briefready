# BriefReady

BriefReady turns a client request into a clear project brief, work checklist and follow-up questions. It is being built for CodeAstra India 2026.

## Prerequisites

- Node.js 20 (20.19 or newer), 22 (22.13 or newer), or 24
- npm 10 or 11

## Setup

Run the setup commands from the repository root. The `.env` file belongs at the
repository root, next to `package.json`, rather than inside an application
workspace.

```bash
npm install
cp .env.example .env
```

## Development

Start the React web app and Express API together:

```bash
npm run dev
```

The web app runs at `http://localhost:5173` and the API at `http://localhost:3000`. Verify the API at `GET http://localhost:3000/api/health`.

The web app uses the local API proxy by default. Set `VITE_API_PROXY_TARGET` in
the root `.env` to change its development target, or set
`VITE_API_BASE_URL` when the browser should call a separately hosted API.

## Configuration

All local variables belong in the single `.env` file at the repository root.
Do not create an environment file inside `apps/api` or `apps/web`, and never
commit API keys.

| Variable                   | Purpose                                   | Local default              |
| -------------------------- | ----------------------------------------- | -------------------------- |
| `NODE_ENV`                 | Server runtime mode                       | `development`              |
| `PORT`                     | API listening port                        | `3000`                     |
| `GROQ_API_KEY`             | Primary server-only AI credential         | Optional                   |
| `GROQ_MODEL`               | Primary Groq model                        | `openai/gpt-oss-120b`      |
| `GEMINI_API_KEY`           | Secondary server-only AI credential       | Optional                   |
| `GEMINI_MODEL`             | Secondary Gemini model                    | `gemini-3.5-flash-lite`    |
| `OPENROUTER_ENABLED`       | Enable the final optional provider        | `false`                    |
| `OPENROUTER_API_KEY`       | Optional OpenRouter credential            | Optional                   |
| `OPENROUTER_MODEL`         | Free-only OpenRouter model or router      | `openrouter/free`          |
| `CORS_ALLOWED_ORIGINS`     | Comma-separated, exact frontend origins   | `http://localhost:5173`    |
| `TRUST_PROXY_HOPS`         | Number of trusted reverse-proxy hops      | `0`                        |
| `REQUEST_BODY_LIMIT_BYTES` | Maximum JSON request size                 | `524288`                   |
| `RATE_LIMIT_WINDOW_MS`     | Rate-limit window duration in ms          | `900000`                   |
| `ANALYZE_RATE_LIMIT_MAX`   | Analysis requests per IP and window       | `30`                       |
| `CLARIFY_RATE_LIMIT_MAX`   | Clarification requests per IP and window  | `40`                       |
| `INTERVIEW_RATE_LIMIT_MAX` | Interview step requests per IP and window | `80`                       |
| `NEGOTIATE_RATE_LIMIT_MAX` | Scope negotiation requests per IP/window  | `30`                       |
| `READINESS_RATE_LIMIT_MAX` | Readiness check requests per IP/window    | `30`                       |
| `VITE_API_BASE_URL`        | Public API URL embedded in the web build  | Empty; use the local proxy |
| `VITE_API_PROXY_TARGET`    | Development proxy target                  | `http://localhost:3000`    |

`CORS_ALLOWED_ORIGINS` is required when `NODE_ENV=production`. Each entry must
be an exact `http` or `https` origin, without a path. Keep
`TRUST_PROXY_HOPS=0` unless the deployment's proxy path is known.
At least one AI provider key must be configured. Groq is tried first, followed
by Gemini. OpenRouter is used only when `OPENROUTER_ENABLED=true`, requires its
API key, and accepts only `openrouter/free` or an explicit `:free` model.

### Recommended demo configuration

Each workflow stage enforces its own IP-scoped quota over `RATE_LIMIT_WINDOW_MS`
(`900000` ms / 15 minutes by default). The default limits (`30` analyze, `80`
interview steps, `40` clarification blocker rounds, `30` scope negotiations and
approvals, and `30` readiness checks and approvals) support several consecutive
end-to-end project demonstrations from a single browser while still bounding
abusive bursts.

For live multi-judge evaluation from a shared venue network or consecutive
back-to-back demos, raise the per-window caps explicitly in `.env` (for
example: `RATE_LIMIT_WINDOW_MS=900000`, `ANALYZE_RATE_LIMIT_MAX=60`,
`CLARIFY_RATE_LIMIT_MAX=80`, `INTERVIEW_RATE_LIMIT_MAX=160`,
`NEGOTIATE_RATE_LIMIT_MAX=60`, `READINESS_RATE_LIMIT_MAX=60`) instead of
disabling rate limiting, and keep `TRUST_PROXY_HOPS` matched to the reverse
proxy hop count so client IPs are counted individually.

To optionally verify the Groq connection with synthetic input, configure `GROQ_API_KEY` and run:

```bash
npm run smoke:groq -w @briefready/api
```

The smoke test uses the configured model and consumes a small amount of API quota. It is not part of the automated test suite.

## Quality checks

```bash
npm test
npm run build
npm run lint
npm run format:check
npm run typecheck
```

## Production deployment

Build and start the compiled API locally:

```bash
npm run build -w @briefready/api
npm start -w @briefready/api
```

For a Render web service, use the repository root with:

- Build command: `npm ci --include=dev && npm run build -w @briefready/api`
- Start command: `npm start -w @briefready/api`
- Health check path: `/api/health`

Render supplies `PORT` and `NODE_ENV=production`. Add `GROQ_API_KEY` and
`GEMINI_API_KEY` as secrets, set `CORS_ALLOWED_ORIGINS` to the final Vercel
frontend origin, and set `TRUST_PROXY_HOPS=1` for the direct Render
proxy-to-service setup. If the service is later placed behind another proxy,
update the hop count to match the verified path. Keep OpenRouter disabled
unless a free structured-output model has been verified. Keep the model, body
limit and rate-limit variables explicit if production values should differ
from the defaults.

For the Vercel frontend project, keep the project root at the repository root
so the web build can use the shared API contracts. Configure:

- Framework preset: Vite
- Install command: `npm ci`
- Build command: `npm run build -w @briefready/web`
- Output directory: `apps/web/dist`
- Environment variable: `VITE_API_BASE_URL=https://your-api.onrender.com`

After both services are available, replace the placeholder URLs with their
final HTTPS origins and rebuild the frontend. Provider keys and model settings
must exist only on Render, never in a `VITE_` variable.
