# Contributing to YourSetup

Thanks for your interest in contributing to **YourSetup**!

## Getting Started

1. Fork the repository and clone your fork.
2. Make sure you have **Node.js 22+** installed.
3. Install dependencies for both `server` and `client`:

```bash
cd server && npm ci
cd ../client && npm ci
```

## Running Tests & Builds

Before opening a pull request, please verify that all tests and builds pass:

```bash
# Backend tests & TypeScript build
cd server
npm test
npm run build

# Frontend TypeScript check & Vite build
cd ../client
npm run build
```

## Guidelines

- Never commit `.env`, `livekit.yaml`, SQLite `.db` files, or real server IPs/domains.
- Keep pull requests focused and include tests for new backend behavior.
- Open an issue first if you are planning a large architectural change.
