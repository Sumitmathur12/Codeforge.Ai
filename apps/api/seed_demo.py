import asyncio
import uuid
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
from app.db.models import Base, Document, Course, Chapter, Topic, Lesson, Quiz
from app.core.config import settings

# Create async engine for seeding
engine = create_async_engine(settings.DATABASE_URL, echo=True)
AsyncSessionLocal = async_sessionmaker(bind=engine, expire_on_commit=False)

# Seed user UUID (mocked or matches a default)
DEMO_USER_ID = uuid.UUID("00000000-0000-0000-0000-000000000000")

async def seed_data():
    async with AsyncSessionLocal() as db:
        print("Starting Database seeding...")
        
        # Auto-create all tables first if they don't exist
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        print("Database tables initialized.")
        
        # 1. Create a demo document reference
        doc_id = uuid.uuid4()
        demo_doc = Document(
            id=doc_id,
            user_id=DEMO_USER_ID,
            filename="AI_And_Web_Basics.pdf",
            storage_path="/mock/storage/AI_And_Web_Basics.pdf",
            page_count=24,
            status="ready"
        )
        db.add(demo_doc)
        
        # 2. Create Course: Introduction to Artificial Intelligence
        course_id1 = uuid.uuid4()
        course1 = Course(
            id=course_id1,
            document_id=doc_id,
            title="Introduction to Artificial Intelligence & Neural Networks",
            description="Explore the foundational concepts of AI, machine learning, and deep learning neural networks. Perfect for beginners entering the AI engineering space.",
            difficulty="Beginner",
            est_time_minutes=90,
            objectives=[
                "Understand the difference between AI, Machine Learning, and Deep Learning.",
                "Describe how neural networks learn via backpropagation.",
                "Build a simple conceptual understanding of modern LLMs."
            ],
            prerequisites=[
                "Basic high-school algebra.",
                "Fundamental programming logic."
            ]
        )
        db.add(course1)
        
        # Chapter 1
        ch1 = Chapter(
            id=uuid.uuid4(),
            course_id=course_id1,
            title="Foundations of AI",
            order_index=1
        )
        db.add(ch1)
        
        # Chapter 1 -> Topic 1
        t1 = Topic(
            id=uuid.uuid4(),
            chapter_id=ch1.id,
            title="Understanding Intelligence Systems",
            order_index=1
        )
        db.add(t1)
        
        # Chapter 1 -> Topic 1 -> Lesson 1
        l1 = Lesson(
            id=uuid.uuid4(),
            topic_id=t1.id,
            title="What is Artificial Intelligence?",
            content_md="""# What is Artificial Intelligence?

Artificial Intelligence (AI) is the intelligence demonstrated by machines, in contrast to the natural intelligence displayed by humans and other animals. Leading AI textbooks define the field as the study of **intelligent agents**: any device that perceives its environment and takes actions that maximize its chance of successfully achieving its goals.

### The Turing Test
Proposed by Alan Turing in 1950, the Turing Test is a method of inquiry in artificial intelligence for determining whether or not a computer is capable of thinking like a human. If a human interrogator cannot tell the difference between human responses and machine responses after 5 minutes of text chat, the machine passes the test.

```python
# A simple representation of an agent's perception loop
class IntelligentAgent:
    def __init__(self, goal):
        self.goal = goal
        
    def perceive(self, environment):
        # Scan environment states
        return environment.get_current_state()
        
    def act(self, state):
        # Choose action to maximize goal success
        if state == "dirty":
            return "vacuum"
        return "idle"
```
""",
            key_takeaways=[
                "AI studies intelligent agents that maximize their goal achievements.",
                "The Turing Test was proposed by Alan Turing in 1950.",
                "Agents operate in a continuous perception-action loop."
            ],
            notes="Remember that passing the Turing Test does not mean a machine has consciousness, only that it can mimic human replies.",
            examples=[
                "Self-driving cars perceiving lane markers and braking dynamically.",
                "Siri/Alexa parsing speech audio to execute user commands."
            ],
            summary="This lesson introduced the core definition of Artificial Intelligence, the Turing Test, and the basic perception-action loop model of intelligent agents.",
            order_index=1
        )
        db.add(l1)
        
        # Chapter 1 Quiz
        q1 = Quiz(
            id=uuid.uuid4(),
            chapter_id=ch1.id,
            questions_json=[
                {
                    "id": "q1",
                    "type": "mcq",
                    "question": "Who proposed the test for machine thinking in 1950?",
                    "options": ["Alan Turing", "John von Neumann", "Ada Lovelace", "Albert Einstein"],
                    "answer": "Alan Turing",
                    "explanation": "Alan Turing proposed the Turing Test in his landmark 1950 paper 'Computing Machinery and Intelligence'."
                },
                {
                    "id": "q2",
                    "type": "true_false",
                    "question": "An intelligent agent acts to maximize its chance of achieving its goals.",
                    "answer": "True",
                    "explanation": "True. By definition, intelligent agents perceive their environment and act to optimize their goal success rate."
                },
                {
                    "id": "q3",
                    "type": "short_answer",
                    "question": "Define the term 'Intelligent Agent' in one sentence.",
                    "answer": "An intelligent agent is a device or program that perceives its environment and takes actions to maximize its goal success.",
                    "explanation": "An intelligent agent is any system that loops through perception and actions to achieve structured goals."
                }
            ]
        )
        db.add(q1)

        # 3. Create Course: Modern Web Development Fundamentals
        course_id2 = uuid.uuid4()
        course2 = Course(
            id=course_id2,
            document_id=doc_id,
            title="Modern Web Development Fundamentals",
            description="Master HTML, CSS, and Javascript. Build responsive layouts and understand DOM manipulation and modern frontend framework architectures.",
            difficulty="Beginner",
            est_time_minutes=120,
            objectives=[
                "Construct semantic HTML documents.",
                "Create responsive flexbox/grid layout designs.",
                "Manipulate DOM states with vanilla JavaScript."
            ],
            prerequisites=[
                "No previous experience required. Computer literacy."
            ]
        )
        db.add(course2)
        
        # Chapter 1
        ch2_1 = Chapter(
            id=uuid.uuid4(),
            course_id=course_id2,
            title="HyperText Markup Language (HTML)",
            order_index=1
        )
        db.add(ch2_1)
        
        # Topic 1
        t2_1 = Topic(
            id=uuid.uuid4(),
            chapter_id=ch2_1.id,
            title="Semantic Tags & Page Structure",
            order_index=1
        )
        db.add(t2_1)
        
        # Lesson 1
        l2_1 = Lesson(
            id=uuid.uuid4(),
            topic_id=t2_1.id,
            title="Semantic HTML5",
            content_md="""# Semantic HTML5

Semantic HTML is the practice of writing HTML markup that reinforces the semantics (meaning) of the information in webpage rather than merely defining its presentation or look. For example, using a `<h1>` tag defines a primary heading, whereas using a `<div style='font-size:24px'>` merely styles text without semantic structure.

### Crucial Semantic Tags
1. `<header>`: Represents introductory content, containing navigation or logo.
2. `<nav>`: Designates blocks of navigation links.
3. `<main>`: Specifies the unique, primary content of the document.
4. `<article>`: Represents self-contained compositions (like blog posts or cards).
5. `<footer>`: Contains metadata, authorship, and copyright details.

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <title>Semantic Page</title>
</head>
<body>
    <header>
        <h1>My Educational Blog</h1>
    </header>
    <main>
        <article>
            <h2>Learning HTML5</h2>
            <p>HTML5 introduces rich semantic elements...</p>
        </article>
    </main>
</body>
</html>
```
""",
            key_takeaways=[
                "Semantic elements convey their meaning directly to browser and search engines.",
                "Using semantic HTML is a critical SEO best practice.",
                "Tags like <main>, <nav>, and <article> make layouts accessible."
            ],
            notes="Avoid using <div> for everything. Screen readers rely heavily on semantic tags to parse webpages for visually impaired users.",
            examples=[
                "Using <nav> for headers rather than a generic <ul> wrapper.",
                "Wrapping a blog post list item inside an <article> tag."
            ],
            summary="In this lesson we studied Semantic HTML5 elements and how their usage enhances SEO, structure, and accessibility.",
            order_index=1
        )
        db.add(l2_1)
        
        # Chapter 2 Quiz
        q2 = Quiz(
            id=uuid.uuid4(),
            chapter_id=ch2_1.id,
            questions_json=[
                {
                    "id": "q1",
                    "type": "mcq",
                    "question": "Which tag represents navigation blocks in HTML5?",
                    "options": ["<nav>", "<navigation>", "<menu>", "<header>"],
                    "answer": "<nav>",
                    "explanation": "<nav> is the official semantic HTML5 tag dedicated for links blocks navigation."
                },
                {
                    "id": "q2",
                    "type": "true_false",
                    "question": "Semantic HTML5 is primarily used to apply CSS styling directly to components.",
                    "answer": "False",
                    "explanation": "False. Semantic HTML is used to assign structural meaning to contents. CSS handles presentation."
                }
            ]
        )
        db.add(q2)
        
        await db.commit()
        print("Database seeded successfully with demo courses!")

if __name__ == "__main__":
    asyncio.run(seed_data())
