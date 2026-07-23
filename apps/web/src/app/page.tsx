"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  BookOpen,
  Sparkles,
  Brain,
  MessageSquareCode,
  Award,
  ArrowRight,
  Upload,
  FileText,
  CheckCircle,
  Play,
  Layers,
  MessageSquare,
  ShieldAlert,
} from "lucide-react";

export default function LandingPage() {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setIsAuthenticated(!!session);
      if (session) {
        router.push("/dashboard");
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setIsAuthenticated(!!session);
      if (session) {
        router.push("/dashboard");
      }
    });

    // Apply Bugster vanilla light background to body temporarily
    document.body.style.backgroundColor = "#FAF7F2";
    document.body.style.color = "#0D0D0D";

    return () => {
      // Revert styles when unmounting
      document.body.style.backgroundColor = "";
      document.body.style.color = "";
      subscription.unsubscribe();
    };
  }, [router]);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#0D0D0D] flex flex-col justify-between selection:bg-emerald-500/30 font-sans antialiased">
      {/* Soft background grid lines (retro grid) */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(13,13,13,0.02)_1px,transparent_1px),linear-gradient(to_bottom,rgba(13,13,13,0.02)_1px,transparent_1px)] bg-[size:3rem_3rem] pointer-events-none" />

      {/* Header */}
      <header className="relative border-b-2 border-[#0D0D0D] bg-[#FAF7F2]/90 backdrop-blur-md z-45 sticky top-0">
        <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-black border-2 border-black text-[#10B981] shadow-[2px_2px_0px_0px_rgba(16,185,129,0.2)]">
              <BookOpen className="h-4.5 w-4.5" />
            </div>
            <span className="font-extrabold text-sm tracking-tight text-black">
              CourseForge<span className="text-[#10B981] ml-0.5">.ai</span>
            </span>
          </div>

          <div className="flex items-center gap-4">
            {isAuthenticated === null ? (
              <div className="h-8 w-20 animate-pulse rounded-lg bg-black/10" />
            ) : isAuthenticated ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center justify-center rounded-xl border-2 border-black bg-[#10B981] px-5 py-2 text-xs font-bold text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all duration-150 h-9"
              >
                Go to Dashboard
              </Link>
            ) : (
              <div className="flex items-center gap-4">
                <Link
                  href="/login"
                  className="text-xs font-bold text-slate-600 hover:text-black transition"
                >
                  Sign In
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-xl border-2 border-black bg-black px-5 py-2 text-xs font-bold text-white shadow-[3px_3px_0px_0px_rgba(16,185,129,0.2)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all duration-150 h-9"
                >
                  Get Started
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Hero Container */}
      <main className="relative flex-grow flex flex-col items-center justify-center py-16 px-6 z-10">
        <div className="mx-auto max-w-6xl w-full space-y-16">
          {/* Bugster-styled Hero Block */}
          <section className="relative bg-[#EFECE6] border-2 border-[#0D0D0D] rounded-[28px] p-8 md:p-12 flex flex-col lg:flex-row items-center justify-between gap-12 shadow-[6px_6px_0px_0px_rgba(13,13,13,1)]">
            {/* Left Content column */}
            <div className="flex flex-col justify-center space-y-6 lg:w-1/2 text-left">
              <div className="inline-flex max-w-fit items-center gap-2 rounded-full border-2 border-black bg-[#FDE047] px-3.5 py-1 text-[9px] font-bold text-black uppercase tracking-wider">
                <Sparkles className="h-3 w-3 text-black" />
                Llama 3.3 Engine &bull; Instant Syllabus Forge
              </div>

              <h1 className="text-3xl sm:text-5xl md:text-5xl font-black text-[#0D0D0D] leading-[1.1] tracking-tight">
                Transform any PDF <br />
                into a structured <br />
                <span className="underline decoration-4 decoration-[#10B981] underline-offset-8">
                  Interactive Course
                </span>
              </h1>

              <p className="text-xs sm:text-sm text-slate-700 font-medium leading-relaxed max-w-lg">
                Upload textbooks, manuals, or research papers. Forge a
                comprehensive learning syllabus complete with structured lesson
                chapters, automated evaluation quizzes, and a dedicated AI
                companion.
              </p>

              <div className="pt-2 flex flex-col sm:flex-row gap-4">
                <Link
                  href="/login"
                  className="group inline-flex items-center justify-center gap-2 rounded-xl bg-[#10B981] border-2 border-black px-6 py-3 text-xs font-bold text-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all duration-150 h-11"
                >
                  Start Forging Free
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-white border-2 border-black px-6 py-3 text-xs font-bold text-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all duration-150 h-11"
                >
                  Watch Demo
                </Link>
              </div>
            </div>

            {/* Right Graphic column (Interactive Browser Mockup) */}
            <div className="w-full lg:w-1/2 relative">
              <div className="w-full bg-white border-2 border-[#0D0D0D] rounded-2xl shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] overflow-hidden">
                {/* Browser Tab bar */}
                <div className="bg-[#EFECE6] border-b-2 border-black px-4 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444] border border-black/30" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B] border border-black/30" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#10B981] border border-black/30" />
                  </div>
                  <div className="bg-white border border-black/35 rounded px-4 py-0.5 text-[9px] font-mono text-slate-500 w-56 text-center truncate">
                    workspace/syllabus.pdf
                  </div>
                  <span className="w-6" />
                </div>

                {/* Upload Workspace Preview */}
                <div className="p-6 space-y-4 bg-white">
                  <div className="border-2 border-dashed border-[#0D0D0D] rounded-xl p-6 text-center bg-[#FAF7F2]">
                    <Upload className="h-7 w-7 mx-auto text-emerald-600 mb-2" />
                    <p className="text-xs font-bold text-black">
                      javascript_handbook.pdf
                    </p>
                    <p className="text-[10px] text-slate-500 mt-1">
                      267 Pages &bull; Upload Complete
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[9px] font-bold text-slate-500 uppercase tracking-wide">
                      <span>Forging Chapters Outline...</span>
                      <span className="text-[#059669]">100% Ready</span>
                    </div>
                    <div className="w-full h-2 bg-[#FAF7F2] border-2 border-black rounded-full overflow-hidden">
                      <div className="w-full h-full bg-[#10B981] rounded-full" />
                    </div>
                  </div>

                  {/* Generated Log Snippet */}
                  <div className="bg-black/95 text-[#A7F3D0] rounded-xl p-4 font-mono text-[9px] text-left leading-relaxed border-2 border-black space-y-1">
                    <p className="text-slate-400">
                      &gt; [SYSTEM] Parsing PDF textbook data...
                    </p>
                    <p className="text-slate-400">
                      &gt; [ENGINE] Segmenting 267 pages into chunks...
                    </p>
                    <p>&gt; [LLM] Mapping 12 learning chapters...</p>
                    <p className="text-emerald-400">
                      &gt; [SUCCESS] Course Outline Generated: 14 chapters, 42
                      topics, 84 lessons!
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Logo Cloud Section */}
          <section className="text-center space-y-6 pt-4">
            <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
              Empowering autonomous learners worldwide
            </h3>
          </section>

          {/* Bento Features Grid */}
          <section className="space-y-10 pt-8">
            <div className="text-center space-y-2">
              <h2 className="text-2xl font-black text-black">
                Curriculum Generation Re-Engineered
              </h2>
              <p className="text-xs text-slate-600 max-w-md mx-auto font-medium">
                No token constraints, no truncated outlines. Read less, retain
                more, forge ahead.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
              {/* Feat 1 */}
              <div className="bg-[#D1FAE5] border-2 border-[#0D0D0D] rounded-2xl p-6 text-left space-y-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:-translate-y-0.5 transition duration-150">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white border-2 border-black text-black">
                  <Brain className="h-4.5 w-4.5" />
                </div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-black">
                  Multi-Phase AI Engine
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed font-medium">
                  Intelligent segment chunking dynamically writes comprehensive
                  course outline structures, chapters, and topics based on your
                  document length.
                </p>
              </div>

              {/* Feat 2 */}
              <div className="bg-[#E0F2FE] border-2 border-[#0D0D0D] rounded-2xl p-6 text-left space-y-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:-translate-y-0.5 transition duration-150">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white border-2 border-black text-black">
                  <MessageSquareCode className="h-4.5 w-4.5" />
                </div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-black">
                  Contextual AI Tutor
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed font-medium">
                  A side companion chatbot scoped to your syllabus pages. Ask
                  question definitions, clarify coding examples, and evaluate
                  lesson key takeaways.
                </p>
              </div>

              {/* Feat 3 */}
              <div className="bg-[#F3E8FF] border-2 border-[#0D0D0D] rounded-2xl p-6 text-left space-y-4 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:-translate-y-0.5 transition duration-150">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white border-2 border-black text-black">
                  <Award className="h-4.5 w-4.5" />
                </div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-black">
                  Interactive Quizzes
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed font-medium">
                  Evaluates text retention at the end of each chapter.
                  Auto-generates MCQs, True/False, and short-answers with
                  immediate score calculation.
                </p>
              </div>
            </div>
          </section>

          {/* Interactive Feature Showroom (Mock Course Reader) */}
          <section className="bg-white border-2 border-[#0D0D0D] rounded-[28px] p-6.5 shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] space-y-6">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-4 border-b-2 border-black">
              <div className="text-left space-y-1">
                <h3 className="text-lg font-black text-black flex items-center gap-2">
                  <Layers className="h-5 w-5 text-emerald-600" />
                  CourseForged Learning Workspace
                </h3>
                <p className="text-xs text-slate-550 font-medium">
                  A natural, aesthetic study dashboard designed for
                  distraction-free learning.
                </p>
              </div>
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-xl border-2 border-black bg-[#FDE047] px-5 py-2 text-xs font-bold text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all duration-150 h-9"
              >
                Join Workspace
              </Link>
            </div>

            {/* Simulated Workspace Columns */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6 text-left">
              {/* Column 1: Chapter Outline */}
              <div className="border-2 border-black rounded-xl p-4 bg-[#FAF7F2] space-y-4">
                <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest font-mono">
                  Syllabus
                </h4>
                <div className="space-y-2 text-xs">
                  <div className="p-2 border-2 border-black bg-white font-bold rounded-lg truncate">
                    1. Introduction to JS
                  </div>
                  <div className="p-2 border border-black/10 text-slate-500 rounded-lg truncate">
                    2. Variables & Scopes
                  </div>
                  <div className="p-2 border border-black/10 text-slate-500 rounded-lg truncate">
                    3. Arrow Functions
                  </div>
                  <div className="p-2 border border-black/10 text-slate-500 rounded-lg truncate">
                    4. Objects & Classes
                  </div>
                </div>
              </div>

              {/* Column 2 & 3: Lesson content */}
              <div className="md:col-span-2 border-2 border-black rounded-xl p-5 bg-white space-y-4">
                <h4 className="text-xs font-bold text-black">
                  History of JavaScript & Evolution
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed font-light">
                  JavaScript was created by Brendan Eich in 1995. Originally
                  designed to make web pages alive, it has evolved into a highly
                  versatile multi-paradigm runtime backing modern applications.
                </p>
                <div className="bg-slate-950 text-slate-200 p-3 rounded-lg font-mono text-[9px] border-2 border-black leading-relaxed">
                  {"const greet = (user) => `Hello, ${user}!`;"}
                </div>
              </div>

              {/* Column 4: Chatbot Companion */}
              <div className="border-2 border-black rounded-xl p-4 bg-[#FAF7F2] flex flex-col justify-between h-48">
                <div>
                  <h5 className="text-[9px] font-bold text-slate-500 uppercase tracking-widest font-mono flex items-center gap-1">
                    <MessageSquare className="h-3 w-3 text-emerald-600" />
                    AI Study Companion
                  </h5>
                  <div className="mt-2.5 text-[9px] bg-white border border-black/35 rounded-lg p-2 leading-relaxed">
                    <strong>Tutor:</strong> Eich wrote JS in just 10 days! Let
                    me know if you want to test scopes.
                  </div>
                </div>
                <div className="border border-black/25 rounded-lg bg-white p-1 flex justify-between items-center text-[9px] text-slate-400">
                  <span>Type message...</span>
                  <span className="text-xs text-black font-bold">↵</span>
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t-2 border-[#0D0D0D] bg-[#FAF7F2] py-8 text-center text-[10px] text-slate-650 relative z-10 font-mono tracking-wider uppercase">
        <p>
          © {new Date().getFullYear()} CourseForge AI &bull; Deep Learning
          Accelerator
        </p>
      </footer>
    </div>
  );
}
