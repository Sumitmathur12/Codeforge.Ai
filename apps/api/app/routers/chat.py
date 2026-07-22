from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, text
from app.db.session import get_db
from app.db.models import Course, ChatMessage, DocumentChunk, Lesson, Document
from app.core.security import get_current_user
from app.llm.provider import get_llm_provider
from app.services.pdf_processor import PDFProcessor
from pydantic import BaseModel
import uuid
import json
import asyncio
import numpy as np
from typing import List, Dict, Optional

router = APIRouter(prefix="/chat", tags=["chat"])

class ChatRequest(BaseModel):
    message: str
    lesson_id: Optional[uuid.UUID] = None

@router.get("/{course_id}/history")
async def get_chat_history(
    course_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    try:
        cid = uuid.UUID(course_id)
    except Exception:
        cid = course_id
        
    # Verify course access
    course_stmt = select(Course).where(Course.id == cid)
    result = await db.execute(course_stmt)
    course = result.scalar_one_or_none()
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found."
        )
        
    stmt = (
        select(ChatMessage)
        .where(ChatMessage.course_id == cid)
        .order_by(ChatMessage.created_at.asc())
    )
    messages = (await db.execute(stmt)).scalars().all()
    
    return [
        {
            "id": msg.id,
            "role": msg.role,
            "content": msg.content,
            "created_at": msg.created_at
        } for msg in messages
    ]

@router.post("/{course_id}/stream")
async def chat_stream(
    course_id: str,
    payload: ChatRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    user_id = uuid.UUID(current_user["id"])
    try:
        cid = uuid.UUID(course_id)
    except Exception:
        cid = course_id
        
    # 1. Verify course access
    course_stmt = select(Course).where(Course.id == cid)
    result = await db.execute(course_stmt)
    course = result.scalar_one_or_none()
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found."
        )
        
    # 2. Perform RAG context retrieval
    context_chunks = []
    try:
        # Fetch query embedding
        query_embeddings = PDFProcessor.generate_embeddings([payload.message])
        if query_embeddings:
            query_vector = np.array(query_embeddings[0])
            
            # Fetch all chunks for this document
            stmt = select(DocumentChunk).where(DocumentChunk.document_id == course.document_id)
            chunks_res = await db.execute(stmt)
            all_chunks = chunks_res.scalars().all()
            
            if all_chunks:
                embeddings_list = []
                valid_chunks = []
                for chunk in all_chunks:
                    if chunk.embedding:
                        embeddings_list.append(chunk.embedding)
                        valid_chunks.append(chunk)
                
                if embeddings_list:
                    embeddings_matrix = np.array(embeddings_list)
                    norms = np.linalg.norm(embeddings_matrix, axis=1, keepdims=True)
                    norms[norms == 0] = 1.0
                    normalized_matrix = embeddings_matrix / norms
                    
                    query_norm = np.linalg.norm(query_vector)
                    normalized_query = query_vector / query_norm if query_norm > 0 else query_vector
                    
                    # Compute cosine similarities for all chunks at once
                    similarities = np.dot(normalized_matrix, normalized_query)
                    
                    # Get top 3 indices
                    top_indices = np.argsort(similarities)[::-1][:3]
                    context_chunks = [valid_chunks[idx].chunk_text for idx in top_indices]
                else:
                    context_chunks = [c.chunk_text for c in all_chunks[:3]]
    except Exception as e:
        print(f"Python semantic search failed: {e}. Falling back to keyword search.")
        
    # Fallback to keyword match if no chunks retrieved yet
    if not context_chunks:
        words = [w for w in payload.message.split() if len(w) > 3]
        if words:
            conditions = " OR ".join([f"chunk_text ILIKE :word_{i}" for i in range(len(words))])
            params = {f"word_{i}": f"%{w}%" for i, w in enumerate(words)}
            params["doc_id"] = course.document_id
            
            query = text(f"""
                SELECT chunk_text FROM document_chunks 
                WHERE document_id = :doc_id AND ({conditions}) 
                LIMIT 3
            """)
            try:
                rag_res = await db.execute(query, params)
                context_chunks = [row[0] for row in rag_res.fetchall()]
            except Exception:
                pass
                
    # Direct backup: Retrieve first 3 chunks of the document
    if not context_chunks:
        backup_stmt = select(DocumentChunk).where(DocumentChunk.document_id == course.document_id).limit(3)
        backup_res = await db.execute(backup_stmt)
        context_chunks = [c.chunk_text for c in backup_res.scalars().all()]
        
    # 3. Retrieve lesson context if lesson_id provided
    lesson_context = ""
    if payload.lesson_id:
        lesson_stmt = select(Lesson).where(Lesson.id == payload.lesson_id)
        lesson = (await db.execute(lesson_stmt)).scalar_one_or_none()
        if lesson:
            lesson_context = f"\nCurrent Lesson User is Reading: '{lesson.title}'\nLesson Summary: {lesson.summary}\nLesson Text: {lesson.content_md[:1000]}"
            
    # 4. Fetch chat history (recent 10 messages)
    history_stmt = (
        select(ChatMessage)
        .where(ChatMessage.course_id == cid)
        .order_by(ChatMessage.created_at.desc())
        .limit(10)
    )
    hist_messages = (await db.execute(history_stmt)).scalars().all()
    # Reverse to restore chronological order
    hist_messages.reverse()
    
    formatted_history = []
    for msg in hist_messages:
        formatted_history.append({"role": msg.role, "content": msg.content})
        
    # 5. Save the user's message to the DB
    user_msg = ChatMessage(
        id=uuid.uuid4(),
        user_id=user_id,
        course_id=cid,
        role="user",
        content=payload.message
    )
    db.add(user_msg)
    await db.commit()
    
    # 6. Build the LLM payload
    system_prompt = (
        "You are 'CourseForge AI Tutor', an interactive, supportive personal learning coach. "
        "Your goal is to answer questions about the course content, explain concepts, "
        "and guide the student through the material. "
        "Use the retrieved document sections and lesson context below to ground your answers in the course facts. "
        "If you do not know the answer, politely state that it's not covered in the course material."
    )
    
    rag_context_str = "\n---\n".join(context_chunks)
    full_user_content = (
        f"STUDENT QUESTION: {payload.message}\n\n"
        f"RELEVANT BOOK SOURCE CONTEXT:\n{rag_context_str}\n\n"
        f"CURRENT LESSON CONTEXT: {lesson_context}"
    )
    
    messages = []
    for h in formatted_history:
        messages.append(h)
    messages.append({"role": "user", "content": full_user_content})
    
    # 7. Generate stream
    llm = get_llm_provider()
    
    async def sse_generator():
        assistant_reply = []
        try:
            # Yield token-by-token responses
            async for token in llm.generate_stream(messages=messages, system_prompt=system_prompt):
                assistant_reply.append(token)
                # SSE Format
                yield f"data: {json.dumps({'token': token})}\n\n"
                await asyncio.sleep(0.01) # Small throttle for fluid rendering
                
            # Yield final completion indicator
            full_reply_text = "".join(assistant_reply)
            
            # Save assistant reply to database using a new session
            from app.db.session import AsyncSessionLocal
            async with AsyncSessionLocal() as save_db:
                assistant_msg = ChatMessage(
                    id=uuid.uuid4(),
                    user_id=user_id,
                    course_id=cid,
                    role="assistant",
                    content=full_reply_text
                )
                save_db.add(assistant_msg)
                await save_db.commit()
                
            yield f"data: {json.dumps({'done': True, 'message_id': str(assistant_msg.id)})}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
            
    return StreamingResponse(sse_generator(), media_type="text/event-stream")
