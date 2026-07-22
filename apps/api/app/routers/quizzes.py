from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from app.db.session import get_db
from app.db.models import Quiz, QuizAttempt, Chapter, Course
from app.core.security import get_current_user
from pydantic import BaseModel
import uuid
from typing import Dict, Any, List

router = APIRouter(prefix="/quizzes", tags=["quizzes"])

class QuizSubmitRequest(BaseModel):
    # Mapping of question ID to user's selected/typed answer
    answers: Dict[str, str]

@router.get("/{quiz_id}")
async def get_quiz(
    quiz_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    stmt = select(Quiz).where(Quiz.id == quiz_id)
    result = await db.execute(stmt)
    quiz = result.scalar_one_or_none()
    
    if not quiz:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Quiz not found."
        )
        
    # Return questions. We strip out correct answers and explanations for cheating protection
    raw_questions = quiz.questions_json
    safe_questions = []
    
    for q in raw_questions:
        safe_q = {
            "id": q.get("id"),
            "type": q.get("type"),
            "question": q.get("question"),
        }
        if "options" in q:
            safe_q["options"] = q.get("options")
        safe_questions.append(safe_q)
        
    return {
        "id": quiz.id,
        "chapter_id": quiz.chapter_id,
        "questions": safe_questions
    }

@router.post("/{quiz_id}/submit")
async def submit_quiz(
    quiz_id: uuid.UUID,
    payload: QuizSubmitRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    user_id = uuid.UUID(current_user["id"])
    
    stmt = select(Quiz).where(Quiz.id == quiz_id)
    result = await db.execute(stmt)
    quiz = result.scalar_one_or_none()
    
    if not quiz:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Quiz not found."
        )
        
    raw_questions = quiz.questions_json
    submitted_answers = payload.answers
    
    correct_count = 0
    total_scorable = 0
    graded_results = []
    
    for q in raw_questions:
        q_id = q.get("id")
        q_type = q.get("type")
        correct_ans = q.get("answer")
        user_ans = submitted_answers.get(q_id, "").strip()
        
        is_correct = False
        # Grading logic
        if q_type in ["mcq", "true_false"]:
            total_scorable += 1
            if user_ans.lower() == correct_ans.lower():
                is_correct = True
                correct_count += 1
        else:
            # Short answer - simple keyword heuristic grading, or count as pass
            total_scorable += 1
            # Check if keywords in the correct answer appear in the user answer
            keywords = [kw.lower() for kw in correct_ans.replace(",", " ").split() if len(kw) > 3]
            match_count = sum(1 for kw in keywords if kw in user_ans.lower())
            # If at least 30% of keywords match, or length is sufficient, we mark as partially/fully correct
            if match_count >= max(1, len(keywords) // 3) or len(user_ans) > 20:
                is_correct = True
                correct_count += 1
                
        graded_results.append({
            "id": q_id,
            "type": q_type,
            "question": q.get("question"),
            "user_answer": user_ans,
            "correct_answer": correct_ans,
            "explanation": q.get("explanation"),
            "correct": is_correct
        })
        
    score_pct = (correct_count / total_scorable * 100.0) if total_scorable > 0 else 100.0
    
    # Save attempt
    attempt = QuizAttempt(
        id=uuid.uuid4(),
        user_id=user_id,
        quiz_id=quiz_id,
        answers_json=submitted_answers,
        score=score_pct
    )
    db.add(attempt)
    await db.commit()
    
    return {
        "attempt_id": attempt.id,
        "score": score_pct,
        "correct_count": correct_count,
        "total_count": total_scorable,
        "results": graded_results
    }

@router.get("/attempts/{attempt_id}")
async def get_attempt(
    attempt_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    user_id = uuid.UUID(current_user["id"])
    
    stmt = select(QuizAttempt).where(and_(QuizAttempt.id == attempt_id, QuizAttempt.user_id == user_id))
    result = await db.execute(stmt)
    attempt = result.scalar_one_or_none()
    
    if not attempt:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Quiz attempt not found."
        )
        
    # Get quiz to show correct answers
    quiz_stmt = select(Quiz).where(Quiz.id == attempt.quiz_id)
    quiz_res = await db.execute(quiz_stmt)
    quiz = quiz_res.scalar_one()
    
    graded_results = []
    for q in quiz.questions_json:
        q_id = q.get("id")
        user_ans = attempt.answers_json.get(q_id, "")
        correct_ans = q.get("answer")
        
        is_correct = False
        if q.get("type") in ["mcq", "true_false"]:
            is_correct = user_ans.lower() == correct_ans.lower()
        else:
            # Re-apply keyword match heuristic for rendering
            keywords = [kw.lower() for kw in correct_ans.replace(",", " ").split() if len(kw) > 3]
            match_count = sum(1 for kw in keywords if kw in user_ans.lower())
            is_correct = match_count >= max(1, len(keywords) // 3) or len(user_ans) > 20

        graded_results.append({
            "id": q_id,
            "type": q.get("type"),
            "question": q.get("question"),
            "user_answer": user_ans,
            "correct_answer": correct_ans,
            "explanation": q.get("explanation"),
            "correct": is_correct
        })
        
    return {
        "id": attempt.id,
        "quiz_id": attempt.quiz_id,
        "score": attempt.score,
        "attempted_at": attempt.attempted_at,
        "results": graded_results
    }

@router.get("/history/all")
async def list_quiz_attempts(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    user_id = uuid.UUID(current_user["id"])
    
    stmt = (
        select(QuizAttempt, Chapter.title, Course.title)
        .join(Quiz, QuizAttempt.quiz_id == Quiz.id)
        .join(Chapter, Quiz.chapter_id == Chapter.id)
        .join(Course, Chapter.course_id == Course.id)
        .where(QuizAttempt.user_id == user_id)
        .order_by(QuizAttempt.attempted_at.desc())
        .limit(10)
    )
    result = await db.execute(stmt)
    rows = result.all()
    
    attempts_data = []
    for attempt, chapter_title, course_title in rows:
        attempts_data.append({
            "id": str(attempt.id),
            "quiz_id": str(attempt.quiz_id),
            "course_title": course_title,
            "chapter_title": chapter_title,
            "score": attempt.score,
            "attempted_at": attempt.attempted_at
        })
        
    return attempts_data

@router.get("/chapters/{chapter_id}/flashcards")
async def get_chapter_flashcards(
    chapter_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    from app.db.models import Flashcard, Chapter
    stmt = select(Flashcard).where(Flashcard.chapter_id == chapter_id)
    res = await db.execute(stmt)
    flashcards = res.scalars().all()
    
    if flashcards:
        return [
            {
                "id": str(f.id),
                "chapter_id": str(f.chapter_id),
                "front": f.front,
                "back": f.back
            } for f in flashcards
        ]
        
    chapter_stmt = select(Chapter).where(Chapter.id == chapter_id)
    chapter_res = await db.execute(chapter_stmt)
    chapter = chapter_res.scalar_one_or_none()
    
    if not chapter:
        raise HTTPException(status_code=404, detail="Chapter not found.")
        
    from app.db.models import Topic, Lesson
    lessons_stmt = (
        select(Lesson.title, Lesson.summary)
        .join(Topic, Lesson.topic_id == Topic.id)
        .where(Topic.chapter_id == chapter_id)
    )
    lessons = (await db.execute(lessons_stmt)).all()
    summaries = "\n".join([f"Lesson: {title}. Summary: {summary}" for title, summary in lessons if summary])
    
    if not summaries:
        summaries = "\n".join([f"Lesson: {title}" for title, summary in lessons])
        
    from app.llm.provider import get_llm_provider
    llm = get_llm_provider()
    
    system_prompt = (
        "You are a study card creator. Create 5 educational flashcards mapping key terms or concepts to their "
        "definition/explanations based on the chapter content. "
        "Format the output strictly as a JSON object with a list of cards containing front and back fields. "
        "Do not include conversational text."
    )
    
    prompt = f"""
    Chapter Title: {chapter.title}
    Lessons content:
    {summaries}
    
    Generate 5 flashcards for this chapter.
    JSON SCHEMA TO OUTPUT:
    {{
        "cards": [
            {{
                "front": "Term or concept name...",
                "back": "Detailed definition and explanation..."
            }}
        ]
    }}
    """
    
    try:
        cards_json = await llm.generate_json(prompt=prompt, system_prompt=system_prompt)
        cards_list = cards_json.get("cards", [])
        
        db_cards = []
        for card in cards_list:
            db_card = Flashcard(
                id=uuid.uuid4(),
                chapter_id=chapter_id,
                front=card.get("front", "Term"),
                back=card.get("back", "Definition")
            )
            db.add(db_card)
            db_cards.append(db_card)
            
        await db.commit()
        return [
            {
                "id": str(f.id),
                "chapter_id": str(f.chapter_id),
                "front": f.front,
                "back": f.back
            } for f in db_cards
        ]
    except Exception as e:
        print(f"Failed to generate flashcards: {e}")
        # Return fallback cards
        return [
            {"id": str(uuid.uuid4()), "chapter_id": str(chapter_id), "front": "Concept Review", "back": "Review your lesson notes and try reloading this section."},
            {"id": str(uuid.uuid4()), "chapter_id": str(chapter_id), "front": "Study Tip", "back": "Active recall helps build stronger memory pathways."}
        ]
