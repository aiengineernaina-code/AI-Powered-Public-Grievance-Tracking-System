# CivicPulse AI — AI-Powered Smart Public Grievance & Resolution Tracking System

## 📌 Project Overview
A full-stack web application designed to simplify public complaint registration, automated AI categorization, department routing, and real-time resolution tracking for citizens and municipal administrators.

## 🎯 Key Features
- **Citizen & Admin Authentication:** Supabase Auth with registration, login, password reset, role-based access control (`citizen`, `department_staff`, `admin`), and RLS role-escalation protection.
- **Online Complaint Submission & Attachments:** Citizens can submit grievances with location details and file attachments (`.jpg`, `.jpeg`, `.png`, `.webp`, `.pdf`, `.doc`, `.docx`, up to 5 MB via Supabase Storage).
- **AI-Based Complaint Classification & Priority Detection:** Hybrid classification using Gemini/OpenAI (when configured) with an automatic local `scikit-learn` TF-IDF + Calibrated Logistic Regression fallback across 9 civic departments and 4 priority levels (`low`, `medium`, `high`, `critical`).
- **Complaint Status Tracking:** Citizens can track grievances by tracking code (`GRV-YYYYMMDD-XXXXXXXXXXXXXXXX`), view status history, and manage/edit pending complaints.
- **Admin Dashboard & Analytics:** Dedicated admin portal (`/admin`) with live KPIs, status queues (`pending`, `in_progress`, `resolved`, `rejected`), search/filtering, AI classification override, citizen directory, department CRUD, and analytics.
- **Modern Responsive UI:** Light/dark theme toggle, toast notifications, landing page, citizen workspace, and profile management.

## 🛠️ Technologies Used
- **Frontend:** React 18, TypeScript, Vite, React Router, Lucide Icons, Supabase JS Client
- **Backend:** FastAPI (Python), Pydantic v2, Uvicorn, HTTPX
- **Database, Auth & Storage:** Supabase (PostgreSQL, Auth, Row Level Security, Storage)
- **AI/ML:** `scikit-learn` (TF-IDF + Calibrated Logistic Regression) with optional Gemini / OpenAI API integration
- **Tools:** VS Code, Git, GitHub

## 📁 Project Structure
```text
├── frontend/                  # React + Vite + TypeScript client
│   └── src/
│       ├── components/        # AuthLayout, CitizenLayout, PasswordInput
│       ├── context/           # AuthContext, ThemeContext, ToastContext
│       ├── lib/               # API client & Supabase client
│       ├── pages/             # Landing, Auth, Citizen Workspace & Admin Dashboard pages
│       └── types/             # TypeScript interfaces
├── backend/                   # FastAPI service (API + AI classification)
│   ├── app/
│   │   ├── api/routes/        # health, auth, departments, grievances, admin
│   │   ├── core/              # Settings & Supabase dependencies
│   │   ├── schemas/           # Pydantic models
│   │   └── services/          # AI classifier & priority detector
│   ├── scripts/               # create_admin.py CLI for initial admin setup
│   └── tests/                 # unittest suites (admin, ai_classifier, grievances)
└── supabase/
    ├── migrations/            # Database schema, AI metadata, RBAC, and tracking code migrations
    └── seed.sql               # Default civic departments
```

## 🚀 Quick Start

### 1. Supabase Setup
1. Create a project at [supabase.com](https://supabase.com) with **Postgres (DEFAULT)** and all three **Data access** checkboxes enabled (`Enable Data API`, `Grant API access to new tables automatically`, `Enable RLS on new tables automatically`).
2. Run the SQL files in order inside the Supabase **SQL Editor**:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_ai_classification_fields.sql`
   - `supabase/migrations/003_rbac_and_admin_security.sql`
   - `supabase/migrations/004_tracking_code_entropy.sql`
   - `supabase/seed.sql`
3. Under **Authentication → URL Configuration**, set **Site URL** to `http://localhost:5173` and add `http://localhost:5173/reset-password` to **Redirect URLs**.
4. Copy your **Project URL**, `anon` key, and `service_role` key from **Project Settings → API**.

### 2. Backend (FastAPI)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
# Fill in SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in backend/.env
# Optional: set GEMINI_API_KEY or OPENAI_API_KEY (falls back to local scikit-learn classifier if unset)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

#### Provision Initial Admin Account
```powershell
cd backend
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="StrongPassword123!"
$env:ADMIN_FULL_NAME="System Administrator"
.\.venv\Scripts\python.exe scripts/create_admin.py
```

#### Run Backend Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

### 3. Frontend (React + Vite)
```powershell
cd frontend
npm install
Copy-Item .env.example .env
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env
npm run dev
```

### 4. Deployment (Vercel frontend + Render backend)
- Deploy `backend/` as a Render Web Service and use `uvicorn app.main:app --host 0.0.0.0 --port $PORT` as the start command. Configure the backend's Supabase and AI settings in Render environment variables.
- Set Render's `CORS_ORIGINS` to your exact Vercel site origin (for example, `https://your-project.vercel.app`; do not include a trailing slash).
- Deploy `frontend/` on Vercel. Set `VITE_API_BASE_URL` to your Render API URL ending in `/api` (for example, `https://your-service.onrender.com/api`), along with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Vite environment variables are included at build time, so redeploy after changing them.
- While the site is open, the frontend calls the backend `/health` endpoint immediately and every 10 minutes. This best-effort browser ping can wake a sleeping service, but it cannot keep Render awake when nobody has the site open, and background browser timers may be throttled. Use an always-on Render plan if continuous availability is required.

## ⚙️ Workflow
1. Citizen registers or logs in and submits a complaint (with optional file attachment).
2. AI analyzes the complaint text to predict category, department, priority, and summary.
3. Admin logs in at `/login` (**Admin Login** tab), reviews the queue on `/admin`, optionally overrides AI classification, and updates status (`submitted` → `under_review` → `in_progress` → `resolved` / `rejected`). Full admins can also provision new admins at `/admin/register`.
4. Citizen tracks real-time progress via `/grievances` or `/track` using their `GRV-YYYYMMDD-XXXXXXXXXXXXXXXX` tracking code.

## 🔮 Future Scope
- AI Chatbot Integration
- Multilingual Support
- Email/SMS Notifications

## 👨‍💻 Developer
**Naina Fating**

**Domain:** AI & Full Stack Web Development

**GitHub:** https://github.com/aiengineernaina-code

---
⭐ Developed for Academic and Educational Purposes.
