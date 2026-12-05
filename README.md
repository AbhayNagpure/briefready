# BriefReady

BriefReady is an AI-powered client requirement clarification tool being built for CodeAstra India 2026. This repository currently contains the Phase 1 project foundation only.

## Prerequisites

- Node.js 20.19 or newer
- npm 11 or newer

## Setup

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

## Quality checks

```bash
npm test
npm run build
npm run lint
npm run format:check
npm run typecheck
```
