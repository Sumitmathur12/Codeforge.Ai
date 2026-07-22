# CourseForge AI

CourseForge AI is a full-stack platform that transforms uploaded study PDFs into structured, interactive e-courses. It generates lesson syllabus outlines, chapter quizzes, and populates comprehensive markdown summaries with key takeaways and tutor notes using a Groq-powered LLM. It also features a scoped, context-aware AI Tutor chat companion.

---

## Architecture Diagram

```text
+-----------------------+      HTTPS      +------------------------+
|   Next.js 14 Web UI   | <-------------> |  FastAPI Backend API   |
| (App Router, Zustand, |                 |   (Lifespan startup,   |
|   TanStack Query)     |                 |  BackgroundTasks, SSE) |
+-----------+-----------+                 +-----------+------------+
            |                                         |
     OAuth  |  Email Auth                             | SQL & MongoDB Queries
            v                                         v
+-----------------------+                 +------------------------+
|  Supabase Auth & API  |                 |  Cross-Database Layer  |
| (Session verification)|                 | (SQLite & PostgreSQL)  |
+-----------------------+                 +-----------+------------+
                                                      |
                                                      | Binary Streams & Embeddings
                                                      v
                                          +------------------------+
                                          |  MongoDB Cloud Atlas   |
                                          |   (GridFS PDF Store,   |
                                          |   vector embeddings)   |
                                          +-----------+------------+
                                                      |
                                                      | Llama 3.3 / 3.1
                                                      v
                                          +------------------------+
                                          |        Groq API        |
                                          | (Structured JSON, SSE) |
                                          +------------------------+
```

---

## Repository Structure

```text
courseforge-ai/
├── apps/
│   ├── web/                # Next.js 14 Frontend
│   └── api/                # FastAPI Python Backend
├── README.md               # Setup Guide (this file)
└── DEMO_SCRIPT.md          # Live Presentation Walkthrough
```

---

## Prerequisites

- **Node.js**: v18+ (tested on v22.18.0)
- **Python**: v3.10+ (tested on v3.10.11)
- **Supabase Account**: A PostgreSQL database with active project credentials.
- **Groq API Key**: A free key for Llama model queries.
- **MongoDB Atlas Account**: A free cloud database cluster for PDF storage.

---

## Local Setup & Installation

### 1. Database Configuration
Ensure the **Connection Pooler** is enabled in your Supabase dashboard (**Project Settings > Database > Connection pooling > Enabled**). 

The pooler resolves connections over IPv4, which is necessary if your local ISP does not route direct IPv6 connections.

### 2. Configure Backend (`apps/api`)
Go into the backend folder, create a `.env` file from the example, and check your environment keys:

```bash
cd apps/api
copy .env.example .env
```

Ensure your `.env` contains:
```env
DATABASE_URL=sqlite+aiosqlite:///./courseforge.db
GROQ_API_KEY=your_groq_api_key
SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
PORT=8000
MONGODB_URL=mongodb+srv://<username>:<password>@cluster0.tbbgsva.mongodb.net/?appName=Cluster0
```

Install dependencies:
```bash
pip install -r requirements.txt
```

### 3. Configure Frontend (`apps/web`)
Go to the frontend directory:

```bash
cd ../web
```

Verify your `.env.local` contains:
```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Install frontend modules:
```bash
npm install
```

---

## MongoDB Cloud Atlas Setup (GridFS Storage)

CourseForge AI utilizes **MongoDB GridFS** for zero-disk cloud storage of PDF textbooks, and custom collections for storing text chunks and vector embeddings. 

### Collection Schemas:
* **`fs.files`** / **`fs.chunks`**: Stores raw uploaded PDF binary streams.
* **`documents`**: Metadata and statuses of uploaded files.
* **`document_chunks`**: Segmented text chunks and associated vector embeddings for context-aware RAG search.
* **`courses`**: Course outlines and generated syllabi.

---

## Cloud Deployment Guide

### 1. MongoDB Network Access Setting
To allow your cloud-deployed backend services to access your MongoDB database:
1. Log in to [MongoDB Atlas](https://cloud.mongodb.com/).
2. Navigate to **Security > Network Access**.
3. Click **Add IP Address** -> select **Allow Access From Anywhere** (`0.0.0.0/0`) -> Click **Confirm**.

### 2. Deploy Backend (FastAPI) on Render / Railway
1. Push your code to your GitHub Repository.
2. Link your repository to **Render** or **Railway**.
3. Set the **Root Directory** to `apps/api`.
4. Build command:
   ```bash
   pip install -r requirements.txt
   ```
5. Start command:
   ```bash
   uvicorn app.main:app --host 0.0.0.0 --port $PORT
   ```
6. Add the environment variables from your `apps/api/.env` file.

### 3. Deploy Frontend (Next.js) on Vercel
1. Link your GitHub repository to **Vercel**.
2. Set the **Root Directory** to `apps/web`.
3. Configure the environment variables:
   * `NEXT_PUBLIC_API_URL` (Set this to your deployed FastAPI backend URL, e.g. `https://your-backend.onrender.com`)
   * `NEXT_PUBLIC_SUPABASE_URL`
   * `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Click **Deploy**.

---

## Running the Application Locally

### 1. Run Backend Server
From `apps/api`:
```bash
python -m app.main
```
FastAPI runs on `http://localhost:8000`. On startup, it checks the database and automatically creates all required tables (`documents`, `courses`, `chapters`, `lessons`, `progress`, `chat_messages`, `quizzes`, etc.) under the SQLite schema.

### 2. Run Frontend dev Server
From `apps/web`:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to view the portal.
