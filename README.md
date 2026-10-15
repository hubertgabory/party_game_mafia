# 🎉 Party App — Mafia & Quiz Game Platform

A lightweight, mobile-friendly web application for playing **Mafia** and organizing **quiz games** with friends. Built with **FastAPI** (backend) and vanilla **JavaScript** (frontend), it features real-time chat via WebSockets, voting systems, role management, and an admin panel.

---

## 📖 Table of Contents

- [Features](#-features)
- [Screenshots](#-screenshots)
- [Architecture](#-architecture)
- [Requirements](#-requirements)
- [Installation](#-installation)
- [Configuration](#-configuration)
- [Running the App](#-running-the-app)
- [Project Structure](#-project-structure)
- [API Reference](#-api-reference)
- [Game Mechanics](#-game-mechanics)
- [Roles](#-roles)
- [Quiz System](#-quiz-system)
- [Admin Panel](#-admin-panel)
- [Mobile Support](#-mobile-support)
- [Security](#-security)
- [Troubleshooting](#-troubleshooting)
- [License](#-license)

---

## ✨ Features

### 💬 Communication
- **Real-time general chat** for all alive players (WebSocket-based)
- **Private Mafia chat** — only accessible to Mafia members and admins
- Persistent message history stored in JSON files
- Auto-scroll, keyboard-aware input, mobile-first design

### 🗳️ Voting System
- **Citizen voting** — all alive players vote to eliminate a suspect
- **Mafia voting** — only Mafia members vote to eliminate a target
- Automatic elimination logic with two conditions:
  - **Majority** — more than 50% of possible votes
  - **Mathematical certainty** — the leader cannot be overtaken even if all remaining votes go to the runner-up
- **Cooldowns** after each elimination (configurable, default: 1 hour)
- Live vote counts and countdown timers

### 🎭 Role Management
- Four roles: `user` (citizen), `mafia`, `dead`, `admin`
- Only admins can change roles
- Dead players cannot chat, vote, or be voted for
- Admins are excluded from voting and elimination

### 📝 Quiz System
- Three independent quizzes with configurable URLs
- Admin can **activate/deactivate** each quiz individually or all at once
- Only active quizzes are clickable for regular users
- Status visible in real time

### 👑 Admin Panel
- View all users with points and roles
- Add/subtract points per user (bulk save)
- Change roles on the fly
- Clear elimination history
- Manage quizzes
- Reset cooldowns

### 📊 Game Status Dashboard
- Live view of alive/dead players
- Recent eliminations (last 3 shown, up to 10 in history)
- Active cooldowns with countdown timers
- Game-over detection (Mafia win / Citizens win / Draw)
- Auto-refresh every 10 seconds

### 📱 Mobile-First UX
- Responsive layout with `100dvh` viewport handling
- Keyboard-aware resizing (chat stays visible when typing)
- Safe-area insets for notched devices (iPhone X+)
- Touch-friendly buttons (min 44×44 px targets)

---

## 🖼️ Screenshots

### Log in Page

<img width="640" height="787" alt="image" src="https://github.com/user-attachments/assets/d403c70c-2857-463f-a74e-43bc9b1cad10" />

### Citizen View

<img width="633" height="792" alt="image" src="https://github.com/user-attachments/assets/a28e42b1-5c2f-456a-bec2-108fb9829889" />

### Mafia View

<img width="637" height="786" alt="image" src="https://github.com/user-attachments/assets/4052086f-4d60-4e6b-87dc-850e1f57a812" />

### Admin View

<img width="627" height="801" alt="image" src="https://github.com/user-attachments/assets/bc6edd41-7b0c-4714-aecb-a5d4d3b52904" />

### Quiz View

<img width="657" height="815" alt="image" src="https://github.com/user-attachments/assets/a5f6ef17-44b5-4930-876a-8dede8a2fdfa" />

### Admin Panel

<img width="627" height="792" alt="image" src="https://github.com/user-attachments/assets/cf5514ed-2dd6-4583-a8e1-eaea51272d12" />

### Status View

<img width="630" height="792" alt="image" src="https://github.com/user-attachments/assets/5fbd7afa-a34a-40a3-80f3-3c9594a8cb7b" />

### Vote View

<img width="627" height="792" alt="image" src="https://github.com/user-attachments/assets/568cd27f-4a1b-4d24-9bc1-9cef4d9df957" />

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────┐
│                     Browser                         │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────┐   │
│  │  index.html  │  │  style.css   │  │ script.js│   │
│  └──────┬───────┘  └──────┬───────┘  └────┬─────┘   │
│         │                 │               │         │
│         └─────────────────┴───────────────┘         │
│                           │                         │
│              HTTP (REST)  │  WebSocket              │
└───────────────────────────┼─────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────┐
│                  FastAPI (main.py)                  │
│  ┌────────────┐  ┌────────────┐  ┌──────────────┐   │
│  │ REST API   │  │ WebSocket  │  │ Vote Monitor │   │
│  │ endpoints  │  │  manager   │  │  (thread)    │   │
│  └─────┬──────┘  └─────┬──────┘  └──────┬───────┘   │
│        │               │                │           │
│        └───────────────┴────────────────┘           │
│                        │                            │
│              JSON file storage (flat files)         │
└─────────────────────────────────────────────────────┘
```

**Storage:** All data is stored in plain JSON files on disk — no external database required. Great for small groups and quick deployments.

---

## 📦 Requirements

- **Python** 3.10 or newer
- **pip** (Python package manager)
- A modern web browser (Chrome, Firefox, Safari, Edge)
- _(Optional)_ A reverse proxy (nginx, Caddy) for HTTPS in production

---

## 🚀 Installation

### 1. Clone the repository

```bash
git clone https://github.com/your-username/party-app.git
cd party-app
```

### 2. Create a virtual environment (recommended)

```bash
python -m venv venv

# Linux / macOS
source venv/bin/activate

# Windows
venv\Scripts\activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Prepare configuration files

Copy the example files and adjust as needed:

```bash
cp .env.example .env
cp names.example.json names.json
cp chat.example.json chat.json
cp mafia_chat.example.json mafia_chat.json
cp votes.example.json votes.json
cp mafia_votes.example.json mafia_votes.json
cp elimination_history.example.json elimination_history.json
cp quiz_config.example.json quiz_config.json
```

### 5. Add a default avatar

Place a file named `default.jpg` in the project root. This image is used as the default avatar for all users.

---

## ⚙️ Configuration

All configuration lives in `.env` (loaded by `config.py`).

| Variable | Default | Description |
|---|---|---|
| `HOST` | `0.0.0.0` | Bind address |
| `PORT` | `8080` | HTTP port |
| `MAX_REQUESTS_PER_MINUTE` | `120` | Rate limit per IP |
| `MAX_USERS` | `35` | Maximum registered accounts |
| `MAFIA_VOTE_COOLDOWN_SECONDS` | `3600` | Mafia vote cooldown after elimination |
| `CITIZEN_VOTE_COOLDOWN_SECONDS` | `3600` | Citizen vote cooldown after elimination |
| `MAX_HISTORY` | `100` | Max elimination history entries |
| `QUIZ1_URL` | `https://example.com/quiz1` | URL for quiz 1 |
| `QUIZ2_URL` | `https://example.com/quiz2` | URL for quiz 2 |
| `QUIZ3_URL` | `https://example.com/quiz3` | URL for quiz 3 |

### Example `.env`

```env
HOST=0.0.0.0
PORT=8080
MAX_REQUESTS_PER_MINUTE=120
MAX_USERS=35
MAFIA_VOTE_COOLDOWN_SECONDS=3600
CITIZEN_VOTE_COOLDOWN_SECONDS=1800
MAX_HISTORY=100
QUIZ1_URL=https://kahoot.it/quiz1
QUIZ2_URL=https://kahoot.it/quiz2
QUIZ3_URL=https://kahoot.it/quiz3
```

---

## ▶️ Running the App

```bash
python main.py
```

Then open your browser at:

```
http://localhost:8080
```

### Production deployment (uvicorn)

```bash
uvicorn main:app --host 0.0.0.0 --port 8080 --workers 1
```

> ⚠️ **Important:** The app uses **in-memory state** (cooldowns, WebSocket connections) and a **background thread** for vote monitoring. Run with **a single worker** (`--workers 1`). To scale horizontally, you'd need to move state to Redis and the monitor to a separate process.

### Behind a reverse proxy

Make sure your proxy forwards WebSocket upgrade headers:

**nginx example:**

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
}
```

---

## 📁 Project Structure

```
party-app/
├── main.py                          # FastAPI app, routes, WebSocket, monitor
├── config.py                        # .env loader and constants
├── requirements.txt                 # Python dependencies
├── .env.example                     # Example environment config
│
├── index.html                       # Single-page UI
├── style.css                        # Styling (mobile-first)
├── script.js                        # Client-side logic
├── default.jpg                      # Default avatar
│
├── names.json                       # User accounts
├── chat.json                        # General chat history
├── mafia_chat.json                  # Mafia chat history
├── votes.json                       # Citizen votes
├── mafia_votes.json                 # Mafia votes
├── elimination_history.json         # Elimination log
├── quiz_config.json                 # Quiz activation state
│
├── names.example.json               # ← Templates
├── chat.example.json
├── mafia_chat.example.json
├── votes.example.json
├── mafia_votes.example.json
├── elimination_history.example.json
├── quiz_config.example.json
└── app.log                          # Runtime log (created on start)
```

---

## 🔌 API Reference

### Users

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/user_name` | List all users |
| `GET` | `/user_name/{name}` | Get single user info |
| `POST` | `/user_name/{name}/password/{password}` | Login or register |
| `DELETE` | `/user_name/{name}` | Delete a user |
| `POST` | `/user_name/{name}/description` | Update profile description |

### Chat

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/chat` | Full chat history |
| `GET` | `/chat/last/{limit}` | Last N messages |
| `POST` | `/user_name/{name}/chat/{msg}` | Send message (HTTP fallback) |
| `DELETE` | `/chat` | Clear chat |
| `WS` | `/ws/chat/{username}` | Live chat WebSocket |

### Mafia Chat

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/mafia_chat` | Full mafia chat history |
| `GET` | `/mafia_chat/last/{limit}` | Last N messages |
| `POST` | `/user_name/{name}/mafia_chat/{msg}` | Send mafia message |
| `DELETE` | `/mafia_chat` | Clear mafia chat |
| `WS` | `/ws/mafia_chat/{username}` | Live mafia chat WebSocket |

### Voting

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/vote/{voter}/{target}` | Cast citizen vote |
| `GET` | `/votes` | Get citizen votes |
| `DELETE` | `/votes` | Reset citizen votes |
| `POST` | `/vote_mafia/{voter}/{target}` | Cast mafia vote |
| `GET` | `/votes_mafia` | Get mafia votes |
| `DELETE` | `/mafia_votes` | Reset mafia votes |

### Game

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/game_status` | Full game state |
| `GET` | `/cooldown/status` | Cooldown timers |
| `POST` | `/cooldown/reset_all` | Reset all cooldowns |
| `GET` | `/elimination_history` | Full elimination log |
| `DELETE` | `/elimination_history` | Clear elimination log |
| `POST` | `/reload_data` | Reload JSON files into memory |

### Quizzes

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/quiz/status` | Quiz activation status |
| `POST` | `/quiz/toggle/{quiz_id}` | Toggle a quiz |
| `POST` | `/quiz/reset_all` | Deactivate all |
| `POST` | `/quiz/activate_all` | Activate all |

### Admin

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/admin/{admin}/check` | Verify admin status |
| `GET` | `/admin/{admin}/users` | List all users (no passwords) |
| `POST` | `/admin/{admin}/points/{target}/add/{amount}` | Add points |
| `POST` | `/admin/{admin}/points/{target}/subtract/{amount}` | Subtract points |
| `POST` | `/admin/{admin}/role/{target}/set/{role}` | Change role |

---

## 🎮 Game Mechanics

### Elimination Logic

After each vote, the backend evaluates whether a player should be eliminated:

1. **Majority rule** — if a candidate has more than 50% of all possible votes → eliminated.
2. **Mathematical certainty** — if the leader's votes exceed the runner-up's votes + remaining votes → eliminated.

If neither condition is met, no one is eliminated and voting continues.

### Cooldowns

After an elimination, the corresponding cooldown starts:

- **Mafia cooldown** — Mafia can't vote again until it expires
- **Citizen cooldown** — Citizens can't vote again until it expires

Default: **1 hour** for both (configurable via `.env`).

### Game Over Conditions

| Condition | Result |
|---|---|
| All Mafia eliminated | 🏆 Citizens win |
| Mafia count ≥ Citizens count | 🏆 Mafia wins |
| Everyone dead | 🤝 Draw |

---

## 🎭 Roles

| Role | Chat | Mafia Chat | Vote | Be Voted | Admin Panel |
|---|---|---|---|---|---|
| `user` (Citizen) | ✅ | ❌ | ✅ | ✅ | ❌ |
| `mafia` | ✅ | ✅ | ✅ | ✅ | ❌ |
| `dead` | ❌ | ❌ | ❌ | ❌ | ❌ |
| `admin` | ✅ | ✅ | ❌ | ❌ | ✅ |

> **Note:** Admins are "invisible" to the game logic — they cannot be voted for and cannot vote. They're typically the game master.

---

## 📝 Quiz System

Three quizzes are available by default, each with:

- **URL** — external link (Kahoot, Google Forms, etc.)
- **Active state** — only active quizzes are clickable for regular users

### Admin workflow

1. Open the **📝 Quizzes** tab.
2. Click **🔓 Activate** on the desired quiz.
3. Players can now click **🚀 Go to quiz**.
4. When done, click **🔒 Deactivate** (or **🔄 Deactivate all**).

Configure quiz URLs in `.env` before first launch, or via the API:

```bash
curl -X POST http://localhost:8080/quiz/update/quiz1/url \
  -H "Content-Type: application/json" \
  -d '{"url": "https://new-url.example.com"}'
```

---

## 👑 Admin Panel

### Becoming an admin

The **first admin must be set manually** — edit `names.json` and change a user's `role` to `"admin"`:

```json
{
  "id": 1,
  "user_name": "game_master",
  "password": "secret",
  "role": "admin",
  ...
}
```

Then restart the server (or call `POST /reload_data`).

### Admin capabilities

- **📊 View all users** — name, role, points
- **➕➖ Add/subtract points** — bulk edit and save in one go
- **🎭 Change roles** — promote citizens to mafia, mark players as dead, etc.
- **🗑️ Clear elimination history** — reset the log
- **📝 Manage quizzes** — activate/deactivate
- **⏱️ Reset cooldowns** — via API (`/cooldown/reset_all`)

> ⚠️ Admins **cannot** change their own role (self-demotion is blocked).

---

## 📱 Mobile Support

The UI is designed with mobile-first principles:

- **Dynamic viewport** — uses `100dvh` to handle mobile browser chrome
- **Keyboard handling** — the layout shrinks gracefully when the soft keyboard appears
- **Safe-area insets** — respects notch and home indicator on modern iPhones
- **Auto-scroll** — messages scroll into view automatically after sending
- **Touch targets** — all interactive elements are at least 44×44 px
- **No zoom on focus** — inputs use `font-size: 16px` to prevent iOS auto-zoom

### Keyboard-aware CSS classes

When an input gains focus, `body.keyboard-open` is added. Combined with `.chat-active` or `.profile-active`, this resizes the `.box` container:

```css
body.keyboard-open.chat-active .box {
    height: 50vh;
    max-height: 50vh;
    margin-top: 5vh;
}
```

---

## 🔒 Security

### What's included

- ✅ **Username validation** — regex `^[a-zA-Z0-9_\-]{3,20}$`
- ✅ **Rate limiting** — max 120 requests/min per IP (configurable)
- ✅ **Role-based access control** — mafia chat, admin panel, voting
- ✅ **Dead players** cannot interact with the game
- ✅ **Admins excluded** from voting and elimination
- ✅ **CORS enabled** for all origins (adjust in production)
- ✅ **TrustedHost middleware** (currently `*` — restrict in production)
- ✅ **Global exception handlers** for graceful error responses

### ⚠️ Important caveats

This app is designed for **small, trusted groups** (up to 35 users). It is **not** production-hardened:

- 🔴 **Passwords are stored in plain text** in `names.json`
- 🔴 **No session tokens** — the client stores the username in `localStorage`
- 🔴 **No HTTPS** by default — deploy behind a reverse proxy with TLS
- 🔴 **Admin endpoints are not authenticated** — anyone who knows an admin's name can call them
- 🔴 **No CSRF protection**
- 🔴 **Rate limiting is per-IP, in-memory** — resets on restart

**For production use, you should add:**
- Password hashing (bcrypt/argon2)
- JWT or session-based authentication
- HTTPS via Let's Encrypt
- Proper CORS and TrustedHost restrictions
- Persistent rate limiting (Redis)

---

## 🐛 Troubleshooting

### Port already in use

```bash
# Change port in .env
PORT=8081
```

### WebSocket won't connect

- Ensure your reverse proxy forwards `Upgrade` and `Connection` headers.
- If using HTTPS, WebSocket should be `wss://` — the client code auto-replaces `http` → `ws`, but you may need `https` → `wss` (adjust `WS_API` in `script.js` if needed).

### JSON file corrupted

The backend auto-creates a `.bak` backup and resets the file if it can't be parsed. Check `app.log` for details.

### Votes not being processed

- The vote monitor runs every **60 seconds** in a background thread.
- Check `app.log` for `[MAFIA]` or `[CITIZENS]` entries.
- Ensure the server was started with `python main.py` (not `uvicorn main:app` directly, which skips `start_monitor()`).

### Can't login — "Maximum users reached"

Increase `MAX_USERS` in `.env` and restart, or delete unused accounts via `DELETE /user_name/{name}`.

### Unicode errors in logs

The app forces UTF-8 on `stdout`/`stderr` at startup. If issues persist on Windows, run:

```bash
chcp 65001
```

---

## 📄 License

This project is provided as-is for educational and personal use.

---

## 🙏 Acknowledgments

- Built with [FastAPI](https://fastapi.tiangolo.com/) and [Uvicorn](https://www.uvicorn.org/)
- Inspired by classic party games like **Mafia** and **Werewolf**
- Emoji icons from Unicode standard

---

**Have fun playing! 🎉🕵️🐱**
