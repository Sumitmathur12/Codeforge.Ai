"use client";

import React, { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { apiFetch, apiFetchJson } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import ReactMarkdown from "react-markdown";
import { 
  BookOpen, ChevronLeft, ChevronRight, CheckCircle2, 
  MessageSquare, Send, Sparkles, RefreshCw, X, Menu,
  Award, HelpCircle, FileText, ChevronDown, Check, GraduationCap,
  BrainCircuit, PlayCircle, Sun, Moon, Map
} from "lucide-react";

interface LessonData {
  id: string;
  title: string;
  completed: boolean;
}

interface TopicData {
  id: string;
  title: string;
  lessons: LessonData[];
}

interface ChapterData {
  id: string;
  title: string;
  order_index: number;
  topics: TopicData[];
  quiz_id: string | null;
}

interface CourseDetails {
  id: string;
  title: string;
  description: string;
  difficulty: string;
  est_time_minutes: number;
  chapters: ChapterData[];
}

interface ActiveLesson {
  id: string;
  topic_id: string;
  title: string;
  content_md: string;
  key_takeaways: string[];
  notes: string;
  examples: string[];
  summary: string;
  course_id: string;
  prev_lesson: { id: string; title: string } | null;
  next_lesson: { id: string; title: string } | null;
  completed: boolean;
}

interface QuizQuestion {
  id: string;
  type: "mcq" | "true_false" | "short_answer";
  question: string;
  options?: string[];
}

interface QuizAttemptResult {
  score: number;
  correct_count: number;
  total_count: number;
  results: {
    id: string;
    question: string;
    user_answer: string;
    correct_answer: string;
    explanation: string;
    correct: boolean;
  }[];
}

export default function CourseReaderPage() {
  const { courseId } = useParams();
  const router = useRouter();
  
  const [course, setCourse] = useState<CourseDetails | null>(null);
  const [loadingCourse, setLoadingCourse] = useState(true);
  const [activeLesson, setActiveLesson] = useState<ActiveLesson | null>(null);
  const [loadingLesson, setLoadingLesson] = useState(false);
  const [activeTab, setActiveTab] = useState<"content" | "lecture" | "notes" | "examples" | "summary" | "quiz">("content");
  
  // Quiz & Flashcards state
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [activeQuizChapterId, setActiveQuizChapterId] = useState<string | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizResult, setQuizResult] = useState<QuizAttemptResult | null>(null);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [evaluationSubTab, setEvaluationSubTab] = useState<"quiz" | "flashcards">("quiz");

  const [flashcards, setFlashcards] = useState<any[]>([]);
  const [loadingFlashcards, setLoadingFlashcards] = useState(false);
  const [currentCardIdx, setCurrentCardIdx] = useState(0);
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [isMindMapOpen, setIsMindMapOpen] = useState(false);
  const [exportingType, setExportingType] = useState<"json" | "markdown" | null>(null);
  const [translationLang, setTranslationLang] = useState("English");
  const [translating, setTranslating] = useState(false);
  const [originalContentMd, setOriginalContentMd] = useState("");

  // Lesson Quiz states
  const [lessonQuizId, setLessonQuizId] = useState<string | null>(null);
  const [lessonQuizQuestions, setLessonQuizQuestions] = useState<QuizQuestion[]>([]);
  const [lessonQuizAnswers, setLessonQuizAnswers] = useState<Record<string, string>>({});
  const [lessonQuizResult, setLessonQuizResult] = useState<QuizAttemptResult | null>(null);
  const [submittingLessonQuiz, setSubmittingLessonQuiz] = useState(false);

  // Personal Notes State
  const [personalNotes, setPersonalNotes] = useState("");
  const [notesSavedStatus, setNotesSavedStatus] = useState(false);

  // Chat State
  const [chatInput, setChatInput] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);
  const { 
    isChatOpen, setChatOpen, 
    chatMessages, setChatMessages, addChatMessage,
    isStreaming, setStreaming,
    isDarkMode, toggleDarkMode
  } = useAppStore();

  useEffect(() => {
    // Authenticate
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) {
        router.push("/login");
      } else {
        loadCourse();
      }
    });
  }, [courseId]);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add("dark");
      document.body.style.backgroundColor = "#121212";
      document.body.style.color = "#F5F5F5";
    } else {
      document.documentElement.classList.remove("dark");
      document.body.style.backgroundColor = "#FAF7F2";
      document.body.style.color = "#0D0D0D";
    }
    return () => {
      document.body.style.backgroundColor = "";
      document.body.style.color = "";
    };
  }, [isDarkMode]);

  useEffect(() => {
    // Scroll chat to bottom on new messages
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  // TTS States & Handlers
  const [ttsState, setTtsState] = useState<"stopped" | "playing" | "paused">("stopped");
  const [ttsRate, setTtsRate] = useState(1.0);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const stopTTS = () => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setTtsState("stopped");
  };

  const toggleTTS = () => {
    if (!activeLesson) return;
    
    if (typeof window === "undefined" || !window.speechSynthesis) {
      alert("Text-to-Speech is not supported in this browser.");
      return;
    }

    if (ttsState === "playing") {
      window.speechSynthesis.pause();
      setTtsState("paused");
    } else if (ttsState === "paused") {
      window.speechSynthesis.resume();
      setTtsState("playing");
    } else {
      const cleanText = activeLesson.content_md
        .replace(/#+\s+/g, "") 
        .replace(/[*_`]/g, "") 
        .replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1");
      
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.rate = ttsRate;
      
      utterance.onend = () => {
        setTtsState("stopped");
      };
      
      utterance.onerror = () => {
        setTtsState("stopped");
      };
      
      utteranceRef.current = utterance;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
      setTtsState("playing");
    }
  };

  useEffect(() => {
    stopTTS();
  }, [activeLesson]);

  useEffect(() => {
    if (utteranceRef.current && ttsState === "playing") {
      const text = utteranceRef.current.text;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = ttsRate;
      utterance.onend = () => setTtsState("stopped");
      utterance.onerror = () => setTtsState("stopped");
      utteranceRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    }
  }, [ttsRate]);

  useEffect(() => {
    if (activeLesson) {
      const saved = localStorage.getItem(`cf_notes_${activeLesson.id}`) || "";
      setPersonalNotes(saved);
    }
  }, [activeLesson]);

  const handleSaveNotes = () => {
    if (activeLesson) {
      localStorage.setItem(`cf_notes_${activeLesson.id}`, personalNotes);
      setNotesSavedStatus(true);
      setTimeout(() => setNotesSavedStatus(false), 2000);
    }
  };

  const handleDownloadCertificate = () => {
    if (!course) return;
    
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      alert("Please allow popups to download your certificate.");
      return;
    }
    
    const dateStr = new Date().toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric"
    });
    
    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Certificate of Completion - \${course.title}</title>
        <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;800&display=swap" rel="stylesheet">
        <style>
          body {
            background-color: #FAF7F2;
            color: #0D0D0D;
            font-family: 'Plus Jakarta Sans', sans-serif;
            display: flex;
            align-items: center;
            justify-content: center;
            height: 100vh;
            margin: 0;
            padding: 20px;
            box-sizing: border-box;
          }
          .certificate-container {
            width: 800px;
            height: 550px;
            border: 4px solid #0D0D0D;
            background-color: #FAF7F2;
            padding: 40px;
            box-sizing: border-box;
            position: relative;
            text-align: center;
            box-shadow: 10px 10px 0px 0px rgba(13,13,13,1);
          }
          .logo-box {
            display: inline-flex;
            background-color: #0D0D0D;
            color: #10B981;
            padding: 10px;
            border: 2px solid #0D0D0D;
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 2px;
            margin-bottom: 20px;
          }
          h1 {
            font-size: 38px;
            font-weight: 800;
            margin: 10px 0;
            text-transform: uppercase;
            letter-spacing: 1px;
          }
          .recipient-label {
            font-size: 12px;
            font-weight: 800;
            color: #64748B;
            text-transform: uppercase;
            letter-spacing: 2px;
            margin-top: 30px;
          }
          .recipient-name {
            font-size: 28px;
            font-weight: 800;
            border-bottom: 3px solid #0D0D0D;
            display: inline-block;
            padding: 5px 40px;
            margin: 10px 0;
          }
          .course-details {
            font-size: 14px;
            line-height: 1.6;
            margin: 20px auto;
            max-w-500px;
            color: #334155;
          }
          .badge-wrapper {
            position: absolute;
            bottom: 40px;
            left: 50%;
            transform: translateX(-50%);
            display: flex;
            align-items: center;
            justify-content: space-between;
            width: 80%;
          }
          .badge-signature {
            border-top: 2px solid #0D0D0D;
            width: 150px;
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            padding-top: 5px;
          }
          .emerald-seal {
            width: 60px;
            height: 60px;
            background-color: #10B981;
            border: 3px solid #0D0D0D;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 800;
            font-size: 8px;
            text-transform: uppercase;
            box-shadow: 3px 3px 0px 0px rgba(0,0,0,1);
          }
          @media print {
            body {
              background-color: #FAF7F2;
              -webkit-print-color-adjust: exact;
            }
            .certificate-container {
              box-shadow: none;
            }
          }
        </style>
      </head>
      <body>
        <div class="certificate-container">
          <div class="logo-box">CourseForge.ai Credential</div>
          <h1>Certificate of Completion</h1>
          <p class="recipient-label">This certificate is proudly awarded to</p>
          <div class="recipient-name">Student Learner</div>
          <p class="course-details">
            for successfully completing all lessons, assessments, and quizzes inside the structured curriculum course:<br>
            <strong>\${course.title}</strong>
          </p>
          
          <div class="badge-wrapper">
            <div class="badge-signature">
              \${dateStr}<br>
              <span style="color:#64748B; font-size: 8px;">Date Issued</span>
            </div>
            <div class="emerald-seal">VERIFIED</div>
            <div class="badge-signature">
              CourseForge AI<br>
              <span style="color:#64748B; font-size: 8px;">Authorized Sig</span>
            </div>
          </div>
        </div>
        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
      </html>
    `;
    
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const handleExportJSON = async () => {
    setExportingType("json");
    try {
      const fullData = await apiFetchJson(`/courses/${courseId}/export`);
      const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(
        JSON.stringify(fullData, null, 2)
      )}`;
      const downloadAnchor = document.createElement("a");
      downloadAnchor.setAttribute("href", jsonString);
      downloadAnchor.setAttribute("download", `${course?.title.toLowerCase().replace(/\s+/g, "_")}_curriculum.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch (err) {
      console.error("Export JSON failed:", err);
      alert("Failed to export course data.");
    } finally {
      setExportingType(null);
    }
  };

  const handleExportMarkdown = async () => {
    setExportingType("markdown");
    try {
      const fullData = await apiFetchJson(`/courses/${courseId}/export`);
      
      let md = `# ${fullData.title}\n\n`;
      md += `${fullData.description || ""}\n\n`;
      md += `**Difficulty:** ${fullData.difficulty || "Beginner"}\n`;
      md += `**Estimated Study Time:** ${fullData.est_time_minutes || 0} minutes\n\n`;
      
      if (fullData.objectives && fullData.objectives.length > 0) {
        md += `## Course Objectives\n\n`;
        fullData.objectives.forEach((obj: string) => {
          md += `- ${obj}\n`;
        });
        md += `\n`;
      }

      md += `## Curriculum Table of Contents\n\n`;
      fullData.chapters.forEach((ch: any) => {
        md += `### Chapter ${ch.order_index}: ${ch.title}\n`;
        ch.topics.forEach((topic: any) => {
          md += `- **Topic:** ${topic.title}\n`;
          topic.lessons.forEach((lesson: any) => {
            md += `  - Lesson: ${lesson.title}\n`;
          });
        });
        md += `\n`;
      });
      
      md += `\n---\n\n`;
      
      fullData.chapters.forEach((ch: any) => {
        md += `# Chapter ${ch.order_index}: ${ch.title}\n\n`;
        ch.topics.forEach((topic: any) => {
          md += `## Topic: ${topic.title}\n\n`;
          topic.lessons.forEach((lesson: any) => {
            md += `### Lesson: ${lesson.title}\n\n`;
            md += `${lesson.content_md}\n\n`;
            
            if (lesson.summary) {
              md += `#### Lesson Summary\n\n`;
              md += `${lesson.summary}\n\n`;
            }
            
            if (lesson.key_takeaways && lesson.key_takeaways.length > 0) {
              md += `#### Key Takeaways\n\n`;
              lesson.key_takeaways.forEach((kt: string) => {
                md += `- ${kt}\n`;
              });
              md += `\n`;
            }
            
            if (lesson.examples && lesson.examples.length > 0) {
              md += `#### Real-World Examples\n\n`;
              lesson.examples.forEach((ex: string, exIdx: number) => {
                md += `**Example ${exIdx + 1}:**\n${ex}\n\n`;
              });
            }
            md += `---\n\n`;
          });
        });
      });

      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const mdUrl = URL.createObjectURL(blob);
      const downloadAnchor = document.createElement("a");
      downloadAnchor.setAttribute("href", mdUrl);
      downloadAnchor.setAttribute("download", `${course?.title.toLowerCase().replace(/\s+/g, "_")}_textbook.md`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      URL.revokeObjectURL(mdUrl);
    } catch (err) {
      console.error("Export Markdown failed:", err);
      alert("Failed to export course textbook.");
    } finally {
      setExportingType(null);
    }
  };

  useEffect(() => {
    if (activeLesson) {
      setOriginalContentMd(activeLesson.content_md);
      setTranslationLang("English");
    }
  }, [activeLesson?.id]);

  const handleTranslate = async (targetLang: string) => {
    if (!activeLesson) return;
    
    if (targetLang === "English") {
      setActiveLesson({ ...activeLesson, content_md: originalContentMd });
      setTranslationLang("English");
      return;
    }
    
    setTranslating(true);
    try {
      const res = await apiFetchJson(`/courses/lessons/${activeLesson.id}/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: targetLang })
      });
      
      setActiveLesson({ ...activeLesson, content_md: res.translated_content_md });
      setTranslationLang(targetLang);
    } catch (err) {
      console.error("Translation failed:", err);
      alert("AI translation failed. Please try again.");
    } finally {
      setTranslating(false);
    }
  };

  const loadCourse = async () => {
    setLoadingCourse(true);
    try {
      const data = await apiFetchJson(`/courses/${courseId}`);
      setCourse(data);
      
      // Auto-load deep-linked lesson if specified in query, otherwise first incomplete/first lesson
      const urlParams = new URLSearchParams(window.location.search);
      const queryLessonId = urlParams.get("lesson");
      
      if (queryLessonId) {
        loadLesson(queryLessonId);
      } else {
        let firstLessonId = null;
        let foundIncomplete = false;
        
        for (const ch of data.chapters) {
          for (const top of ch.topics) {
            for (const les of top.lessons) {
              if (!firstLessonId) firstLessonId = les.id;
              if (!les.completed && !foundIncomplete) {
                loadLesson(les.id);
                foundIncomplete = true;
                break;
              }
            }
            if (foundIncomplete) break;
          }
          if (foundIncomplete) break;
        }
        
        if (!foundIncomplete && firstLessonId) {
          loadLesson(firstLessonId);
        }
      }
      
      // Load chat history
      const history = await apiFetchJson(`/chat/${courseId}/history`);
      setChatMessages(history);
      
    } catch (err) {
      console.error("Error loading course syllabus:", err);
      router.push("/dashboard");
    } finally {
      setLoadingCourse(false);
    }
  };

  const loadLesson = async (lessonId: string) => {
    setLoadingLesson(true);
    setActiveQuizId(null);
    setQuizResult(null);
    setQuizAnswers({});
    setIsMindMapOpen(false);
    
    // Reset lesson quiz states
    setLessonQuizId(null);
    setLessonQuizQuestions([]);
    setLessonQuizAnswers({});
    setLessonQuizResult(null);
    
    try {
      const data = await apiFetchJson(`/courses/lessons/${lessonId}`);
      setActiveLesson(data);
      setActiveTab("content");
      
      // Auto-load lesson quiz questions if present
      if (data.quiz_id) {
        setLessonQuizId(data.quiz_id);
        const quizData = await apiFetchJson(`/quizzes/${data.quiz_id}`);
        setLessonQuizQuestions(quizData.questions);
      }
    } catch (err) {
      console.error("Error loading lesson details:", err);
    } finally {
      setLoadingLesson(false);
    }
  };

  const handleLessonQuizAnswerChange = (qId: string, answer: string) => {
    setLessonQuizAnswers(prev => ({
      ...prev,
      [qId]: answer
    }));
  };

  const handleLessonQuizSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lessonQuizId) return;
    
    setSubmittingLessonQuiz(true);
    try {
      const res = await apiFetchJson(`/quizzes/${lessonQuizId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: lessonQuizAnswers })
      });
      setLessonQuizResult(res);
    } catch (err) {
      console.error("Error submitting lesson quiz:", err);
    } finally {
      setSubmittingLessonQuiz(false);
    }
  };

  const loadQuiz = async (quizId: string, chapterId: string) => {
    setLoadingQuiz(true);
    setActiveLesson(null);
    setActiveQuizId(quizId);
    setActiveQuizChapterId(chapterId);
    setQuizResult(null);
    setQuizAnswers({});
    setEvaluationSubTab("quiz");
    setIsMindMapOpen(false);
    try {
      const data = await apiFetchJson(`/quizzes/${quizId}`);
      setQuizQuestions(data.questions);
      fetchFlashcards(chapterId);
    } catch (err) {
      console.error("Error loading quiz questions:", err);
    } finally {
      setLoadingQuiz(false);
    }
  };

  const fetchFlashcards = async (chapterId: string) => {
    setLoadingFlashcards(true);
    setFlashcards([]);
    setCurrentCardIdx(0);
    setIsCardFlipped(false);
    try {
      const data = await apiFetchJson(`/quizzes/chapters/${chapterId}/flashcards`);
      setFlashcards(data);
    } catch (err) {
      console.error("Error loading flashcards:", err);
    } finally {
      setLoadingFlashcards(false);
    }
  };

  const handleMarkComplete = async () => {
    if (!activeLesson) return;
    
    try {
      await apiFetchJson(`/courses/lessons/${activeLesson.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ time_spent_seconds: 60 }) // Mock time spent
      });
      
      // Update local completed state
      setActiveLesson({ ...activeLesson, completed: true });
      setActiveTab("quiz");
      
      // Reload course syllabus to update checkmarks
      const syllabus = await apiFetchJson(`/courses/${courseId}`);
      setCourse(syllabus);
    } catch (err) {
      console.error("Error marking lesson complete:", err);
    }
  };

  const handleQuizAnswerChange = (qId: string, answer: string) => {
    setQuizAnswers({
      ...quizAnswers,
      [qId]: answer
    });
  };

  const handleQuizSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuizId) return;
    
    setSubmittingQuiz(true);
    try {
      const res = await apiFetchJson(`/quizzes/${activeQuizId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: quizAnswers })
      });
      setQuizResult(res);
    } catch (err) {
      console.error("Error submitting quiz:", err);
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || isStreaming) return;

    const userQuery = chatInput;
    setChatInput("");
    
    // Add user message to local state
    const userMsg = { role: "user" as const, content: userQuery };
    addChatMessage(userMsg);
    setStreaming(true);

    try {
      const response = await apiFetch(`/chat/${courseId}/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          message: userQuery,
          lesson_id: activeLesson?.id || null
        })
      });

      if (!response.ok) {
        throw new Error("Chat stream connection failed.");
      }

      // Add placeholder assistant message
      const assistantMsgId = `assistant-temp-${Date.now()}`;
      addChatMessage({ role: "assistant" as const, content: "" });
      
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let assistantText = "";

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value);
          const lines = chunk.split("\n");
          
          for (const line of lines) {
            if (line.startsWith("data: ")) {
              const dataStr = line.slice(6).trim();
              if (dataStr) {
                try {
                  const parsed = JSON.parse(dataStr);
                  if (parsed.token) {
                    assistantText += parsed.token;
                    // Update the last message in chatMessages
                    setChatMessages([
                      ...chatMessages.filter(m => m.id !== assistantMsgId),
                      { role: "user" as const, content: userQuery },
                      { role: "assistant" as const, content: assistantText }
                    ]);
                  }
                } catch (e) {
                  // Ignore parsing errors for empty tokens/SSE frames
                }
              }
            }
          }
        }
      }
    } catch (err) {
      console.error("Chat communication failure:", err);
      addChatMessage({ role: "assistant" as const, content: "Sorry, I encountered an issue connecting to the LLM tutor. Please verify your Groq API key is set." });
    } finally {
      setStreaming(false);
    }
  };

  // Calculate completion percentage dynamically from course syllabus data
  const calculateCompletion = () => {
    if (!course) return 0;
    let total = 0;
    let completed = 0;
    course.chapters.forEach(ch => {
      ch.topics.forEach(t => {
        t.lessons.forEach(l => {
          total++;
          if (l.completed) completed++;
        });
      });
    });
    return total > 0 ? Math.round((completed / total) * 100) : 0;
  };

  const isChapterCompleted = (chapter: ChapterData) => {
    let allCompleted = true;
    let hasLessons = false;
    chapter.topics.forEach(t => {
      t.lessons.forEach(l => {
        hasLessons = true;
        if (!l.completed) allCompleted = false;
      });
    });
    return hasLessons && allCompleted;
  };

  return (
    <div className="h-screen max-h-screen overflow-hidden bg-[#FAF7F2] dark:bg-[#121212] text-[#0D0D0D] dark:text-[#F5F5F5] flex flex-col selection:bg-emerald-500/20 font-sans antialiased relative">
      {/* Soft background grid lines */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(13,13,13,0.015)_1px,transparent_1px),linear-gradient(to_bottom,rgba(13,13,13,0.015)_1px,transparent_1px)] bg-[size:3rem_3rem] pointer-events-none" />

      {/* Top Navigation */}
      <header className="border-b-2 border-black dark:border-white bg-[#FAF7F2]/90 dark:bg-[#121212]/90 text-black dark:text-white backdrop-blur-md px-6 py-3.5 flex items-center justify-between z-35 sticky top-0">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => router.push("/dashboard")} 
            className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white transition text-xs font-bold"
          >
            <ChevronLeft className="h-4 w-4" />
            Back to Dashboard
          </button>
          <div className="h-4 w-px bg-black/15 dark:bg-white/15" />
          <h1 className="font-extrabold text-black dark:text-white text-xs tracking-wide uppercase font-mono max-w-md truncate">
            {course?.title || "Loading Course..."}
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={toggleDarkMode}
            className="inline-flex items-center justify-center rounded-xl border-2 border-black dark:border-white bg-white dark:bg-[#242424] hover:bg-slate-50 p-2 text-black dark:text-white transition-all shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[1px] hover:translate-y-[1px] h-9.5 w-9.5"
            title="Toggle Light / Dark Mode"
          >
            {isDarkMode ? <Sun className="h-4.5 w-4.5 text-amber-500" /> : <Moon className="h-4.5 w-4.5 text-slate-700 dark:text-slate-450" />}
          </button>

          <button
            onClick={() => {
              setIsMindMapOpen(!isMindMapOpen);
              setActiveLesson(null);
              setActiveQuizId(null);
            }}
            className={`inline-flex items-center justify-center gap-2 rounded-xl border-2 border-black dark:border-white px-4.5 py-2 text-xs font-bold transition-all duration-150 h-9.5 ${
              isMindMapOpen 
                ? "bg-[#FEF08A] text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]" 
                : "bg-white dark:bg-[#242424] text-black dark:text-white hover:bg-slate-50"
            }`}
            title="Syllabus Mind Map"
          >
            <Map className="h-4 w-4" />
            Mind Map
          </button>

          <button 
            onClick={() => setChatOpen(!isChatOpen)}
            className={`inline-flex items-center justify-center gap-2 rounded-xl border-2 border-black dark:border-white px-4.5 py-2 text-xs font-bold transition-all duration-150 h-9.5 ${
              isChatOpen 
                ? "bg-[#10B981] text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]" 
                : "bg-white dark:bg-[#242424] text-black dark:text-white hover:bg-slate-50"
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            AI Tutor Chat
          </button>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex-grow flex overflow-hidden">
        
        {/* Left Sidebar Syllabus */}
        <aside className="w-80 border-r-2 border-black dark:border-white bg-[#EFECE6] dark:bg-[#1E1E1E] text-black dark:text-white overflow-y-auto flex flex-col justify-between p-6 flex-shrink-0 z-20">
          {loadingCourse ? (
            <div className="space-y-6 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="space-y-3">
                  <div className="h-4 w-28 bg-slate-300 dark:bg-neutral-800 rounded" />
                  <div className="h-8 w-full bg-slate-300 dark:bg-neutral-800 rounded-xl" />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-8">
              <div className="space-y-3.5 text-left">
                <h2 className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest font-mono">Syllabus Outline</h2>
                
                {/* Course Completion Progress Bar */}
                <div className="bg-white dark:bg-[#242424] border-2 border-black dark:border-white rounded-xl p-3 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)]">
                  <div className="flex items-center justify-between text-[9px] font-bold text-slate-700 dark:text-slate-300">
                    <span>COURSE COMPLETED</span>
                    <span className="text-[#059669] dark:text-[#10B981] font-extrabold">{calculateCompletion()}%</span>
                  </div>
                  <div className="w-full h-2 bg-[#EFECE6] dark:bg-[#1E1E1E] border border-black dark:border-white rounded-full overflow-hidden mt-1.5">
                    <div 
                      className="h-full bg-[#10B981] transition-all duration-300 rounded-full"
                      style={{ width: `${calculateCompletion()}%` }}
                    />
                  </div>
                </div>
                
                {/* Claim Certificate Button */}
                {calculateCompletion() === 100 && (
                  <button
                    onClick={handleDownloadCertificate}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#FEF08A] border-2 border-black dark:border-white px-4 py-2.5 text-xs font-bold text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all h-10 mt-3"
                  >
                    <Award className="h-4 w-4 text-black animate-bounce" />
                    Claim Certificate
                  </button>
                )}
              </div>

              <div className="space-y-6">
                {course?.chapters.map((chapter) => (
                  <div key={chapter.id} className="space-y-3">
                    <h3 className="text-xs font-bold text-black dark:text-white flex items-center justify-between text-left">
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded bg-black dark:bg-white text-[#10B981] dark:text-black border-2 border-black dark:border-white text-[9px] font-mono">
                          C{chapter.order_index}
                        </span>
                        {chapter.title}
                      </div>
                      {isChapterCompleted(chapter) && (
                        <span className="flex-shrink-0 ml-2 text-[8px] font-black bg-[#D1FAE5] dark:bg-emerald-950/40 border-2 border-black dark:border-white px-1.5 py-0.5 rounded text-[#059669] dark:text-[#10B981] uppercase tracking-wide shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] dark:shadow-[1px_1px_0px_0px_rgba(255,255,255,1)]">
                          Done
                        </span>
                      )}
                    </h3>
                    
                    <div className="pl-7 space-y-3">
                      {chapter.topics.map((topic) => (
                        <div key={topic.id} className="space-y-1.5 text-left">
                          <h4 className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide truncate">{topic.title}</h4>
                          <ul className="space-y-1 text-xs">
                            {topic.lessons.map((lesson) => (
                              <li key={lesson.id}>
                                <button
                                  onClick={() => loadLesson(lesson.id)}
                                  className={`flex w-full items-center justify-between rounded-xl py-2 px-3 text-left transition border-2 ${
                                    activeLesson?.id === lesson.id
                                      ? "bg-white dark:bg-[#242424] border-black dark:border-white text-black dark:text-white font-bold shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)]"
                                      : "border-transparent text-slate-700 dark:text-slate-300 hover:text-black dark:hover:text-white hover:bg-white/40 dark:hover:bg-[#242424]/40"
                                  }`}
                                >
                                  <span className="truncate">{lesson.title}</span>
                                  {lesson.completed && (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 flex-shrink-0 ml-2" />
                                  )}
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                      
                      {/* Chapter Quiz Link */}
                      {chapter.quiz_id && (
                        <button
                          onClick={() => loadQuiz(chapter.quiz_id!, chapter.id)}
                          className={`flex w-full items-center gap-2 rounded-xl py-2 px-3 text-left transition text-xs font-bold border-2 ${
                            activeQuizId === chapter.quiz_id
                              ? "bg-[#FEF08A] dark:bg-yellow-950/40 border-black dark:border-white text-black dark:text-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)]"
                              : "border-transparent text-slate-700 dark:text-slate-300 hover:text-black dark:hover:text-white hover:bg-white/40 dark:hover:bg-[#242424]/40"
                          }`}
                        >
                          <Award className="h-3.5 w-3.5 text-black" />
                          Chapter Evaluation
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Main Content Workspace */}
        <main className="flex-grow p-8 overflow-y-auto bg-transparent flex justify-center z-10">
          <div className="w-full max-w-3xl space-y-8">
            
            {/* Loading lesson states */}
            {loadingLesson && (
              <div className="space-y-8 animate-pulse text-left">
                <div className="h-8 w-2/3 bg-slate-300 dark:bg-neutral-800 rounded" />
                <div className="h-4 w-1/3 bg-slate-300 dark:bg-neutral-800 rounded" />
                <div className="h-72 w-full bg-slate-300 dark:bg-neutral-800 rounded-2xl border-2 border-black dark:border-white" />
              </div>
            )}

            {/* Lesson Viewer Content */}
            {activeLesson && !loadingLesson && (
              <div className="space-y-8 text-left">
                {/* Lesson Header */}
                <div className="border-b-2 border-black dark:border-white pb-6 flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-black text-black dark:text-white tracking-tight">{activeLesson.title}</h2>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider mt-2.5 flex items-center gap-2">
                      <GraduationCap className="h-3.5 w-3.5 text-slate-700" />
                      Lesson Guide &bull; Complete all sections below
                    </p>
                  </div>

                  {activeLesson.completed ? (
                    <span className="flex items-center gap-1.5 rounded-xl bg-emerald-100 border-2 border-black px-3.5 py-2 text-xs font-bold text-[#059669] shadow-[2px_2px_0px_0px_rgba(0,0,0,0.05)]">
                      <Check className="h-3.5 w-3.5" />
                      Completed
                    </span>
                  ) : (
                    <button
                      onClick={handleMarkComplete}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#10B981] border-2 border-black px-4.5 py-2.5 text-xs font-bold text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all h-9.5"
                    >
                      Mark Complete
                    </button>
                  )}
                </div>

                {/* Lesson Tabs */}
                <div className="flex border-b-2 border-black/10 dark:border-white/10 text-xs">
                  {(["content", "lecture", "notes", "examples", "summary", "quiz"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab(tab)}
                      className={`pb-3 px-4 font-bold uppercase tracking-wider border-b-2 transition ${
                        activeTab === tab
                          ? "border-black dark:border-white text-[#10B981] font-bold"
                          : "border-transparent text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white"
                      }`}
                    >
                      {tab === "quiz" ? "Evaluation" : tab}
                    </button>
                  ))}
                </div>

                {/* Tab Workspace panels */}
                <div className="min-h-96">
                  {activeTab === "content" && (
                    <div className="space-y-6">
                      {/* TTS Audio Narration Toolbar */}
                      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white dark:bg-[#242424] border-2 border-black dark:border-white rounded-xl shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)]">
                        <div className="flex items-center gap-2 text-xs font-bold text-black dark:text-white">
                          <PlayCircle className="h-4.5 w-4.5 text-[#10B981]" />
                          <span>Audio Guide (TTS)</span>
                        </div>
                        
                        <div className="flex items-center gap-2">
                          <button
                            onClick={toggleTTS}
                            className="inline-flex items-center justify-center rounded-lg border-2 border-black dark:border-white bg-[#FEF08A] hover:bg-[#FEF08A]/90 px-3 py-1.5 text-[10px] font-bold text-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[1px] hover:translate-y-[1px] transition-all h-7"
                          >
                            {ttsState === "playing" ? "Pause" : ttsState === "paused" ? "Resume" : "Play"}
                          </button>
                          
                          {(ttsState === "playing" || ttsState === "paused") && (
                            <button
                              onClick={stopTTS}
                              className="inline-flex items-center justify-center rounded-lg border-2 border-black dark:border-white bg-red-100 hover:bg-red-200 px-3 py-1.5 text-[10px] font-bold text-red-700 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[1px] hover:translate-y-[1px] transition-all h-7"
                            >
                              Stop
                            </button>
                          )}

                          <div className="h-4 w-px bg-black/15 dark:bg-white/15" />
                          
                          <label className="text-[10px] font-bold text-slate-700 dark:text-slate-400 flex items-center gap-1.5">
                            Speed:
                            <select
                              value={ttsRate}
                              onChange={(e) => setTtsRate(parseFloat(e.target.value))}
                              className="bg-white dark:bg-[#1E1E1E] border-2 border-black dark:border-white rounded px-1.5 py-0.5 text-[10px] font-bold text-black dark:text-white focus:outline-none"
                            >
                              <option value="0.8">0.8x</option>
                              <option value="1.0">1.0x</option>
                              <option value="1.2">1.2x</option>
                              <option value="1.5">1.5x</option>
                              <option value="2.0">2.0x</option>
                            </select>
                          </label>
                        </div>
                      </div>

                      <article className="prose max-w-none text-[#0D0D0D] dark:text-[#F5F5F5] leading-relaxed text-sm space-y-4 font-normal">
                        <div className="markdown-content leading-relaxed">
                          <ReactMarkdown>{activeLesson.content_md}</ReactMarkdown>
                        </div>
                      </article>
                    </div>
                  )}

                  {activeTab === "lecture" && (
                    <div className="space-y-6">
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-black dark:text-white text-sm flex items-center gap-2">
                          <PlayCircle className="h-4 w-4 text-black dark:text-white" />
                          AI-Suggested Video Lecture
                        </h4>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">Curated from public learning channels</span>
                      </div>
                      
                      <div className="relative w-full aspect-video rounded-2xl overflow-hidden border-2 border-black bg-black shadow-[4px_4px_0px_0px_rgba(13,13,13,1)]">
                        <iframe
                          className="absolute inset-0 w-full h-full"
                          src="https://www.youtube.com/embed/dFg066vVn8w"
                          title="Educational Lecture Video"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>

                      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-5 rounded-2xl border-2 border-black bg-white shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
                        <div className="space-y-1 text-center sm:text-left">
                          <h5 className="text-xs font-bold text-black">Looking for the exact topic video?</h5>
                          <p className="text-[10px] text-slate-500 font-medium">Search public educational channels for: &quot;{activeLesson.title}&quot;</p>
                        </div>
                        <a
                          href={`https://www.youtube.com/results?search_query=${encodeURIComponent(activeLesson.title + " " + (course?.title || "") + " lecture")}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FEF08A] border-2 border-black px-5 py-3 text-xs font-bold text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition h-10 flex-shrink-0"
                        >
                          <PlayCircle className="h-4 w-4" />
                          Watch on YouTube
                        </a>
                      </div>

                      <div className="rounded-2xl border-2 border-black bg-[#EFECE6] p-5 space-y-2">
                        <h5 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Learning Suggestions:</h5>
                        <ul className="list-disc list-inside text-xs text-slate-700 space-y-1.5 leading-relaxed font-medium">
                          <li>Watch the video lecture to capture real-world illustrations of the concepts.</li>
                          <li>Follow along with the structured notes in the other tabs.</li>
                          <li>If you need clarifications, open the <strong>AI Study Tutor</strong> companion and ask questions directly!</li>
                        </ul>
                      </div>
                    </div>
                  )}

                  {activeTab === "notes" && (
                    <div className="space-y-6">
                      {/* Tutor Notes */}
                      <div className="rounded-2xl border-2 border-black bg-[#E0F2FE] p-6 space-y-3 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
                        <h4 className="font-bold text-black text-sm flex items-center gap-2">
                          <FileText className="h-4 w-4 text-black" />
                          Tutor Notes
                        </h4>
                        <p className="text-slate-800 text-sm leading-relaxed font-medium">{activeLesson.notes || "No special notes for this lesson."}</p>
                      </div>

                      {/* Personal Notes */}
                      <div className="rounded-2xl border-2 border-black bg-white p-6 space-y-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
                        <h4 className="font-bold text-black text-sm flex items-center gap-2">
                          <BookOpen className="h-4 w-4 text-emerald-700" />
                          My Personal Study Notes
                        </h4>
                        
                        <textarea
                          rows={6}
                          placeholder="Jot down key takeaways, reminders, or code snippets..."
                          value={personalNotes}
                          onChange={(e) => setPersonalNotes(e.target.value)}
                          className="block w-full rounded-xl bg-white border-2 border-black py-3 px-4 text-xs text-black placeholder-slate-400 focus:outline-none focus:border-[#10B981] leading-relaxed font-medium"
                        />
                        
                        <div className="flex justify-between items-center">
                          <span className="text-[10px] text-slate-500 font-bold">Notes are saved locally in your browser.</span>
                          <button
                            onClick={handleSaveNotes}
                            className="inline-flex items-center justify-center rounded-lg bg-[#FDE047] border-2 border-black px-4 py-2 text-[11px] font-bold text-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-x-[1px] hover:translate-y-[1px] transition h-8"
                          >
                            {notesSavedStatus ? "Saved! ✓" : "Save Notes"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}                  {activeTab === "examples" && (
                    <div className="space-y-4">
                      <h4 className="font-bold text-black dark:text-white text-sm flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-[#10B981]" />
                        Real-World Examples
                      </h4>
                      <div className="grid grid-cols-1 gap-4">
                        {activeLesson.examples.map((ex, idx) => (
                          <div key={idx} className="bg-white dark:bg-[#242424] border-2 border-black dark:border-white p-5 rounded-2xl shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
                            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest font-mono">Example {idx + 1}</span>
                            <p className="text-slate-800 dark:text-slate-200 text-sm mt-2 leading-relaxed font-normal">{ex}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}                  {activeTab === "summary" && (
                    <div className="bg-white dark:bg-[#242424] border-2 border-black dark:border-white p-6 rounded-2xl space-y-3 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
                      <h4 className="font-bold text-black dark:text-white text-sm flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                        Lesson Summary
                      </h4>
                      <p className="text-slate-800 dark:text-slate-200 text-sm leading-relaxed">{activeLesson.summary}</p>
                      
                      <div className="mt-6 pt-4 border-t-2 border-black/10 dark:border-white/10">
                        <h5 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">Key Takeaways</h5>
                        <ul className="list-disc list-inside text-sm text-slate-805 dark:text-slate-200 space-y-2">
                          {activeLesson.key_takeaways.map((takeaway, idx) => (
                            <li key={idx} className="leading-relaxed font-normal">{takeaway}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}

                  {activeTab === "quiz" && (
                    <div className="space-y-6">
                      <div className="border-b-2 border-black dark:border-white pb-4">
                        <h4 className="font-bold text-black dark:text-white text-sm flex items-center gap-2">
                          <Award className="h-4.5 w-4.5 text-[#10B981]" />
                          Lesson Comprehension Assessment
                        </h4>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 font-medium">
                          Quickly test your understanding of the concepts explained in this lesson.
                        </p>
                      </div>

                      {lessonQuizQuestions.length === 0 ? (
                        <div className="bg-white dark:bg-[#242424] border-2 border-black dark:border-white p-6 rounded-2xl text-center space-y-2 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-bold">Generating lesson comprehension questions...</p>
                          <div className="h-4.5 w-4.5 animate-spin rounded-full border-2 border-black dark:border-white border-t-transparent mx-auto mt-2" />
                        </div>
                      ) : (
                        <div>
                          {!lessonQuizResult ? (
                            <form onSubmit={handleLessonQuizSubmit} className="space-y-6">
                              {lessonQuizQuestions.map((q, idx) => (
                                <div key={q.id} className="bg-white dark:bg-[#242424] border-2 border-black dark:border-white p-6 rounded-2xl space-y-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
                                  <h4 className="text-sm font-bold text-black dark:text-white">
                                    Question {idx + 1}: {q.question}
                                  </h4>

                                  {q.type === "mcq" && q.options && (
                                    <div className="grid grid-cols-1 gap-3">
                                      {q.options.map((opt) => (
                                        <label 
                                          key={opt}
                                          className={`flex items-center gap-3 rounded-xl border-2 px-4 py-3 text-xs font-bold cursor-pointer transition ${
                                            lessonQuizAnswers[q.id] === opt
                                              ? "border-black dark:border-white bg-[#D1FAE5] dark:bg-emerald-950/40 text-black dark:text-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)]"
                                              : "border-black dark:border-white bg-white dark:bg-[#242424] text-black dark:text-white hover:bg-[#EFECE6]/50"
                                          }`}
                                        >
                                          <input 
                                            type="radio" 
                                            name={`lesson-${q.id}`} 
                                            value={opt} 
                                            checked={lessonQuizAnswers[q.id] === opt}
                                            onChange={() => handleLessonQuizAnswerChange(q.id, opt)}
                                            className="sr-only"
                                          />
                                          {opt}
                                        </label>
                                      ))}
                                    </div>
                                  )}

                                  {q.type === "true_false" && (
                                    <div className="grid grid-cols-2 gap-3">
                                      {["True", "False"].map((opt) => (
                                        <label 
                                          key={opt}
                                          className={`flex items-center justify-center rounded-xl border-2 px-4 py-3 text-xs font-bold cursor-pointer transition ${
                                            lessonQuizAnswers[q.id] === opt
                                              ? "border-black dark:border-white bg-[#D1FAE5] dark:bg-emerald-950/40 text-black dark:text-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)]"
                                              : "border-black dark:border-white bg-white dark:bg-[#242424] text-black dark:text-white hover:bg-[#EFECE6]/50"
                                          }`}
                                        >
                                          <input 
                                            type="radio" 
                                            name={`lesson-${q.id}`} 
                                            value={opt} 
                                            checked={lessonQuizAnswers[q.id] === opt}
                                            onChange={() => handleLessonQuizAnswerChange(q.id, opt)}
                                            className="sr-only"
                                          />
                                          {opt}
                                        </label>
                                      ))}
                                    </div>
                                  )}

                                  {q.type === "short_answer" && (
                                    <textarea
                                      required
                                      rows={4}
                                      placeholder="Write your explanation here..."
                                      value={lessonQuizAnswers[q.id] || ""}
                                      onChange={(e) => handleLessonQuizAnswerChange(q.id, e.target.value)}
                                      className="block w-full rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white py-3 px-4 text-xs text-black dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#10B981] font-medium"
                                    />
                                  )}
                                </div>
                              ))}

                              <button
                                type="submit"
                                disabled={submittingLessonQuiz}
                                className="inline-flex w-full items-center justify-center rounded-xl bg-[#10B981] border-2 border-black dark:border-white py-3.5 text-xs font-bold text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition h-11 disabled:opacity-50"
                              >
                                {submittingLessonQuiz ? (
                                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-black border-t-transparent" />
                                ) : (
                                  "Submit Lesson Quiz"
                                )}
                              </button>
                            </form>
                          ) : (
                            <div className="space-y-8">
                              <div className="bg-[#EFECE6] dark:bg-[#1E1E1E] border-2 border-black dark:border-white p-6 rounded-2xl flex flex-col items-center justify-center text-center shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
                                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest font-mono">Score Achieved</span>
                                <h3 className="text-4xl font-black text-black dark:text-white mt-2">
                                  {lessonQuizResult.score}%
                                </h3>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 font-semibold">
                                  You correctly answered {lessonQuizResult.correct_count} out of {lessonQuizResult.total_count} questions.
                                </p>
                              </div>

                              <div className="space-y-6">
                                <h3 className="text-sm font-bold text-black dark:text-white">Review Lesson Quiz Results</h3>
                                
                                {lessonQuizResult.results.map((res, idx) => (
                                  <div 
                                    key={res.id} 
                                    className={`p-6 rounded-2xl border-2 ${
                                      res.correct 
                                        ? "border-black dark:border-white bg-emerald-100/50 dark:bg-emerald-950/20" 
                                        : "border-black dark:border-white bg-red-100/50 dark:bg-red-950/20"
                                    } space-y-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]`}
                                  >
                                    <div className="flex items-start justify-between gap-4">
                                      <h4 className="text-sm font-bold text-black dark:text-white leading-relaxed">
                                        {idx + 1}. {res.question}
                                      </h4>
                                      <span className={`flex-shrink-0 inline-flex items-center rounded-lg border border-black dark:border-white px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-white dark:bg-[#242424] ${
                                        res.correct 
                                          ? "text-[#059669] dark:text-[#10B981]" 
                                          : "text-red-500 dark:text-red-400"
                                      }`}>
                                        {res.correct ? "Correct" : "Incorrect"}
                                      </span>
                                    </div>

                                    <div className="text-xs space-y-2">
                                      <p className="text-slate-500 dark:text-slate-405">
                                        <span className="font-bold text-slate-700 dark:text-slate-400 uppercase tracking-wider text-[9px]">Your Answer:</span>{" "}
                                        <span className={res.correct ? "text-emerald-700 dark:text-emerald-400 font-semibold" : "text-red-650 dark:text-red-400 font-semibold"}>
                                          {res.user_answer || "[Not Answered]"}
                                        </span>
                                      </p>
                                      {!res.correct && (
                                        <p className="text-slate-500 dark:text-slate-405">
                                          <span className="font-bold text-slate-700 dark:text-slate-400 uppercase tracking-wider text-[9px]">Correct Answer:</span>{" "}
                                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{res.correct_answer}</span>
                                        </p>
                                      )}
                                      <div className="mt-4 pt-3 border-t-2 border-black/10 dark:border-white/10">
                                        <p className="text-slate-800 dark:text-slate-200 leading-relaxed font-medium">
                                          <span className="font-bold text-slate-600 dark:text-slate-400 uppercase block text-[9px] tracking-wider mb-1 font-mono">
                                            Tutor Explanation
                                          </span>
                                          {res.explanation}
                                        </p>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Prev / Next footer */}
                <div className="border-t-2 border-black/10 dark:border-white/10 pt-8 flex items-center justify-between">
                  {activeLesson.prev_lesson ? (
                    <button
                      onClick={() => loadLesson(activeLesson.prev_lesson!.id)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white text-black dark:text-white px-4 py-3 text-xs font-bold shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition h-10"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Prev: {activeLesson.prev_lesson.title}
                    </button>
                  ) : (
                    <div />
                  )}

                  {activeLesson.next_lesson ? (
                    <button
                      onClick={() => loadLesson(activeLesson.next_lesson!.id)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white text-black dark:text-white px-4 py-3 text-xs font-bold shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition h-10"
                    >
                      Next: {activeLesson.next_lesson.title}
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <div />
                  )}
                </div>
              </div>
            )}

            {/* Quiz panel view */}
            {activeQuizId && (
              <div className="space-y-8 text-left">
                {loadingQuiz ? (
                  <div className="space-y-6 animate-pulse">
                    <div className="h-6 w-1/3 bg-slate-300 rounded" />
                    <div className="h-48 w-full bg-slate-300 rounded-2xl border-2 border-black" />
                  </div>
                ) : (
                  <div className="space-y-8">
                    <div className="border-b-2 border-black dark:border-white pb-6">
                      <h2 className="text-2xl font-black text-black dark:text-white tracking-tight flex items-center gap-2">
                        <Award className="h-6 w-6 text-black dark:text-white" />
                        Chapter Evaluation
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 font-medium">
                        Evaluate your understanding with interactive concept cards and comprehension assessments.
                      </p>
                    </div>

                    {/* Quiz & Flashcards Sub Tab Selector */}
                    <div className="flex border-b-2 border-black/10 dark:border-white/10 text-xs">
                      <button
                        type="button"
                        onClick={() => setEvaluationSubTab("quiz")}
                        className={`pb-3 px-4 font-bold uppercase tracking-wider border-b-2 transition ${
                          evaluationSubTab === "quiz"
                            ? "border-black dark:border-white text-[#10B981] font-bold"
                            : "border-transparent text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white"
                        }`}
                      >
                        Interactive Quiz
                      </button>
                      <button
                        type="button"
                        onClick={() => setEvaluationSubTab("flashcards")}
                        className={`pb-3 px-4 font-bold uppercase tracking-wider border-b-2 transition ${
                          evaluationSubTab === "flashcards"
                            ? "border-black dark:border-white text-[#10B981] font-bold"
                            : "border-transparent text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white"
                        }`}
                      >
                        Study Flashcards
                      </button>
                    </div>

                    {evaluationSubTab === "quiz" ? (
                      <div>
                        {!quizResult ? (
                          <form onSubmit={handleQuizSubmit} className="space-y-6">
                            {quizQuestions.map((q, idx) => (
                              <div key={q.id} className="bg-white dark:bg-[#242424] border-2 border-black dark:border-white p-6 rounded-2xl space-y-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
                                <h4 className="text-sm font-bold text-black dark:text-white">
                                  Question {idx + 1}: {q.question}
                                </h4>

                                {q.type === "mcq" && q.options && (
                                  <div className="grid grid-cols-1 gap-3">
                                    {q.options.map((opt) => (
                                      <label 
                                        key={opt}
                                        className={`flex items-center gap-3 rounded-xl border-2 px-4 py-3 text-xs font-bold cursor-pointer transition ${
                                          quizAnswers[q.id] === opt
                                            ? "border-black dark:border-white bg-[#D1FAE5] dark:bg-emerald-950/40 text-black dark:text-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)]"
                                            : "border-black dark:border-white bg-white dark:bg-[#242424] text-black dark:text-white hover:bg-[#EFECE6]/50"
                                        }`}
                                      >
                                        <input 
                                          type="radio" 
                                          name={q.id} 
                                          value={opt} 
                                          checked={quizAnswers[q.id] === opt}
                                          onChange={() => handleQuizAnswerChange(q.id, opt)}
                                          className="sr-only"
                                        />
                                        {opt}
                                      </label>
                                    ))}
                                  </div>
                                )}

                                {q.type === "true_false" && (
                                  <div className="grid grid-cols-2 gap-3">
                                    {["True", "False"].map((opt) => (
                                      <label 
                                        key={opt}
                                        className={`flex items-center justify-center rounded-xl border-2 px-4 py-3 text-xs font-bold cursor-pointer transition ${
                                          quizAnswers[q.id] === opt
                                            ? "border-black dark:border-white bg-[#D1FAE5] dark:bg-emerald-950/40 text-black dark:text-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)]"
                                            : "border-black dark:border-white bg-white dark:bg-[#242424] text-black dark:text-white hover:bg-[#EFECE6]/50"
                                        }`}
                                      >
                                        <input 
                                          type="radio" 
                                          name={q.id} 
                                          value={opt} 
                                          checked={quizAnswers[q.id] === opt}
                                          onChange={() => handleQuizAnswerChange(q.id, opt)}
                                          className="sr-only"
                                        />
                                        {opt}
                                      </label>
                                    ))}
                                  </div>
                                )}

                                {q.type === "short_answer" && (
                                  <textarea
                                    required
                                    rows={4}
                                    placeholder="Write your explanation here..."
                                    value={quizAnswers[q.id] || ""}
                                    onChange={(e) => handleQuizAnswerChange(q.id, e.target.value)}
                                    className="block w-full rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white py-3 px-4 text-xs text-black dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#10B981] font-medium"
                                  />
                                )}
                              </div>
                            ))}

                            <button
                              type="submit"
                              disabled={submittingQuiz}
                              className="inline-flex w-full items-center justify-center rounded-xl bg-[#10B981] border-2 border-black dark:border-white py-3.5 text-xs font-bold text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition h-11 disabled:opacity-50"
                            >
                              {submittingQuiz ? (
                                <div className="h-5 w-5 animate-spin rounded-full border-2 border-black border-t-transparent" />
                              ) : (
                                "Submit Answers"
                              )}
                            </button>
                          </form>
                        ) : (
                          // Quiz Results view
                          <div className="space-y-8">
                            <div className="bg-[#EFECE6] dark:bg-[#1E1E1E] border-2 border-black dark:border-white p-6 rounded-2xl flex flex-col items-center justify-center text-center shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
                              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest font-mono">Score Achieved</span>
                              <h3 className="text-4xl font-black text-black dark:text-white mt-2">
                                {quizResult.score}%
                              </h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 font-semibold">
                                You correctly answered {quizResult.correct_count} out of {quizResult.total_count} questions.
                              </p>
                            </div>

                            <div className="space-y-6">
                              <h3 className="text-sm font-bold text-black dark:text-white">Review Question Results</h3>
                              
                              {quizResult.results.map((res, idx) => (
                                <div 
                                  key={res.id} 
                                  className={`p-6 rounded-2xl border-2 ${
                                    res.correct 
                                      ? "border-black dark:border-white bg-emerald-100/50 dark:bg-emerald-950/20" 
                                      : "border-black dark:border-white bg-red-100/50 dark:bg-red-950/20"
                                  } space-y-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]`}
                                >
                                  <div className="flex items-start justify-between gap-4">
                                    <h4 className="text-sm font-bold text-black dark:text-white leading-relaxed">
                                      {idx + 1}. {res.question}
                                    </h4>
                                    <span className={`flex-shrink-0 inline-flex items-center rounded-lg border border-black dark:border-white px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-white dark:bg-[#242424] ${
                                      res.correct 
                                        ? "text-[#059669] dark:text-[#10B981]" 
                                        : "text-red-500 dark:text-red-400"
                                    }`}>
                                      {res.correct ? "Correct" : "Incorrect"}
                                    </span>
                                  </div>

                                  <div className="text-xs space-y-2">
                                    <p className="text-slate-500 dark:text-slate-405">
                                      <span className="font-bold text-slate-700 dark:text-slate-400 uppercase tracking-wider text-[9px]">Your Answer:</span>{" "}
                                      <span className={res.correct ? "text-emerald-700 dark:text-emerald-400 font-semibold" : "text-red-650 dark:text-red-400 font-semibold"}>
                                        {res.user_answer || "[Not Answered]"}
                                      </span>
                                    </p>
                                    {!res.correct && (
                                      <p className="text-slate-500 dark:text-slate-405">
                                        <span className="font-bold text-slate-700 dark:text-slate-400 uppercase tracking-wider text-[9px]">Correct Answer:</span>{" "}
                                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{res.correct_answer}</span>
                                      </p>
                                    )}
                                    <div className="mt-4 pt-3 border-t-2 border-black/10 dark:border-white/10">
                                      <p className="text-slate-800 dark:text-slate-200 leading-relaxed font-medium">
                                        <span className="font-bold text-slate-600 dark:text-slate-400 uppercase block text-[9px] tracking-wider mb-1 font-mono">
                                          Tutor Explanation
                                        </span>
                                        {res.explanation}
                                      </p>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>

                            <button
                              onClick={() => setQuizResult(null)}
                              className="inline-flex w-full items-center justify-center rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white py-3 text-xs font-bold text-black dark:text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition h-11"
                            >
                              Retake Quiz
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      // Flashcards sub-tab panel view
                      <div className="space-y-6">
                        {loadingFlashcards ? (
                          <div className="bg-white dark:bg-[#242424] border-2 border-black h-64 rounded-3xl animate-pulse" />
                        ) : flashcards.length === 0 ? (
                          <div className="bg-white dark:bg-[#242424] border-2 border-black dark:border-white p-12 rounded-3xl text-center shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
                            <h4 className="text-sm font-bold text-black dark:text-white">Flashcards Generator</h4>
                            <p className="text-xs text-slate-500 mt-2">Could not generate concept flashcards. Please reload this section.</p>
                          </div>
                        ) : (
                          <div className="space-y-6">
                            {/* Flipping Card Container */}
                            <div 
                              onClick={() => setIsCardFlipped(!isCardFlipped)}
                              className="w-full aspect-[7/4] bg-white dark:bg-[#242424] border-4 border-black dark:border-white rounded-3xl shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] dark:shadow-[8px_8px_0px_0px_rgba(255,255,255,1)] flex flex-col items-center justify-center p-8 text-center cursor-pointer select-none transition-all duration-300 hover:scale-[1.01]"
                            >
                              {!isCardFlipped ? (
                                <div className="space-y-4">
                                  <span className="text-[9px] font-bold bg-[#FEF08A] border-2 border-black px-2 py-0.5 rounded uppercase tracking-wider text-black">
                                    Concept Term
                                  </span>
                                  <h3 className="text-xl sm:text-2xl font-black text-black dark:text-white">
                                    {flashcards[currentCardIdx]?.front}
                                  </h3>
                                  <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-6">
                                    Click card to reveal definition
                                  </p>
                                </div>
                              ) : (
                                <div className="space-y-4">
                                  <span className="text-[9px] font-bold bg-[#D1FAE5] border-2 border-black px-2 py-0.5 rounded uppercase tracking-wider text-[#059669]">
                                    Explanation
                                  </span>
                                  <p className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 leading-relaxed max-w-lg">
                                    {flashcards[currentCardIdx]?.back}
                                  </p>
                                  <p className="text-[10px] text-emerald-600 dark:text-[#10B981] uppercase tracking-widest mt-6">
                                    Click card to flip back
                                  </p>
                                </div>
                              )}
                            </div>

                            {/* Deck Navigation Controls */}
                            <div className="flex items-center justify-between mt-6">
                              <button
                                type="button"
                                disabled={currentCardIdx === 0}
                                onClick={() => {
                                  setCurrentCardIdx(currentCardIdx - 1);
                                  setIsCardFlipped(false);
                                }}
                                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white px-4 py-2.5 text-xs font-bold text-black dark:text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition h-9.5 disabled:opacity-50"
                              >
                                Previous
                              </button>
                              
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 font-mono">
                                Card {currentCardIdx + 1} of {flashcards.length}
                              </span>

                              <button
                                type="button"
                                disabled={currentCardIdx === flashcards.length - 1}
                                onClick={() => {
                                  setCurrentCardIdx(currentCardIdx + 1);
                                  setIsCardFlipped(false);
                                }}
                                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white px-4 py-2.5 text-xs font-bold text-black dark:text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition h-9.5 disabled:opacity-50"
                              >
                                Next
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Mind Map panel view */}
            {isMindMapOpen && course && (
              <div className="space-y-8 w-full max-w-4xl text-left">
                <div className="border-b-2 border-black dark:border-white pb-6 flex items-center justify-between flex-wrap gap-4">
                  <div>
                    <h2 className="text-2xl font-black text-black dark:text-white tracking-tight flex items-center gap-2">
                      <Map className="h-6 w-6 text-black dark:text-white" />
                      Interactive Syllabus Mind Map
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 font-medium">
                      A visual layout of your entire learning path. Click any lesson node below to load and read the lesson content directly.
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      onClick={handleExportJSON}
                      disabled={exportingType !== null}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white px-4 py-2.5 text-xs font-bold text-black dark:text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition h-9.5 disabled:opacity-50"
                    >
                      {exportingType === "json" ? "Exporting..." : "Export JSON"}
                    </button>
                    
                    <button
                      onClick={handleExportMarkdown}
                      disabled={exportingType !== null}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FEF08A] dark:bg-yellow-950/40 border-2 border-black dark:border-white px-4 py-2.5 text-xs font-bold text-black dark:text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition h-9.5 disabled:opacity-50"
                    >
                      {exportingType === "markdown" ? "Exporting..." : "Export Textbook (.md)"}
                    </button>
                  </div>
                </div>

                <div className="bg-white dark:bg-[#242424] border-4 border-black dark:border-white rounded-3xl p-6 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] dark:shadow-[8px_8px_0px_0px_rgba(255,255,255,1)] overflow-x-auto">
                  {/* Dynamic Interactive SVG Tree Renderer */}
                  <svg viewBox="0 0 1000 700" className="w-full min-w-[900px] h-auto block select-none">
                    {/* Define arrow marker */}
                    <defs>
                      <marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 0 L 10 5 L 0 10 z" fill="#0D0D0D" />
                      </marker>
                    </defs>

                    {/* Generate SVG elements dynamically based on syllabus */}
                    {(() => {
                      const courseX = 40;
                      const courseY = 350;
                      
                      const chCount = course.chapters.length || 1;
                      const chSpacing = 620 / (chCount + 1);
                      
                      const nodes: any[] = [];
                      const paths: any[] = [];

                      // Course node
                      nodes.push(
                        <g key="course-node">
                          <rect 
                            x={courseX} 
                            y={courseY - 25} 
                            width={160} 
                            height={50} 
                            rx={12} 
                            className="fill-[#FEF08A] stroke-black dark:stroke-white" 
                            strokeWidth={3}
                          />
                          <text 
                            x={courseX + 80} 
                            y={courseY + 5} 
                            textAnchor="middle" 
                            className="font-black text-[10px] fill-black uppercase tracking-wider font-mono"
                          >
                            {course.title.length > 20 ? course.title.substring(0, 18) + "..." : course.title}
                          </text>
                        </g>
                      );

                      course.chapters.forEach((ch, chIdx) => {
                        const chX = 300;
                        const chY = 50 + (chIdx + 1) * chSpacing;

                        // Connect Course -> Chapter with smooth bezier curve
                        paths.push(
                          <path 
                            key={`path-ch-${ch.id}`}
                            d={`M ${courseX + 160} ${courseY} C ${(courseX + 160 + chX) / 2} ${courseY}, ${(courseX + 160 + chX) / 2} ${chY}, ${chX} ${chY}`}
                            stroke={isDarkMode ? "#FFFFFF" : "#0D0D0D"}
                            strokeWidth={3}
                            fill="none"
                          />
                        );

                        // Chapter node
                        nodes.push(
                          <g key={`node-ch-${ch.id}`}>
                            <rect 
                              x={chX} 
                              y={chY - 20} 
                              width={150} 
                              height={40} 
                              rx={10} 
                              className="fill-[#EFECE6] dark:fill-[#1E1E1E] stroke-black dark:stroke-white" 
                              strokeWidth={3}
                            />
                            <text 
                              x={chX + 75} 
                              y={chY + 4} 
                              textAnchor="middle" 
                              className="font-bold text-[9px] fill-black dark:fill-white font-mono uppercase"
                            >
                              CH {ch.order_index}: {ch.title.substring(0, 16)}
                            </text>
                          </g>
                        );

                        // Get lessons list
                        const lessonsList: any[] = [];
                        ch.topics.forEach(t => {
                          t.lessons.forEach(l => {
                            lessonsList.push(l);
                          });
                        });

                        const lesCount = lessonsList.length || 1;
                        const lesSpacing = 160 / (lesCount + 1);

                        lessonsList.forEach((les, lesIdx) => {
                          const lesX = 570;
                          const lesY = chY - 80 + (lesIdx + 1) * lesSpacing;

                          // Connect Chapter -> Lesson with smooth bezier
                          paths.push(
                            <path 
                              key={`path-les-${les.id}`}
                              d={`M ${chX + 150} ${chY} C ${(chX + 150 + lesX) / 2} ${chY}, ${(chX + 150 + lesX) / 2} ${lesY}, ${lesX} ${lesY}`}
                              stroke={isDarkMode ? "#FFFFFF" : "#0D0D0D"}
                              strokeWidth={2}
                              strokeDasharray="4,4"
                              fill="none"
                            />
                          );

                          // Lesson node
                          nodes.push(
                            <g 
                              key={`node-les-${les.id}`}
                              onClick={() => loadLesson(les.id)}
                              className="cursor-pointer group"
                            >
                              <rect 
                                x={lesX} 
                                y={lesY - 18} 
                                width={220} 
                                height={36} 
                                rx={8} 
                                className={`stroke-black dark:stroke-white transition-all duration-150 ${
                                  les.completed 
                                    ? "fill-[#D1FAE5] dark:fill-emerald-950/40 group-hover:fill-[#A7F3D0]" 
                                    : "fill-white dark:fill-[#242424] group-hover:fill-slate-100 dark:group-hover:fill-slate-800"
                                }`}
                                strokeWidth={2.5}
                              />
                              <text 
                                x={lesX + 15} 
                                y={lesY + 4} 
                                className="font-bold text-[9px] fill-black dark:fill-white text-left font-mono"
                              >
                                {les.title.length > 32 ? les.title.substring(0, 30) + "..." : les.title}
                              </text>
                              {les.completed && (
                                <circle 
                                  cx={lesX + 205} 
                                  cy={lesY} 
                                  r={6} 
                                  className="fill-[#10B981] stroke-black dark:stroke-white" 
                                  strokeWidth={1.5}
                                />
                              )}
                            </g>
                          );
                        });
                      });

                      return (
                        <>
                          {paths}
                          {nodes}
                        </>
                      );
                    })()}
                  </svg>
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Right Sidebar AI Chat panel */}
        {isChatOpen && (
          <aside className="w-96 border-l-2 border-black dark:border-white bg-[#EFECE6] dark:bg-[#1E1E1E] text-black dark:text-white flex flex-col justify-between h-full relative z-20 flex-shrink-0">
            {/* Chat Header */}
            <div className="border-b-2 border-black dark:border-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-black dark:text-white animate-pulse" />
                <span className="font-bold text-[10px] uppercase tracking-wider text-black dark:text-white font-mono">AI Study Tutor</span>
              </div>
              <button 
                onClick={() => setChatOpen(false)}
                className="text-slate-700 dark:text-slate-400 hover:text-black dark:hover:text-white transition p-1 hover:bg-white/40 dark:hover:bg-black/40 border border-transparent hover:border-black dark:hover:border-white rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Chat Messages Log */}
            <div className="flex-grow p-4 overflow-y-auto space-y-4">
              {chatMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 p-6 space-y-3">
                  <BrainCircuit className="h-9 w-9 text-slate-600 dark:text-slate-400 animate-pulse" />
                  <p className="text-xs font-bold text-black dark:text-white uppercase tracking-wider">Ask CourseForge AI anything</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 max-w-[200px] leading-relaxed font-medium">
                    Explain topics, clarify syntax, or review code concepts directly inside your PDF course content.
                  </p>
                </div>
              ) : (
                chatMessages.map((msg, idx) => (
                  <div 
                    key={idx} 
                    className={`flex flex-col ${
                      msg.role === "user" ? "items-end text-right" : "items-start text-left"
                    }`}
                  >
                    <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest mb-1.5 px-1 font-mono">
                      {msg.role === "user" ? "You" : "Tutor"}
                    </span>
                    <div 
                      className={`rounded-2xl px-4 py-3 text-xs leading-relaxed max-w-[85%] border-2 border-black dark:border-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)] ${
                        msg.role === "user" 
                          ? "bg-white dark:bg-[#242424] text-black dark:text-white font-medium" 
                          : "bg-[#D1FAE5] dark:bg-emerald-950/40 text-black dark:text-white font-medium"
                      }`}
                    >
                      <div className="markdown-chat font-normal">
                        <ReactMarkdown>{msg.content}</ReactMarkdown>
                      </div>
                    </div>
                  </div>
                ))
              )}
              {isStreaming && (
                <div className="flex flex-col items-start text-left">
                  <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest mb-1.5 px-1 font-mono animate-pulse">
                    Tutor typing...
                  </span>
                  <div className="rounded-2xl px-4 py-3 text-xs leading-relaxed bg-white dark:bg-[#242424] border-2 border-black dark:border-white text-slate-600 dark:text-slate-350 font-bold shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)]">
                    <span className="inline-block h-1.5 w-1.5 animate-ping rounded-full bg-emerald-600 mr-2" />
                    Thinking...
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Input form */}
            <form onSubmit={handleSendMessage} className="border-t-2 border-black dark:border-white p-4 flex gap-2 bg-[#EFECE6] dark:bg-[#1E1E1E]">
              <input
                type="text"
                placeholder="Ask a question..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={isStreaming}
                className="flex-grow rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white px-4 py-3 text-xs text-black dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#10B981]"
              />
              <button
                type="submit"
                disabled={!chatInput.trim() || isStreaming}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#10B981] border-2 border-black dark:border-white text-black dark:text-white hover:bg-emerald-500 transition disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[1px] hover:translate-y-[1px]"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}
