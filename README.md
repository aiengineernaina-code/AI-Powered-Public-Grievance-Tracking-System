# AI-Powered Smart Public Grievance & Resolution Tracking System

## 📌 Project Overview
A full-stack web application designed to simplify public complaint registration, tracking, and resolution using AI-based automation.

## 🎯 Key Features
- User Registration and Login
- Online Complaint Submission
- AI-Based Complaint Classification
- Complaint Priority Detection
- Admin Dashboard
- Department-Wise Complaint Management
- Complaint Status Tracking

## 🛠️ Technologies Used
- **Frontend:** React (Vite + TypeScript), React Router, Supabase JS Client
- **Backend:** FastAPI (Python), Pydantic, Uvicorn
- **Database & Auth:** Supabase (PostgreSQL, Auth, Row Level Security, Storage)
- **AI/ML:** NLP-based Complaint Classification & Priority Detection
- **Tools:** VS Code, Git, GitHub

## 📁 Project Structure
```text
├── frontend/          # React + Vite + TypeScript client
├── backend/           # FastAPI service (API + AI classification)
└── supabase/          # PostgreSQL schema migrations & seed data
```

## 🚀 Quick Start

### 1. Supabase Setup
1. Create a project at [supabase.com](https://supabase.com) with **Postgres (DEFAULT)** and all three **Data access** checkboxes enabled (`Enable Data API`, `Grant API access to new tables automatically`, `Enable RLS on new tables automatically`).
2. Run `supabase/migrations/001_initial_schema.sql` and `supabase/seed.sql` inside the Supabase **SQL Editor**.
3. Under **Authentication → URL Configuration**, set **Site URL** to `http://localhost:5173` and add `http://localhost:5173/reset-password` to **Redirect URLs**.
4. Copy your **Project URL**, `anon` key, and `service_role` key from **Project Settings → API**.

### 2. Backend (FastAPI)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
# Fill in SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in backend/.env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 3. Frontend (React + Vite)
```powershell
cd frontend
npm install
Copy-Item .env.example .env
# Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env
npm run dev
```

## ⚙️ Workflow
1. User registers and submits a complaint.
2. AI analyzes and categorizes the complaint.
3. Admin reviews and assigns the complaint.
4. Department processes the complaint.
5. User tracks the complaint status.

## 🔮 Future Scope
- AI Chatbot Integration
- Multilingual Support
- Email/SMS Notifications
- Advanced Analytics Dashboard

## 👨‍💻 Developer
**Naina Fating**

**Domain:** AI & Full Stack Web Development

**GitHub:** https://github.com/aiengineernaina-code

---
⭐ Developed for Academic and Educational Purposes.
