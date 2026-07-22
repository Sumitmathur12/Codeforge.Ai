import uuid
from sqlalchemy import Column, String, Integer, Float, ForeignKey, DateTime, Text, JSON, func
from sqlalchemy.types import TypeDecorator, CHAR
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import declarative_base, relationship

class GUID(TypeDecorator):
    """Platform-independent GUID type.
    Uses PostgreSQL's UUID type, otherwise uses CHAR(36), storing as stringified hex values.
    """
    impl = CHAR
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == 'postgresql':
            return dialect.type_descriptor(PG_UUID(as_uuid=True))
        else:
            return dialect.type_descriptor(CHAR(36))

    def process_bind_param(self, value, dialect):
        if value is None:
            return value
        elif dialect.name == 'postgresql':
            return str(value)
        else:
            if not isinstance(value, uuid.UUID):
                return str(uuid.UUID(str(value)))
            else:
                return str(value)

    def process_result_value(self, value, dialect):
        if value is None:
            return value
        else:
            if isinstance(value, uuid.UUID):
                return value
            else:
                try:
                    return uuid.UUID(str(value))
                except Exception:
                    return value

Base = declarative_base()

class Document(Base):
    __tablename__ = "documents"
    
    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    user_id = Column(GUID(), nullable=False)
    filename = Column(String(255), nullable=False)
    storage_path = Column(String(512), nullable=False)
    page_count = Column(Integer, nullable=True)
    status = Column(String(50), default="processing") # processing, ready, failed
    summary = Column(Text, nullable=True)
    uploaded_at = Column(DateTime(timezone=True), server_default=func.now())
    
    course = relationship("Course", back_populates="document", uselist=False, cascade="all, delete-orphan")
    chunks = relationship("DocumentChunk", back_populates="document", cascade="all, delete-orphan")

class DocumentChunk(Base):
    __tablename__ = "document_chunks"
    
    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    document_id = Column(GUID(), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False)
    chunk_text = Column(Text, nullable=False)
    embedding = Column(JSON, nullable=True) # JSON array of floats

    document = relationship("Document", back_populates="chunks")

class Course(Base):
    __tablename__ = "courses"
    
    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    document_id = Column(GUID(), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    difficulty = Column(String(50), nullable=True) # Beginner, Intermediate, Advanced
    est_time_minutes = Column(Integer, nullable=True)
    objectives = Column(JSON, nullable=True) # List of strings
    prerequisites = Column(JSON, nullable=True) # List of strings
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    
    document = relationship("Document", back_populates="course")
    chapters = relationship("Chapter", back_populates="course", order_by="Chapter.order_index", cascade="all, delete-orphan")
    chat_messages = relationship("ChatMessage", back_populates="course", cascade="all, delete-orphan")

class Chapter(Base):
    __tablename__ = "chapters"
    
    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    course_id = Column(GUID(), ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(255), nullable=False)
    order_index = Column(Integer, nullable=False)
    
    course = relationship("Course", back_populates="chapters")
    topics = relationship("Topic", back_populates="chapter", order_by="Topic.order_index", cascade="all, delete-orphan")
    quiz = relationship("Quiz", back_populates="chapter", uselist=False, cascade="all, delete-orphan")
    flashcards = relationship("Flashcard", back_populates="chapter", cascade="all, delete-orphan")

class Topic(Base):
    __tablename__ = "topics"
    
    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    chapter_id = Column(GUID(), ForeignKey("chapters.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(255), nullable=False)
    order_index = Column(Integer, nullable=False)
    
    chapter = relationship("Chapter", back_populates="topics")
    lessons = relationship("Lesson", back_populates="topic", order_by="Lesson.order_index", cascade="all, delete-orphan")

class Lesson(Base):
    __tablename__ = "lessons"
    
    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    topic_id = Column(GUID(), ForeignKey("topics.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(255), nullable=False)
    content_md = Column(Text, nullable=False)
    key_takeaways = Column(JSON, nullable=True) # List of strings
    notes = Column(Text, nullable=True)
    examples = Column(JSON, nullable=True) # List of strings/structures
    summary = Column(Text, nullable=True)
    order_index = Column(Integer, nullable=False)
    
    topic = relationship("Topic", back_populates="lessons")
    progress_records = relationship("Progress", back_populates="lesson", cascade="all, delete-orphan")
    quiz = relationship("Quiz", back_populates="lesson", uselist=False, cascade="all, delete-orphan")

class Progress(Base):
    __tablename__ = "progress"
    
    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    user_id = Column(GUID(), nullable=False)
    lesson_id = Column(GUID(), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=False)
    completed_at = Column(DateTime(timezone=True), server_default=func.now())
    time_spent_seconds = Column(Integer, default=0)
    
    lesson = relationship("Lesson", back_populates="progress_records")

class ChatMessage(Base):
    __tablename__ = "chat_messages"
    
    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    user_id = Column(GUID(), nullable=False)
    course_id = Column(GUID(), ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(50), nullable=False) # user, assistant
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    
    course = relationship("Course", back_populates="chat_messages")

class Quiz(Base):
    __tablename__ = "quizzes"
    
    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    chapter_id = Column(GUID(), ForeignKey("chapters.id", ondelete="CASCADE"), nullable=True)
    lesson_id = Column(GUID(), ForeignKey("lessons.id", ondelete="CASCADE"), nullable=True)
    questions_json = Column(JSON, nullable=False) # List of questions
    
    chapter = relationship("Chapter", back_populates="quiz")
    lesson = relationship("Lesson", back_populates="quiz")
    attempts = relationship("QuizAttempt", back_populates="quiz", cascade="all, delete-orphan")

class QuizAttempt(Base):
    __tablename__ = "quiz_attempts"
    
    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    user_id = Column(GUID(), nullable=False)
    quiz_id = Column(GUID(), ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False)
    answers_json = Column(JSON, nullable=False) # Mapping of question index/id to answer
    score = Column(Float, nullable=False) # Score percentage (0.0 to 100.0)
    attempted_at = Column(DateTime(timezone=True), server_default=func.now())
    
    quiz = relationship("Quiz", back_populates="attempts")

class Flashcard(Base):
    __tablename__ = "flashcards"
    
    id = Column(GUID(), primary_key=True, default=uuid.uuid4)
    chapter_id = Column(GUID(), ForeignKey("chapters.id", ondelete="CASCADE"), nullable=False)
    front = Column(String(512), nullable=False)
    back = Column(Text, nullable=False)
    
    chapter = relationship("Chapter", back_populates="flashcards")
