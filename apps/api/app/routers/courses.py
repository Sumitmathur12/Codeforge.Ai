from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from app.db.session import get_db
from app.db.models import Course, Chapter, Topic, Lesson, Progress, Document
from app.core.security import get_current_user
from pydantic import BaseModel
import uuid
from typing import List, Optional

router = APIRouter(prefix="/courses", tags=["courses"])

class ProgressUpdateRequest(BaseModel):
    time_spent_seconds: int = 0

@router.get("")
async def list_courses(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    # Fetch all courses with associated document status & filename
    stmt = (
        select(Course, Document.status, Document.filename)
        .join(Document, Course.document_id == Document.id)
        .order_by(Course.created_at.desc())
    )
    result = await db.execute(stmt)
    rows = result.all()
    
    courses_list = []
    for course, doc_status, filename in rows:
        # Calculate completion %
        # 1. Total lessons
        lessons_count_stmt = (
            select(func.count(Lesson.id))
            .join(Topic, Lesson.topic_id == Topic.id)
            .join(Chapter, Topic.chapter_id == Chapter.id)
            .where(Chapter.course_id == course.id)
        )
        total_lessons = (await db.execute(lessons_count_stmt)).scalar() or 0
        
        # 2. Completed lessons
        completed_lessons_stmt = (
            select(func.count(Progress.id))
            .join(Lesson, Progress.lesson_id == Lesson.id)
            .join(Topic, Lesson.topic_id == Topic.id)
            .join(Chapter, Topic.chapter_id == Chapter.id)
            .where(Chapter.course_id == course.id)
        )
        completed_lessons = (await db.execute(completed_lessons_stmt)).scalar() or 0
        
        pct = int((completed_lessons / total_lessons) * 100) if total_lessons > 0 else 0
        
        courses_list.append({
            "id": course.id,
            "title": course.title,
            "description": course.description,
            "difficulty": course.difficulty,
            "est_time_minutes": course.est_time_minutes,
            "created_at": course.created_at,
            "document_filename": filename,
            "completion_percentage": pct,
            "total_lessons": total_lessons,
            "completed_lessons": completed_lessons
        })
        
    return courses_list

@router.get("/resume")
async def resume_learning(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    # Find all courses
    stmt = (
        select(Course.id)
        .join(Document, Course.document_id == Document.id)
        .order_by(Course.created_at.desc())
    )
    result = await db.execute(stmt)
    course_ids = result.scalars().all()
    
    if not course_ids:
        return {"course_id": None, "lesson_id": None}
        
    # Iterate through courses and find the first incomplete lesson
    for cid in course_ids:
        # Get all lessons in order
        lessons_stmt = (
            select(Lesson.id)
            .join(Topic, Lesson.topic_id == Topic.id)
            .join(Chapter, Topic.chapter_id == Chapter.id)
            .where(Chapter.course_id == cid)
            .order_by(Chapter.order_index, Topic.order_index, Lesson.order_index)
        )
        lessons = (await db.execute(lessons_stmt)).scalars().all()
        
        for lid in lessons:
            # Check if progress exists
            prog_stmt = select(Progress).where(Progress.lesson_id == lid)
            prog = (await db.execute(prog_stmt)).scalar_one_or_none()
            if not prog:
                # Return the first incomplete lesson
                return {"course_id": cid, "lesson_id": lid}
                
    # If all lessons in all courses are completed, return the first lesson of the most recent course
    if course_ids:
        cid = course_ids[0]
        lessons_stmt = (
            select(Lesson.id)
            .join(Topic, Lesson.topic_id == Topic.id)
            .join(Chapter, Topic.chapter_id == Chapter.id)
            .where(Chapter.course_id == cid)
            .order_by(Chapter.order_index, Topic.order_index, Lesson.order_index)
            .limit(1)
        )
        lid = (await db.execute(lessons_stmt)).scalar()
        return {"course_id": cid, "lesson_id": lid}
        
    return {"course_id": None, "lesson_id": None}

@router.get("/stats")
async def get_dashboard_stats(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    try:
        from app.db.models import Progress
        time_stmt = select(func.sum(Progress.time_spent_seconds))
        total_study_seconds = (await db.execute(time_stmt)).scalar() or 0
        
        streak_stmt = select(Progress.completed_at).order_by(Progress.completed_at.desc())
        completed_times = (await db.execute(streak_stmt)).scalars().all()
        
        completed_dates = []
        for t in completed_times:
            if t is not None:
                if hasattr(t, "date"):
                    completed_dates.append(t.date())
                elif isinstance(t, str):
                    try:
                        import datetime
                        completed_dates.append(datetime.datetime.fromisoformat(t).date())
                    except Exception:
                        pass

        completed_dates = sorted(list(set(completed_dates)), reverse=True)
        
        import datetime
        streak = 0
        today = datetime.date.today()
        yesterday = today - datetime.timedelta(days=1)
        
        if completed_dates:
            if completed_dates[0] in [today, yesterday]:
                streak = 1
                current_date = completed_dates[0]
                for d in completed_dates[1:]:
                    if (current_date - d).days == 1:
                        streak += 1
                        current_date = d
                    else:
                        break
                        
        return {
            "total_study_seconds": total_study_seconds,
            "streak": streak
        }
    except Exception as e:
        print(f"Error in get_dashboard_stats: {e}")
        return {
            "total_study_seconds": 0,
            "streak": 0
        }

@router.get("/search")
async def search_courses(
    q: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    from app.db.models import Document
    
    stmt = (
        select(Lesson, Topic.title, Chapter.title, Course.title, Course.id)
        .join(Topic, Lesson.topic_id == Topic.id)
        .join(Chapter, Topic.chapter_id == Chapter.id)
        .join(Course, Chapter.course_id == Course.id)
        .join(Document, Course.document_id == Document.id)
        .where(
            Lesson.title.ilike(f"%{q}%") | Lesson.content_md.ilike(f"%{q}%") | Topic.title.ilike(f"%{q}%") | Chapter.title.ilike(f"%{q}%")
        )
        .limit(20)
    )
    
    result = await db.execute(stmt)
    rows = result.all()
    
    search_results = []
    for lesson, topic_title, chapter_title, course_title, course_id in rows:
        search_results.append({
            "type": "lesson",
            "course_id": str(course_id),
            "course_title": course_title,
            "chapter_title": chapter_title,
            "topic_title": topic_title,
            "lesson_id": str(lesson.id),
            "title": lesson.title,
            "snippet": lesson.summary[:120] + "..." if lesson.summary else lesson.content_md[:120] + "..."
        })
        
    return search_results

@router.get("/{course_id}/export")
async def export_course_full(
    course_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    try:
        cid = uuid.UUID(course_id)
    except Exception:
        cid = course_id
        
    stmt = select(Course).where(Course.id == cid)
    result = await db.execute(stmt)
    course = result.scalar_one_or_none()
    
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found."
        )
        
    # Build complete syllabus hierarchy with lesson contents
    chapters_stmt = select(Chapter).where(Chapter.course_id == cid).order_by(Chapter.order_index)
    chapters_res = await db.execute(chapters_stmt)
    chapters = chapters_res.scalars().all()
    
    chapters_data = []
    for chapter in chapters:
        topics_stmt = select(Topic).where(Topic.chapter_id == chapter.id).order_by(Topic.order_index)
        topics_res = await db.execute(topics_stmt)
        topics = topics_res.scalars().all()
        
        topics_data = []
        for topic in topics:
            lessons_stmt = select(Lesson).where(Lesson.topic_id == topic.id).order_by(Lesson.order_index)
            lessons_res = await db.execute(lessons_stmt)
            lessons = lessons_res.scalars().all()
            
            lessons_data = []
            for lesson in lessons:
                lessons_data.append({
                    "id": str(lesson.id),
                    "title": lesson.title,
                    "content_md": lesson.content_md,
                    "key_takeaways": lesson.key_takeaways,
                    "notes": lesson.notes,
                    "examples": lesson.examples,
                    "summary": lesson.summary,
                    "order_index": lesson.order_index
                })
                
            topics_data.append({
                "id": str(topic.id),
                "title": topic.title,
                "order_index": topic.order_index,
                "lessons": lessons_data
            })
            
        chapters_data.append({
            "id": str(chapter.id),
            "title": chapter.title,
            "order_index": chapter.order_index,
            "topics": topics_data
        })
        
    return {
        "id": str(course.id),
        "title": course.title,
        "description": course.description,
        "difficulty": course.difficulty,
        "est_time_minutes": course.est_time_minutes,
        "objectives": course.objectives,
        "prerequisites": course.prerequisites,
        "chapters": chapters_data
    }

@router.get("/{course_id}")
async def get_course_details(
    course_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    try:
        cid = uuid.UUID(course_id)
    except Exception:
        cid = course_id

    stmt = select(Course).where(Course.id == cid)
    result = await db.execute(stmt)
    course = result.scalar_one_or_none()
    
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found."
        )
        
    # Build syllabus hierarchy
    chapters_stmt = select(Chapter).where(Chapter.course_id == cid).order_by(Chapter.order_index)
    chapters_res = await db.execute(chapters_stmt)
    chapters = chapters_res.scalars().all()
    
    chapters_data = []
    for chapter in chapters:
        topics_stmt = select(Topic).where(Topic.chapter_id == chapter.id).order_by(Topic.order_index)
        topics_res = await db.execute(topics_stmt)
        topics = topics_res.scalars().all()
        
        topics_data = []
        for topic in topics:
            lessons_stmt = select(Lesson).where(Lesson.topic_id == topic.id).order_by(Lesson.order_index)
            lessons_res = await db.execute(lessons_stmt)
            lessons = lessons_res.scalars().all()
            
            lessons_data = []
            for lesson in lessons:
                # Check completion
                prog_stmt = select(Progress).where(Progress.lesson_id == lesson.id)
                prog = (await db.execute(prog_stmt)).scalar_one_or_none()
                
                lessons_data.append({
                    "id": lesson.id,
                    "title": lesson.title,
                    "order_index": lesson.order_index,
                    "completed": prog is not None,
                    "completed_at": prog.completed_at if prog else None
                })
                
            topics_data.append({
                "id": topic.id,
                "title": topic.title,
                "order_index": topic.order_index,
                "lessons": lessons_data
            })
            
        # Check if quiz exists for chapter
        from app.db.models import Quiz
        q_stmt = select(Quiz.id).where(Quiz.chapter_id == chapter.id)
        q_id = (await db.execute(q_stmt)).scalar()
        
        chapters_data.append({
            "id": chapter.id,
            "title": chapter.title,
            "order_index": chapter.order_index,
            "topics": topics_data,
            "quiz_id": q_id
        })
        
    return {
        "id": course.id,
        "title": course.title,
        "description": course.description,
        "difficulty": course.difficulty,
        "est_time_minutes": course.est_time_minutes,
        "objectives": course.objectives,
        "prerequisites": course.prerequisites,
        "created_at": course.created_at,
        "chapters": chapters_data
    }

@router.get("/lessons/{lesson_id}")
async def get_lesson(
    lesson_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    try:
        lid = uuid.UUID(lesson_id)
    except Exception:
        lid = lesson_id
        
    # Fetch lesson details
    stmt = select(Lesson).where(Lesson.id == lid)
    result = await db.execute(stmt)
    lesson = result.scalar_one_or_none()
    
    if not lesson:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lesson not found."
        )
        
    # Generate content on-demand if not pre-populated yet
    if lesson.content_md == "*Generating lesson content...*":
        try:
            topic_stmt = select(Topic).where(Topic.id == lesson.topic_id)
            topic = (await db.execute(topic_stmt)).scalar_one()
            chapter_stmt = select(Chapter).where(Chapter.id == topic.chapter_id)
            chapter = (await db.execute(chapter_stmt)).scalar_one()
            course_stmt = select(Course).where(Course.id == chapter.course_id)
            course = (await db.execute(course_stmt)).scalar_one()
            
            from app.db.models import DocumentChunk
            chunks_stmt = select(DocumentChunk).where(DocumentChunk.document_id == course.document_id).limit(4)
            chunks = (await db.execute(chunks_stmt)).scalars().all()
            context_text = "\n\n".join([c.chunk_text for c in chunks])
            
            from app.services.course_generator import CourseGenerator
            cg = CourseGenerator(db)
            lesson = await cg.generate_lesson_content(
                lesson_id=lesson.id,
                course_title=course.title,
                chapter_title=chapter.title,
                topic_title=topic.title,
                lesson_title=lesson.title,
                context_text=context_text
            )
        except Exception as e:
            print(f"On-demand content generation failed: {e}")
        
    # Check completion progress
    prog_stmt = select(Progress).where(Progress.lesson_id == lesson.id)
    prog = (await db.execute(prog_stmt)).scalar_one_or_none()
    
    # Find next/prev lesson links for course reader navigation
    topic_stmt = select(Topic).where(Topic.id == lesson.topic_id)
    topic = (await db.execute(topic_stmt)).scalar_one()
    
    chapter_stmt = select(Chapter).where(Chapter.id == topic.chapter_id)
    chapter = (await db.execute(chapter_stmt)).scalar_one()
    
    course_id = chapter.course_id
    
    # Fetch all lessons in course in order to find prev/next
    ordered_lessons_stmt = (
        select(Lesson.id, Lesson.title)
        .join(Topic, Lesson.topic_id == Topic.id)
        .join(Chapter, Topic.chapter_id == Chapter.id)
        .where(Chapter.course_id == course_id)
        .order_by(Chapter.order_index, Topic.order_index, Lesson.order_index)
    )
    all_lessons = (await db.execute(ordered_lessons_stmt)).all()
    
    prev_lesson = None
    next_lesson = None
    
    for idx, (lid, title) in enumerate(all_lessons):
        if lid == lesson_id:
            if idx > 0:
                prev_lesson = {"id": all_lessons[idx-1][0], "title": all_lessons[idx-1][1]}
            if idx < len(all_lessons) - 1:
                next_lesson = {"id": all_lessons[idx+1][0], "title": all_lessons[idx+1][1]}
            break
            
    # Check if quiz exists for lesson; if not, generate it!
    from app.db.models import Quiz
    q_stmt = select(Quiz).where(Quiz.lesson_id == lesson_id)
    quiz_res = (await db.execute(q_stmt)).scalars().first()
    
    if not quiz_res and lesson.content_md != "*Generating lesson content...*":
        try:
            from app.services.course_generator import CourseGenerator
            cg = CourseGenerator(db)
            quiz_res = await cg.generate_lesson_quiz(lesson.id, lesson.title, lesson.content_md)
        except Exception as e:
            print(f"Failed to generate lesson quiz on-demand: {e}")
            
    quiz_id = quiz_res.id if quiz_res else None

    return {
        "id": lesson.id,
        "topic_id": lesson.topic_id,
        "title": lesson.title,
        "content_md": lesson.content_md,
        "key_takeaways": lesson.key_takeaways,
        "notes": lesson.notes,
        "examples": lesson.examples,
        "summary": lesson.summary,
        "completed": prog is not None,
        "completed_at": prog.completed_at if prog else None,
        "course_id": course_id,
        "prev_lesson": prev_lesson,
        "next_lesson": next_lesson,
        "quiz_id": quiz_id
    }

@router.post("/lessons/{lesson_id}/complete")
async def complete_lesson(
    lesson_id: uuid.UUID,
    payload: ProgressUpdateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    user_id = uuid.UUID(current_user["id"])
    
    # Check if lesson exists
    stmt = select(Lesson).where(Lesson.id == lesson_id)
    result = await db.execute(stmt)
    lesson = result.scalar_one_or_none()
    
    if not lesson:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Lesson not found."
        )
        
    # Check if progress already exists
    prog_stmt = select(Progress).where(and_(Progress.user_id == user_id, Progress.lesson_id == lesson_id))
    prog = (await db.execute(prog_stmt)).scalar_one_or_none()
    
    if prog:
        # Update time spent
        prog.time_spent_seconds += payload.time_spent_seconds
        await db.commit()
        return {"status": "updated", "progress_id": prog.id}
    else:
        # Create new completion progress record
        new_prog = Progress(
            id=uuid.uuid4(),
            user_id=user_id,
            lesson_id=lesson_id,
            time_spent_seconds=payload.time_spent_seconds
        )
        db.add(new_prog)
        await db.commit()
        return {"status": "completed", "progress_id": new_prog.id}

class TranslationRequest(BaseModel):
    language: str

@router.post("/lessons/{lesson_id}/translate")
async def translate_lesson(
    lesson_id: uuid.UUID,
    payload: TranslationRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    stmt = select(Lesson).where(Lesson.id == lesson_id)
    res = await db.execute(stmt)
    lesson = res.scalar_one_or_none()
    
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found.")
        
    from app.llm.provider import get_llm_provider
    llm = get_llm_provider()
    
    prompt = f"""
    Translate the following educational markdown lesson content into '{payload.language}'.
    Maintain all markdown structure, code blocks, bullet points, headers, and spacing exactly.
    Only return the translated markdown text. Do not add any introduction or metadata block.
    
    Lesson Content:
    {lesson.content_md}
    """
    
    system_prompt = "You are a professional technical translator. Only output the translated markdown content."
    
    try:
        translated_text = await llm.generate(prompt=prompt, system_prompt=system_prompt)
        return {"translated_content_md": translated_text}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Translation failed: {str(e)}")
