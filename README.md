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
1. Create a project at [supabase.com](https://supabase.com).
2. Run the SQL in `supabase/migrations/001_initial_schema.sql` inside the Supabase SQL Editor.
3. Copy your project URL, `anon` key, and `service_role` key.

### 2. Backend (FastAPI)
```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

### 3. Frontend (React + Vite)
```bash
cd frontend
npm install
cp .env.example .env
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
