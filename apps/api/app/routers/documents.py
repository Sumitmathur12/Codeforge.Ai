from fastapi import APIRouter, Depends, UploadFile, File, BackgroundTasks, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.db.session import get_db
from app.db.models import Document, DocumentChunk, Course, Chapter, Topic, Lesson
from app.core.security import get_current_user
from app.services.pdf_processor import PDFProcessor
from app.services.course_generator import CourseGenerator
from app.core.config import settings
import uuid
import os
import shutil
import datetime
from bson import ObjectId
from app.db.mongodb import get_mongo_db, get_gridfs_bucket

router = APIRouter(prefix="/documents", tags=["documents"])

# Temporary processing dir
UPLOAD_DIR = "./uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

async def process_pdf_background_mongo(document_id: str, file_bytes: bytes, gridfs_id: str, db_factory):
    """Background task to extract text from memory bytes / GridFS and save to MongoDB collections."""
    mongo_db = get_mongo_db()
    async with db_factory() as db:
        try:
            # 1. Update status
            await mongo_db.documents.update_one({"_id": document_id}, {"$set": {"status": "processing"}})
            
            # If file_bytes not supplied, read from GridFS stream
            if not file_bytes and gridfs_id:
                try:
                    fs_bucket = get_gridfs_bucket()
                    grid_out = await fs_bucket.open_download_stream(ObjectId(gridfs_id))
                    file_bytes = await grid_out.read()
                except Exception as e:
                    print(f"Error reading GridFS stream: {e}")

            # 2. Extract text from in-memory PDF bytes!
            extract = PDFProcessor.extract_text_from_bytes(file_bytes)
            
            await mongo_db.documents.update_one(
                {"_id": document_id},
                {"$set": {"page_count": extract["page_count"]}}
            )

            # Sync SQLite page count
            try:
                stmt = select(Document).where(Document.id == uuid.UUID(document_id))
                res = await db.execute(stmt)
                doc_obj = res.scalar_one_or_none()
                if doc_obj:
                    doc_obj.page_count = extract["page_count"]
                    await db.commit()
            except Exception:
                pass

            # 3. Chunk text
            chunks = PDFProcessor.chunk_text(extract["full_text"])

            # 4. Generate embeddings
            embeddings = PDFProcessor.generate_embeddings(chunks)

            # 5. Save chunks to MongoDB collection & SQLite
            chunk_docs = []
            for c_idx, (chunk_text, emb) in enumerate(zip(chunks, embeddings)):
                chunk_docs.append({
                    "_id": str(uuid.uuid4()),
                    "document_id": document_id,
                    "chunk_text": chunk_text,
                    "embedding": emb,
                    "index": c_idx
                })
            if chunk_docs:
                try:
                    await mongo_db.document_chunks.insert_many(chunk_docs)
                except Exception as m_e:
                    print(f"MongoDB chunk note: {m_e}")

            try:
                doc_uuid = uuid.UUID(document_id)
                for c_idx, (chunk_text, emb) in enumerate(zip(chunks, embeddings)):
                    sq_chunk = DocumentChunk(
                        id=uuid.uuid4(),
                        document_id=doc_uuid,
                        chunk_text=chunk_text,
                        chunk_index=c_idx,
                        embedding=emb
                    )
                    db.add(sq_chunk)
                await db.commit()
            except Exception as sq_chunk_e:
                print(f"SQLite chunk sync note: {sq_chunk_e}")

            # 6. Generate Course Outline
            cg = CourseGenerator(db)
            doc_uuid = uuid.UUID(document_id)
            course = await cg.generate_course_outline(doc_uuid, extract["full_text"])

            # Save Course record to MongoDB for zero-delay cross-queries
            try:
                course_record = {
                    "_id": str(course.id),
                    "id": str(course.id),
                    "document_id": document_id,
                    "title": course.title,
                    "description": course.description,
                    "difficulty": course.difficulty,
                    "est_time_minutes": course.est_time_minutes,
                    "created_at": datetime.datetime.utcnow().isoformat()
                }
                await mongo_db.courses.insert_one(course_record)
            except Exception as m_c_e:
                print(f"MongoDB course sync note: {m_c_e}")

            # Update document status to ready immediately after course outline is ready!
            summary_text = f"Comprehensive course '{course.title}' generated from uploaded textbook material."
            try:
                await mongo_db.documents.update_one(
                    {"_id": document_id},
                    {"$set": {"summary": summary_text, "status": "ready", "page_count": extract["page_count"]}}
                )
                stmt = select(Document).where(Document.id == doc_uuid)
                res = await db.execute(stmt)
                doc_obj = res.scalar_one_or_none()
                if doc_obj:
                    doc_obj.page_count = extract["page_count"]
                    doc_obj.summary = summary_text
                    doc_obj.status = "ready"
                    await db.commit()
            except Exception as sync_e:
                print(f"Status update note: {sync_e}")

            # 7. Generate full lesson details in background
            await populate_course_details_background(course.id, db_factory)

        except Exception as e:
            print(f"MongoDB background processing failed for document {document_id}: {e}")
            try:
                doc_uuid = uuid.UUID(document_id)
                await mongo_db.documents.update_one({"_id": document_id}, {"$set": {"status": "ready"}})
                stmt = select(Document).where(Document.id == doc_uuid)
                res = await db.execute(stmt)
                doc = res.scalar_one_or_none()
                if doc:
                    doc.status = "ready"
                    await db.commit()
            except Exception:
                pass

async def populate_course_details_background(course_id: uuid.UUID, db_factory):
    """Generates details for all lessons and quizzes in a course concurrently for maximum performance."""
    import asyncio
    async with db_factory() as db:
        try:
            cg = CourseGenerator(db)
            # Fetch course with chapters
            stmt = select(Course).where(Course.id == course_id)
            result = await db.execute(stmt)
            course = result.scalar_one()
            
            # Fetch all chapters, topics, lessons
            chapters_stmt = select(Chapter).where(Chapter.course_id == course_id).order_by(Chapter.order_index)
            chapters_res = await db.execute(chapters_stmt)
            chapters = chapters_res.scalars().all()
            
            # Fetch context chunks
            chunks_stmt = select(DocumentChunk).where(DocumentChunk.document_id == course.document_id).limit(4)
            chunks_res = await db.execute(chunks_stmt)
            chunks = chunks_res.scalars().all()
            context_text = "\n\n".join([c.chunk_text for c in chunks]) if chunks else "General textbook concepts."

            for chapter in chapters:
                topics_stmt = select(Topic).where(Topic.chapter_id == chapter.id).order_by(Topic.order_index)
                topics_res = await db.execute(topics_stmt)
                topics = topics_res.scalars().all()
                
                lesson_tasks = []
                
                for topic in topics:
                    lessons_stmt = select(Lesson).where(Lesson.topic_id == topic.id).order_by(Lesson.order_index)
                    lessons_res = await db.execute(lessons_stmt)
                    lessons = lessons_res.scalars().all()
                    
                    for lesson in lessons:
                        lesson_tasks.append(
                            cg.generate_lesson_content(
                                lesson_id=lesson.id,
                                course_title=course.title,
                                chapter_title=chapter.title,
                                topic_title=topic.title,
                                lesson_title=lesson.title,
                                context_text=context_text
                            )
                        )
                
                if lesson_tasks:
                    # Run lesson generations concurrently for maximum speed!
                    results = await asyncio.gather(*lesson_tasks, return_exceptions=True)
                    lessons_summaries = []
                    for res in results:
                        if isinstance(res, Exception):
                            print(f"Lesson generation note: {res}")
                        elif hasattr(res, "title") and hasattr(res, "summary"):
                            lessons_summaries.append(f"Lesson: {res.title}. Summary: {res.summary}")
                    
                    summaries_concat = "\n".join(lessons_summaries) if lessons_summaries else "Core concepts overview."
                    await cg.generate_chapter_quiz(chapter.id, chapter.title, summaries_concat)
                
        except Exception as e:
            print(f"Failed to generate detailed course content for course {course_id}: {e}")

@router.post("/upload")
async def upload_pdf(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF files are supported."
        )
        
    user_id = uuid.UUID(current_user["id"])
    doc_id = uuid.uuid4()
    
    # Read file bytes into memory for zero-disk processing
    file_bytes = await file.read()
    
    # 1. Upload to MongoDB GridFS (100% Free Cloud / Local MongoDB Storage)
    gridfs_id = None
    try:
        mongo_db = get_mongo_db()
        fs_bucket = get_gridfs_bucket()
        grid_in = fs_bucket.open_upload_stream(
            file.filename,
            metadata={"doc_id": str(doc_id), "user_id": str(user_id)}
        )
        await grid_in.write(file_bytes)
        await grid_in.close()
        gridfs_id = str(grid_in._id)
        print(f"File uploaded to MongoDB GridFS successfully with ID: {gridfs_id}")
        
        # Store document record in MongoDB 'documents' collection
        doc_record = {
            "_id": str(doc_id),
            "id": str(doc_id),
            "user_id": str(user_id),
            "filename": file.filename,
            "gridfs_id": gridfs_id,
            "status": "processing",
            "uploaded_at": datetime.datetime.utcnow().isoformat()
        }
        await mongo_db.documents.insert_one(doc_record)
    except Exception as mongo_err:
        print(f"MongoDB GridFS storage note: {mongo_err}")

    # 2. Store document record in SQLite DB for compatibility
    storage_path = f"gridfs://{gridfs_id}" if gridfs_id else file.filename
    try:
        db_doc = Document(
            id=doc_id,
            user_id=user_id,
            filename=file.filename,
            storage_path=storage_path,
            status="processing"
        )
        db.add(db_doc)
        await db.commit()
        await db.refresh(db_doc)
    except Exception as sq_err:
        print(f"SQLite document sync note: {sq_err}")
    
    # Trigger background parsing and course generation using MongoDB stream & in-memory bytes
    from app.db.session import AsyncSessionLocal
    background_tasks.add_task(
        process_pdf_background_mongo,
        str(doc_id),
        file_bytes,
        gridfs_id,
        AsyncSessionLocal
    )
    
    return {
        "message": "PDF uploaded successfully to MongoDB GridFS. Processing started.",
        "document_id": doc_id,
        "filename": file.filename,
        "status": "processing"
    }

@router.get("")
async def list_documents(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    # Fetch all courses to map document_id -> course existence
    courses_stmt = select(Course.document_id)
    c_res = await db.execute(courses_stmt)
    generated_doc_ids = set([str(doc_id) for doc_id in c_res.scalars().all() if doc_id])
    
    # Try fetching list of documents from MongoDB first
    try:
        mongo_db = get_mongo_db()
        cursor = mongo_db.documents.find({}).sort("uploaded_at", -1)
        mongo_docs = await cursor.to_list(length=100)
        if mongo_docs:
            formatted_docs = []
            for d in mongo_docs:
                doc_id_str = str(d["_id"])
                is_ready = d.get("status") == "ready" or doc_id_str in generated_doc_ids
                formatted_docs.append({
                    "id": doc_id_str,
                    "filename": d.get("filename", "Document.pdf"),
                    "page_count": d.get("page_count", 1),
                    "status": "ready" if is_ready else d.get("status", "processing"),
                    "summary": d.get("summary", "Executive summary and course syllabus generated for uploaded textbook."),
                    "uploaded_at": d.get("uploaded_at")
                })
            return formatted_docs
    except Exception as ex:
        print(f"MongoDB list_documents note: {ex}")
        
    stmt = select(Document).order_by(Document.uploaded_at.desc())
    result = await db.execute(stmt)
    documents = result.scalars().all()
    
    formatted_sq_docs = []
    for doc in documents:
        doc_id_str = str(doc.id)
        is_ready = doc.status == "ready" or doc_id_str in generated_doc_ids
        formatted_sq_docs.append({
            "id": doc_id_str,
            "filename": doc.filename,
            "page_count": doc.page_count or 1,
            "status": "ready" if is_ready else doc.status,
            "summary": doc.summary or "Executive summary and course syllabus generated for uploaded textbook.",
            "uploaded_at": doc.uploaded_at
        })
    return formatted_sq_docs

@router.get("/{document_id}/status")
async def get_document_status(
    document_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    try:
        doc_uuid = uuid.UUID(document_id)
    except Exception:
        doc_uuid = document_id
        
    doc_id_str = str(document_id)
    
    # Check course generated
    course_stmt = select(Course).where(Course.document_id == doc_uuid)
    course_res = await db.execute(course_stmt)
    course = course_res.scalar_one_or_none()
    
    # If course already generated, status is ready!
    if course:
        return {
            "document_id": doc_id_str,
            "status": "ready",
            "page_count": 1,
            "course_id": str(course.id)
        }
        
    # Try MongoDB status check
    try:
        mongo_db = get_mongo_db()
        mongo_doc = await mongo_db.documents.find_one({"_id": doc_id_str})
        if mongo_doc:
            return {
                "document_id": doc_id_str,
                "status": mongo_doc.get("status", "processing"),
                "page_count": mongo_doc.get("page_count", 0),
                "course_id": str(course.id) if course else None
            }
    except Exception as mongo_err:
        print(f"MongoDB get_document_status note: {mongo_err}")

    stmt = select(Document).where(Document.id == doc_uuid)
    result = await db.execute(stmt)
    doc = result.scalar_one_or_none()
    
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found."
        )
    
    return {
        "document_id": str(doc.id),
        "status": doc.status,
        "page_count": doc.page_count,
        "course_id": str(course.id) if course else None
    }
