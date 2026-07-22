import json
from typing import Dict, Any, List
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.db.models import Document, Course, Chapter, Topic, Lesson, Quiz
from app.llm.provider import get_llm_provider
import uuid

class CourseGenerator:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.llm = get_llm_provider()

    async def generate_course_outline(self, document_id: uuid.UUID, full_text: str) -> Course:
        """Step 1: Generate the high-level course syllabus (chapters, topics, lessons outline)"""
        # Fetch page count from Document table
        # Import Document inside to avoid circular dependencies
        from app.db.models import Document
        doc_stmt = select(Document.page_count).where(Document.id == document_id)
        page_count = (await self.db.execute(doc_stmt)).scalar() or 1

        # Dynamically scale course size based on PDF pages length
        if page_count > 120:
            num_chapters = "10 to 16 chapters"
            num_topics = "3 to 5 topics"
            num_lessons = "2 to 4 lessons"
        elif page_count > 40:
            num_chapters = "7 to 10 chapters"
            num_topics = "2 to 4 topics"
            num_lessons = "2 to 3 lessons"
        else:
            num_chapters = "4 to 6 chapters"
            num_topics = "2 to 3 topics"
            num_lessons = "1 to 3 lessons"

        # Segment and sample text evenly across the entire document length
        if len(full_text) > 12000:
            segment_len = len(full_text) // 12
            parts = []
            for i in range(12):
                start = i * segment_len
                parts.append(full_text[start:start+1000])
            summary_text = "\n...[next section]...\n".join(parts)
        else:
            summary_text = full_text
        
        system_prompt = (
            "You are an expert curriculum designer. Your goal is to analyze the provided book/text summary "
            "and design a structured, comprehensive e-learning syllabus. "
            "You must output a JSON object exactly matching the schema. "
            "Do not include any conversational text before or after the JSON."
        )
        
        prompt = f"""
        Based on the following text summary, create a structured course syllabus.
        The course must have between {num_chapters}. Each chapter must have {num_topics}, and each topic must have {num_lessons}.
        Keep lesson titles specific and educational.
        
        TEXT SUMMARY:
        {summary_text}
        
        JSON SCHEMA TO OUTPUT:
        {{
            "title": "Course Title",
            "description": "Compelling summary of what the course covers",
            "difficulty": "Beginner | Intermediate | Advanced",
            "est_time_minutes": 120,
            "objectives": ["objective 1", "objective 2"],
            "prerequisites": ["prerequisite 1"],
            "chapters": [
                {{
                    "title": "Chapter 1 Title",
                    "topics": [
                        {{
                            "title": "Topic 1.1 Title",
                            "lessons": [
                                {{
                                    "title": "Lesson 1.1.1 Title"
                                }}
                            ]
                        }}
                    ]
                }}
            ]
        }}
        """
        
        outline_json = await self.llm.generate_json(prompt=prompt, system_prompt=system_prompt)
        
        # Create Course record
        course = Course(
            id=uuid.uuid4(),
            document_id=document_id,
            title=outline_json.get("title", "Untitled Course"),
            description=outline_json.get("description", "Course generated from document."),
            difficulty=outline_json.get("difficulty", "Intermediate"),
            est_time_minutes=outline_json.get("est_time_minutes", 120),
            objectives=outline_json.get("objectives", []),
            prerequisites=outline_json.get("prerequisites", [])
        )
        self.db.add(course)
        
        # Add chapters, topics, lessons
        for c_idx, ch_data in enumerate(outline_json.get("chapters", [])):
            chapter = Chapter(
                id=uuid.uuid4(),
                course_id=course.id,
                title=ch_data.get("title", f"Chapter {c_idx+1}"),
                order_index=c_idx + 1
            )
            self.db.add(chapter)
            
            for t_idx, top_data in enumerate(ch_data.get("topics", [])):
                topic = Topic(
                    id=uuid.uuid4(),
                    chapter_id=chapter.id,
                    title=top_data.get("title", f"Topic {c_idx+1}.{t_idx+1}"),
                    order_index=t_idx + 1
                )
                self.db.add(topic)
                
                for l_idx, les_data in enumerate(top_data.get("lessons", [])):
                    lesson = Lesson(
                        id=uuid.uuid4(),
                        topic_id=topic.id,
                        title=les_data.get("title", f"Lesson {c_idx+1}.{t_idx+1}.{l_idx+1}"),
                        content_md="*Generating lesson content...*",
                        key_takeaways=[],
                        notes="No notes yet.",
                        examples=[],
                        summary="",
                        order_index=l_idx + 1
                    )
                    self.db.add(lesson)
                    
        await self.db.commit()
        await self.db.refresh(course)
        return course

    async def generate_lesson_content(self, lesson_id: uuid.UUID, course_title: str, chapter_title: str, topic_title: str, lesson_title: str, context_text: str) -> Lesson:
        """Step 2: Populate details for a single lesson using context chunks (RAG)"""
        system_prompt = (
            "You are an expert academic tutor. Write a comprehensive, exhaustive e-learning lesson based on the provided source text. "
            "Explain all terms, provide deep context, code examples, and clear definitions. Your explanations should read like "
            "a premium textbook chapter rather than a brief summary. Format the output strictly as a JSON object with fields: "
            "content_md, key_takeaways, notes, examples, and summary. Do not include conversational text before or after the JSON."
        )
        
        prompt = f"""
        Course Title: {course_title}
        Chapter: {chapter_title}
        Topic: {topic_title}
        Lesson: {lesson_title}
        
        Generate the detailed content for this lesson. Use the relevant context below to ensure accuracy and source integration.
        The content_md field should be an extensive, highly comprehensive markdown explanation of 1500-2500 words.
        Include detailed code examples, syntax breakdown tables, step-by-step tutorials, block layout diagrams, and definitions for all technical jargon.
        
        RELEVANT SOURCE CONTEXT:
        {context_text}
        
        JSON SCHEMA TO OUTPUT:
        {{
            "content_md": "Extensive, premium markdown formatted explanation with multiple headers, paragraphs, and tutorials...",
            "key_takeaways": ["takeaway 1 with details", "takeaway 2 with details", "takeaway 3 with details"],
            "notes": "An extensive tutor tip, side-explanation, or developer best practice...",
            "examples": ["detailed real-world scenario or code use-case 1...", "detailed real-world scenario or code use-case 2..."],
            "summary": "Thorough summary explaining what was learned in this lesson."
        }}
        """
        
        content_json = await self.llm.generate_json(prompt=prompt, system_prompt=system_prompt, model="llama-3.3-70b-versatile")
        
        # Fetch the lesson and update it
        stmt = select(Lesson).where(Lesson.id == lesson_id)
        result = await self.db.execute(stmt)
        lesson = result.scalar_one()
        
        lesson.content_md = content_json.get("content_md", "Failed to generate content.")
        lesson.key_takeaways = content_json.get("key_takeaways", [])
        lesson.notes = content_json.get("notes", "")
        lesson.examples = content_json.get("examples", [])
        lesson.summary = content_json.get("summary", "")
        
        await self.db.commit()
        await self.db.refresh(lesson)
        return lesson

    async def generate_chapter_quiz(self, chapter_id: uuid.UUID, chapter_title: str, lessons_summaries: str) -> Quiz:
        """Step 3: Generate a Chapter Quiz with MCQ, True/False, and Short Answer questions"""
        system_prompt = (
            "You are a test designer. Design an interactive quiz based on the chapter content. "
            "Output must be a JSON object containing a list of questions. Do not include markdown wraps or conversation."
        )
        
        prompt = f"""
        Chapter Title: {chapter_title}
        
        Based on the following summaries of the lessons in this chapter, generate a quiz with:
        - 3 Multiple Choice Questions (MCQ) - with 4 options and a correct answer.
        - 2 True/False Questions.
        - 1 Short Answer Question - with a criteria answer.
        
        LESSON CONTENT SUMMARIES:
        {lessons_summaries}
        
        JSON SCHEMA TO OUTPUT:
        {{
            "questions": [
                {{
                    "id": "q1",
                    "type": "mcq",
                    "question": "Question text?",
                    "options": ["Option A", "Option B", "Option C", "Option D"],
                    "answer": "Option A",
                    "explanation": "Explanation of why this option is correct."
                }},
                {{
                    "id": "q4",
                    "type": "true_false",
                    "question": "Statement text?",
                    "answer": "True",
                    "explanation": "Explanation of why the statement is True or False."
                }},
                {{
                    "id": "q6",
                    "type": "short_answer",
                    "question": "Concept testing question?",
                    "answer": "The key concepts, details, or keywords expected in the user's answer.",
                    "explanation": "Full detailed ideal answer and explanation."
                }}
            ]
        }}
        """
        
        quiz_json = await self.llm.generate_json(prompt=prompt, system_prompt=system_prompt)
        
        quiz = Quiz(
            id=uuid.uuid4(),
            chapter_id=chapter_id,
            questions_json=quiz_json.get("questions", [])
        )
        self.db.add(quiz)
        await self.db.commit()
        await self.db.refresh(quiz)
        return quiz

    async def generate_lesson_quiz(self, lesson_id: uuid.UUID, lesson_title: str, lesson_content: str) -> Quiz:
        """Step 4: Generate a Lesson Quiz with 3 Multiple Choice Questions (MCQ)"""
        system_prompt = (
            "You are a test designer. Design an interactive quiz based on the lesson content. "
            "Output must be a JSON object containing a list of questions. Do not include markdown wraps or conversation."
        )
        
        prompt = f"""
        Lesson Title: {lesson_title}
        
        Based on the following content of the lesson, generate a quiz with:
        - 3 Multiple Choice Questions (MCQ) - with 4 options and a correct answer.
        
        LESSON CONTENT:
        {lesson_content}
        
        JSON SCHEMA TO OUTPUT:
        {{
            "questions": [
                {{
                    "id": "q1",
                    "type": "mcq",
                    "question": "Question text?",
                    "options": ["Option A", "Option B", "Option C", "Option D"],
                    "answer": "Option A",
                    "explanation": "Explanation of why this option is correct."
                }},
                {{
                    "id": "q2",
                    "type": "mcq",
                    "question": "Question text?",
                    "options": ["Option A", "Option B", "Option C", "Option D"],
                    "answer": "Option A",
                    "explanation": "Explanation of why this option is correct."
                }},
                {{
                    "id": "q3",
                    "type": "mcq",
                    "question": "Question text?",
                    "options": ["Option A", "Option B", "Option C", "Option D"],
                    "answer": "Option A",
                    "explanation": "Explanation of why this option is correct."
                }}
            ]
        }}
        """
        
        quiz_json = await self.llm.generate_json(prompt=prompt, system_prompt=system_prompt)
        
        quiz = Quiz(
            id=uuid.uuid4(),
            lesson_id=lesson_id,
            questions_json=quiz_json.get("questions", [])
        )
        self.db.add(quiz)
        await self.db.commit()
        await self.db.refresh(quiz)
        return quiz
