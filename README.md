# TaskFlow — Critical Path Task Scheduler

TaskFlow is a modern personal productivity and task scheduling web application built around **Graph Data Structures and Algorithms (DSA)**, featuring **Critical Path Method (CPM)** analysis, **priority-aware sequential scheduling**, interactive **React Flow** dependency visualization, **Pomodoro focus timer** with break reminders, **Recharts** analytics, **gamified star rewards**, and **multi-user JWT + email-verified authentication**.

---

## Core Architecture

- **Frontend (React + Vite + Tailwind CSS)**:
  - Warm, colorful SaaS dashboard with top pill navigation
  - **React Flow (`@xyflow/react`)** interactive DAG visualization (Critical Path in red, Completed in green, Ready-to-Start status, interactive edge creation/removal, cycle error display)
  - **Pomodoro Focus Timer** with 25-minute deep focus, 5-minute break reminders, chime, and direct task completion
  - **Recharts** analytics (7-day productivity bar chart & priority breakdown pie chart)
- **Backend (Python + FastAPI + SQLAlchemy + SQLite)**:
  - RESTful API with Pydantic validation, SQLite WAL mode, foreign-key cascade enforcement, and PBKDF2-HMAC-SHA256 + HS256 JWT authentication
  - SMTP email verification on signup (`POST /api/auth/register` → `POST /api/auth/verify` → `POST /api/auth/login`)
  - Owner-only aggregate user count endpoint (`GET /api/admin/users-summary`) protected by `ADMIN_EMAIL` (returns ONLY user counts—never credentials or tasks)
- **Pure-Python DSA Engine (`backend/app/services/graph_engine.py` & `scheduler.py`)**:
  - Manual implementations (no NetworkX or graph libraries):
    1. Directed Adjacency List Graph Construction & Validation (`_adj`, `_rev_adj`, separate `_durations`)
    2. Breadth-First Search (BFS) for dependency levels & reachable downstream tasks
    3. 3-State Depth-First Search (DFS) for circular dependency detection with exact cycle paths
    4. Kahn's Algorithm topological sorting (indegree + queue)
    5. Critical Path Method (CPM) via DAG Dynamic Programming (`ES`, `EF`, `LS`, `LF`, `Slack`, tight-edge Critical Path, minimum parallel completion time)
    6. Ready-Task Identification & Dynamic Prerequisite Completion Updates
    7. Binary Min-Heap Priority Queue (`heapq`) ordering by priority, deadline, critical-path membership, slack, and duration
    8. Sequential Priority-Aware Daily Scheduler (non-overlapping single-person time blocks, clearly distinguished from theoretical parallel CPM time)

---

## Setup & Running Locally

### 1. Backend Setup (FastAPI + SQLite)

1. Navigate to `backend/` and install dependencies:
   ```powershell
   cd C:\Users\mepel\.gemini\antigravity\scratch\taskflow-ai\backend
   pip install -r requirements.txt
   ```
2. Configure `backend/.env` (copy from `.env.example`):
   ```env
   JWT_SECRET_KEY=replace_with_a_strong_random_secret
   ADMIN_EMAIL=your_owner_email@gmail.com
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=your_gmail@gmail.com
   SMTP_PASSWORD=your_16_char_app_password
   SMTP_FROM=your_gmail@gmail.com
   ```
   - `ADMIN_EMAIL` ensures **only your verified account** can view aggregate user counts in Settings (`Owner Database Overview`) or `GET /api/admin/users-summary`. No passwords, emails, or tasks of other users are ever exposed.
3. Check user counts directly from terminal anytime (owner CLI):
   ```powershell
   python scripts/user_stats.py
   ```
4. Run backend tests:
   ```powershell
   pytest -v
   ```
5. Start the FastAPI server:
   ```powershell
   uvicorn app.main:app --port 8001
   ```

### 2. Frontend Setup (React + Vite + Tailwind CSS)

```powershell
cd C:\Users\mepel\.gemini\antigravity\scratch\taskflow-ai\frontend
npm install
npm test
npm run build
npm run dev
```

Open **`http://localhost:5173`**.

### 3. Mobile App (PWA) Support

TaskFlow includes full **Progressive Web App (PWA)** support (`manifest.webmanifest`, PNG app icons, service worker `sw.js`, and one-tap **Install App** button):
- **Deploying Online (Recommended for Phone Install)**:
  1. Deploy `backend/` (using `backend/Dockerfile`) to an HTTPS host (e.g., Render, Railway, Fly.io) and set `CORS_ORIGINS` to your frontend HTTPS URL.
  2. Deploy `frontend/` (e.g., Vercel, Netlify, Cloudflare Pages) with `VITE_API_BASE_URL=https://your-backend-url` (see `frontend/.env.example`).
  3. Open your deployed HTTPS URL on your phone:
     - **Android Chrome**: Tap **Install App** (or menu → *Add to Home screen*).
     - **iPhone / iPad Safari**: Tap **Share → Add to Home Screen**.

### 4. Docker Deployment (`docker-compose.yml`)

```powershell
cd C:\Users\mepel\.gemini\antigravity\scratch\taskflow-ai
docker compose up --build
```
