from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import auth, documents, courses, quizzes, chat
from app.db.session import engine
from app.db.models import Base
from app.core.config import settings
import uvicorn
from contextlib import asynccontextmanager

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Auto-create database tables
    print("Database initialization checking...")
    try:
        async with engine.begin() as conn:
            # This enables pgvector extension if it exists, before creating tables
            await conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector;"))
            await conn.run_sync(Base.metadata.create_all)
        print("Database tables initialized successfully!")
    except Exception as e:
        # Fallback if vector extension fails (e.g., standard PG without vector)
        # We try to create the tables anyway
        print(f"Warning during extension/table creation: {e}. Trying simple table creation...")
        try:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            print("Database tables initialized successfully (fallback mode)!")
        except Exception as ex:
            print(f"FATAL: Database initialization failed: {ex}")
            
    # Auto-migrate: add lesson_id column to quizzes table if it doesn't exist
    try:
        async with engine.begin() as conn:
            # SQLite supports ALTER TABLE ADD COLUMN
            await conn.execute(text("ALTER TABLE quizzes ADD COLUMN lesson_id CHAR(36);"))
        print("Quizzes table auto-migrated: lesson_id column added.")
    except Exception as ex:
        # Column already exists
        print(f"Migration check: quizzes.lesson_id column already exists or skipped: {ex}")
            
    yield
    # Shutdown: Close database connections
    await engine.dispose()
    print("Database connections closed.")

# Import text dynamically for lifespan raw SQL
from sqlalchemy import text

app = FastAPI(
    title="CourseForge AI API",
    description="Full-stack AI course generator platform backend",
    version="1.0.0",
    lifespan=lifespan
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=".*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(auth.router)
app.include_router(documents.router)
app.include_router(courses.router)
app.include_router(quizzes.router)
app.include_router(chat.router)

@app.get("/")
async def root():
    return {
        "status": "healthy",
        "app": "CourseForge AI API",
        "version": "1.0.0"
    }

if __name__ == "__main__":
    uvicorn.run("app.main:app", host="0.0.0.0", port=settings.PORT, reload=True)
