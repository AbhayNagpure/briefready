# BriefReady

BriefReady is an AI-powered client requirement clarification tool being built for CodeAstra India 2026. The current workflow turns a client request into an evidence-linked brief, deliverables checklist and clarification questions.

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
