# YourSetup

A lightweight, self-hosted, private Discord-style web app for small friend groups — built with **Node.js, TypeScript, React, SQLite, and LiveKit**.

No bloat, no subscription paywalls for soundboard or screen sharing, and 100% ownership of your messages and voice servers.

---

## Why I Built This

Most chat & voice apps either get heavier every month, lock fun group features behind monthly subscriptions, or store all your private conversations on someone else's servers.

I built **YourSetup** because I wanted a fast, private, invite-only hangout space for a small group of friends (2–12 people) that runs comfortably on a single affordable VPS — with crisp low-latency voice chat, screen sharing, a shared soundboard, Watch Together, a whiteboard, a built-in Games Hub (UNO & Okey 101), table-side cafe treats, and a virtual ledger economy.

---

## Screenshots

### Core Workspace & Activities

| Chat, Polls & Channels | Soundboard (MyInstants & Custom Audio) |
| --- | --- |
| ![Main Chat Workspace](docs/screenshots/01-chat-workspace.png) | ![Soundboard](docs/screenshots/08-soundboard.png) |

| Collaborative Whiteboard | Watch Together (YouTube Queue) |
| --- | --- |
| ![Whiteboard](docs/screenshots/06-whiteboard.png) | ![Watch Together](docs/screenshots/07-watch-together.png) |

### Games Hub, Cafe Treats & Economy

| Games Hub (UNO & Okey 101) | Virtual Economy & Veresiye Ledger |
| --- | --- |
| ![Games Hub](docs/screenshots/02-games-hub.png) | ![Economy & Ledger](docs/screenshots/05-economy-ledger.png) |

| Okey 101 & Table-Side Tea | UNO Table |
| --- | --- |
| ![Okey 101 Table](docs/screenshots/03-okey-101.png) | ![UNO Table](docs/screenshots/04-uno-game.png) |

### Custom Live Themes

| Theme Customizer | Amber & Plum Theme | Emerald Forest Theme |
| --- | --- | --- |
| ![Theme Customizer](docs/screenshots/09-themes-modal.png) | ![Amber & Plum Theme](docs/screenshots/10-alternate-theme.png) | ![Emerald Forest Theme](docs/screenshots/11-emerald-theme.png) |

---

## Features

- **Real-Time Text Channels:** Markdown formatting, code blocks, spoilers, `@mentions`, message editing, pinning, search, emoji reactions, and safe link previews (with SSRF protection).
- **Voice Channels & Screen Sharing:** Powered by self-hosted **LiveKit SFU** with low-latency audio, mic/deafen controls, connection quality indicators, audio device selection, and screen sharing.
- **Direct Messages (DMs):** Private 1-on-1 messaging with unread counters and desktop notifications.
- **Soundboard:** Upload custom audio clips or import directly from MyInstants and play them live in voice channels.
- **Watch Together:** Synchronized YouTube playback queue for the whole group.
- **Collaborative Whiteboard:** Real-time shared drawing canvas.
- **Games Hub (UNO & Okey 101):** Play UNO and Turkish Okey 101 directly inside the app on pixel-art tables with real-time turn sync, smart bots for solo or multiplayer play, tactile drag-and-drop tile rack shifting, and synthesized Bakelite tile & table sound effects.
- **Table-Side Cafe & İkram:** Order and send virtual treats (tea, coffee, snacks) directly to players at UNO and Okey 101 tables, complete with coaster animations and synchronized pouring/stirring/sipping sound effects.
- **Virtual Economy & Veresiye Ledger:** Persistent virtual balances (`₺`), game stakes and payouts, cafe orders, a server leaderboard, and full transaction history stored in SQLite.
- **Polls:** Create and vote on polls right inside text channels.
- **Profiles, Themes & Admin Panel:** Custom display names, avatar colors, statuses, UI themes, invite-code rotation, password resets, and user management.
- **Single-File Database:** Uses built-in SQLite (`node:sqlite`) — zero external database servers to manage.
- **Customizable Branding:** Change the app name shown in the UI and browser tab anytime via `APP_NAME`.

---

## Requirements (Important)

To run **YourSetup** in production for your friends, you will need:

1. **A Linux VPS Server** (e.g., 1–2 vCPU, 2+ GB RAM, Docker & Docker Compose installed).
   > Voice chat and screen sharing use **WebRTC (LiveKit)**, which requires a server with a public IPv4 address and open UDP/TCP ports. Serverless platforms (like Vercel/Netlify) cannot host the LiveKit SFU.
2. **A Domain Name** (with DNS access to create two `A` records):
   - One for the web app (e.g. `chat.yourdomain.com`)
   - One for LiveKit signaling & TURN (e.g. `rtc.yourdomain.com`)
   - **HTTPS is required** by browsers to access microphones and screen sharing (`getUserMedia` / `getDisplayMedia`).

---

## Architecture

```
Browser (React + LiveKit Client)
   ├── HTTPS / WSS (chat.yourdomain.com) ──► Reverse Proxy (Caddy/Nginx) ──► app (Express + Socket.IO + SQLite, :3100)
   └── HTTPS / WSS (rtc.yourdomain.com)  ──► Reverse Proxy (Caddy/Nginx) ──► livekit (SFU, :7880)
   └── WebRTC UDP/TCP + TURN             ──────────────────────────────────► livekit (:7882/udp, :7881/tcp, :3478/udp)
```

---

## Self-Hosting Guide (Docker Compose)

### 1. Clone the repository

```bash
git clone https://github.com/yunusemre-celik/yoursetup.git
cd yoursetup
```

### 2. Point your DNS records to your VPS

Create two DNS `A` records pointing to your VPS public IPv4 address:
- `chat.yourdomain.com` → `YOUR_VPS_IP`
- `rtc.yourdomain.com` → `YOUR_VPS_IP`

### 3. Configure `.env` and `livekit.yaml`

Copy the example templates (both `.env` and `livekit.yaml` are gitignored so your secrets never leak):

```bash
cp .env.example .env
cp livekit.yaml.example livekit.yaml
```

Generate strong random secrets:

```bash
# JWT_SECRET (64 hex chars)
openssl rand -hex 32

# LIVEKIT_API_SECRET (48 hex chars)
openssl rand -hex 24
```

Edit `.env`:
- Set `APP_NAME` to whatever you want your server to be called (default: `YourSetup`).
- Set `JWT_SECRET`, `INVITE_CODE`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`.
- Set `LIVEKIT_PUBLIC_URL=wss://rtc.yourdomain.com`.
- Set `COOKIE_SECURE=true` (required for HTTPS in production).

Edit `livekit.yaml`:
- Replace `YOUR_SERVER_PUBLIC_IP` with your VPS public IPv4 address (or set `use_external_ip: true`).
- Replace `rtc.example.com` with your LiveKit domain (`rtc.yourdomain.com`).

### 4. Open Firewall Ports

Allow HTTPS and LiveKit WebRTC/TURN traffic on your VPS (e.g. with `ufw`):

```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 7881/tcp   # LiveKit ICE/TCP fallback
sudo ufw allow 7882/udp   # LiveKit single-port UDP mux
sudo ufw allow 3478/udp   # TURN/UDP
```

### 5. Set up a Reverse Proxy (Example: Caddy)

By default, the app container binds to `127.0.0.1:3100` and LiveKit listens on `7880`. Example `Caddyfile` (automatic Let's Encrypt HTTPS):

```caddyfile
chat.yourdomain.com {
    reverse_proxy 127.0.0.1:3100
}

rtc.yourdomain.com {
    reverse_proxy 127.0.0.1:7880
}
```

> **Tip:** If your reverse proxy runs in Docker on an external network, create a gitignored `docker-compose.override.yml` to attach the `app` service to your proxy network without modifying the tracked `docker-compose.yml`.

### 6. Start the Stack

```bash
docker compose up -d --build
```

Open `https://chat.yourdomain.com`, click **Register**, and sign up using your `INVITE_CODE`. **The first registered user automatically becomes Admin.**

---

## Environment Variables Reference

| Variable | Default | Description |
| --- | --- | --- |
| `APP_NAME` | `YourSetup` | App title shown in UI, browser tab, and invite rotation prefix |
| `PORT` | `3100` | Internal HTTP port for the Express + Socket.IO server |
| `APP_BIND_HOST` | `127.0.0.1` | Host interface bound by Docker Compose |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS so session cookies are `Secure` |
| `DB_PATH` | `/app/data/app.db` | SQLite database file path inside the container |
| `JWT_SECRET` | *(required)* | Secret key for signing session JWTs |
| `INVITE_CODE` | *(required)* | Initial invite code required for new account registration |
| `LIVEKIT_API_KEY` | *(required)* | API key shared between app and LiveKit server |
| `LIVEKIT_API_SECRET` | *(required)* | API secret shared between app and LiveKit server |
| `LIVEKIT_PUBLIC_URL` | `ws://localhost:7880` | Public WebSocket URL clients connect to (e.g. `wss://rtc.yourdomain.com`) |

---

## Local Development

Requires **Node.js 22+**.

```bash
# 1. Start the backend
cd server
npm ci
npm run dev

# 2. Start the frontend (in another terminal)
cd client
npm ci
npm run dev
```

Run the backend test suite:

```bash
cd server
npm test
```

---

## Tech Stack

- **Backend:** Node.js, TypeScript, Express, Socket.IO, SQLite (`node:sqlite`), `livekit-server-sdk`
- **Frontend:** React 19, Vite, Tailwind CSS v4, Lucide Icons, `livekit-client`, `socket.io-client`
- **Media / SFU:** LiveKit Server (Docker)
- **Testing:** Vitest, Supertest

---

## Contributing

Contributions, bug reports, and feature ideas are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) to get started.

## License

This project is licensed under the [MIT License](LICENSE).
