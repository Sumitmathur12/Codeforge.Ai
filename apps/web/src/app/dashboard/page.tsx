"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { apiFetch, apiFetchJson } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { 
  BookOpen, LogOut, UploadCloud, FileText, Compass, 
  BrainCircuit, CheckCircle, BarChart3, AlertCircle, RefreshCw,
  Search, Flame, Trophy, Calendar
} from "lucide-react";

interface CourseItem {
  id: string;
  title: string;
  description: string;
  difficulty: string;
  est_time_minutes: number;
  document_filename: string;
  completion_percentage: number;
  total_lessons: number;
  completed_lessons: number;
}

export default function DashboardPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [uploadError, setUploadError] = useState("");

  // Search & Streak states
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Quiz attempts state
  const [quizHistory, setQuizHistory] = useState<any[]>([]);
  const [loadingQuizHistory, setLoadingQuizHistory] = useState(false);

  // Dynamic statistics states
  const [studyTimeMinutes, setStudyTimeMinutes] = useState(0);
  const [studyStreak, setStudyStreak] = useState(0);

  const [documents, setDocuments] = useState<any[]>([]);
  const [loadingDocuments, setLoadingDocuments] = useState(true);
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  
  const { 
    processingDocumentId, 
    processingStatus, 
    uploadProgress,
    setProcessingDocumentId, 
    setProcessingStatus, 
    setUploadProgress,
    isDarkMode
  } = useAppStore();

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
  }, [isDarkMode]);

  useEffect(() => {
    // Check session
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) {
        router.push("/login");
      } else {
        setUserEmail(session.user.email || null);
        fetchCourses();
        fetchQuizHistory();
        fetchDashboardStats();
        fetchDocuments();
      }
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        router.push("/login");
      }
    });

    return () => {
      subscription.unsubscribe();
      document.body.style.backgroundColor = "";
      document.body.style.color = "";
    };
  }, [router]);

  // Polling for document processing status
  useEffect(() => {
    if (!processingDocumentId || processingStatus !== "processing") return;

    let intervalId = setInterval(async () => {
      try {
        const res = await apiFetchJson(`/documents/${processingDocumentId}/status`);
        if (res.status === "ready") {
          setProcessingStatus("ready");
          setProcessingDocumentId(null);
          setUploadProgress(0);
          fetchCourses(); // Reload course cards
          fetchQuizHistory(); // Reload quiz history
          fetchDashboardStats(); // Reload stats
          fetchDocuments(); // Reload documents

          setTimeout(() => {
            setProcessingStatus("idle");
          }, 4000);
        } else if (res.status === "failed") {
          setProcessingStatus("failed");
          setProcessingDocumentId(null);
          setUploadProgress(0);
          fetchDocuments(); // Reload documents
        }
      } catch (err) {
        console.error("Error checking document status:", err);
      }
    }, 2500);

    return () => clearInterval(intervalId);
  }, [processingDocumentId, processingStatus]);

  // Debounced search trigger
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }

    const delayDebounceFn = setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await apiFetchJson(`/courses/search?q=${encodeURIComponent(searchQuery)}`);
        setSearchResults(results);
      } catch (err) {
        console.error("Error searching courses:", err);
      } finally {
        setIsSearching(false);
      }
    }, 350);

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  const fetchCourses = async () => {
    setLoadingCourses(true);
    try {
      const data = await apiFetchJson("/courses");
      setCourses(data);
    } catch (err) {
      console.error("Error fetching courses:", err);
    } finally {
      setLoadingCourses(false);
    }
  };

  const fetchDocuments = async () => {
    setLoadingDocuments(true);
    try {
      const data = await apiFetchJson("/documents");
      setDocuments(data);
    } catch (err) {
      console.error("Error fetching documents:", err);
    } finally {
      setLoadingDocuments(false);
    }
  };

  const fetchQuizHistory = async () => {
    setLoadingQuizHistory(true);
    try {
      const data = await apiFetchJson("/quizzes/history/all");
      setQuizHistory(data);
    } catch (err) {
      console.error("Error fetching quiz history:", err);
    } finally {
      setLoadingQuizHistory(false);
    }
  };

  const fetchDashboardStats = async () => {
    try {
      const data = await apiFetchJson("/courses/stats");
      setStudyTimeMinutes(Math.round(data.total_study_seconds / 60));
      setStudyStreak(data.streak);
    } catch (err) {
      console.error("Error fetching stats:", err);
    }
  };

  const handleResumeLearning = async () => {
    try {
      const data = await apiFetchJson("/courses/resume");
      if (data.course_id && data.lesson_id) {
        router.push(`/courses/${data.course_id}?lesson=${data.lesson_id}`);
      } else {
        setUploadError("You don't have any generated courses yet. Please upload a PDF textbook above to get started!");
      }
    } catch (err) {
      console.error("Error resuming learning:", err);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push("/login");
  };

  const handleFileUpload = async (file: File) => {
    if (!file) return;
    
    setUploadError("");
    setProcessingStatus("processing");
    setUploadProgress(10); // Start progress bar animation
    
    const formData = new FormData();
    formData.append("file", file);
    
    try {
      setUploadProgress(40);
      const response = await apiFetch("/documents/upload", {
        method: "POST",
        body: formData,
      });
      
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || "Failed to upload document.");
      }
      
      const data = await response.json();
      setProcessingDocumentId(data.document_id);
      setUploadProgress(100);
    } catch (err: any) {
      setUploadError(err.message || "An error occurred during file upload.");
      setProcessingStatus("failed");
      setUploadProgress(0);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type === "application/pdf") {
        handleFileUpload(file);
      } else {
        setUploadError("Only PDF files are supported.");
      }
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileUpload(e.target.files[0]);
    }
  };

  // Stats calculation
  const totalLessonsCompleted = courses.reduce((sum, c) => sum + c.completed_lessons, 0);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "Recently";
    try {
      const d = new Date(dateStr);
      return isNaN(d.getTime()) ? "Recently" : d.toLocaleDateString();
    } catch {
      return "Recently";
    }
  };

  return (
    <div className="h-screen max-h-screen overflow-hidden bg-[#FAF7F2] dark:bg-[#121212] text-[#0D0D0D] dark:text-[#F5F5F5] flex selection:bg-emerald-500/20 font-sans antialiased relative">
      {/* Soft background grid lines */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(13,13,13,0.015)_1px,transparent_1px),linear-gradient(to_bottom,rgba(13,13,13,0.015)_1px,transparent_1px)] bg-[size:3rem_3rem] pointer-events-none" />

      {/* Sidebar Navigation */}
      <aside className="w-64 border-r-2 border-black dark:border-white bg-[#EFECE6] dark:bg-[#1E1E1E] text-black dark:text-white flex flex-col justify-between p-6 flex-shrink-0 z-20">
        <div className="space-y-8">
          {/* Logo */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-black border-2 border-black text-[#10B981] shadow-[2px_2px_0px_0px_rgba(16,185,129,0.2)]">
              <BookOpen className="h-4.5 w-4.5" />
            </div>
            <span className="font-extrabold text-sm tracking-tight text-black dark:text-white">
              CourseForge<span className="text-[#10B981] ml-0.5">.ai</span>
            </span>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1.5">
            <button className="flex w-full items-center gap-3 rounded-xl bg-[#FAF7F2] dark:bg-[#242424] border-2 border-black dark:border-white px-4 py-3 text-xs font-bold text-black dark:text-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)] hover:translate-y-[-1px] transition-all">
              <Compass className="h-4 w-4 text-emerald-600" />
              My Courses
            </button>
          </nav>
        </div>

        {/* User Card & Logout */}
        <div className="border-t-2 border-black/10 dark:border-white/10 pt-6 space-y-4">
          <div className="px-1 overflow-hidden">
            <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-bold">Student Account</p>
            <p className="text-xs font-semibold text-black dark:text-white truncate mt-1" title={userEmail || ""}>
              {userEmail || "student@courseforge.ai"}
            </p>
          </div>
          <button 
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl border-2 border-transparent hover:border-black dark:hover:border-white hover:bg-[#FAF7F2] dark:hover:bg-[#242424] px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-black dark:hover:text-white transition-all"
          >
            <LogOut className="h-4 w-4 text-red-500" />
            Log Out
          </button>
        </div>
      </aside>

      {/* Main Panel Content */}
      <main className="flex-grow p-8 overflow-y-auto max-w-6xl z-10">
        
        {/* Welcome Section */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div className="text-left">
            <h1 className="text-2xl font-black text-black dark:text-white tracking-tight">Student Dashboard</h1>
            <p className="text-slate-500 dark:text-slate-400 text-xs mt-1 leading-relaxed font-medium">Manage generated courses and track your study progression.</p>
          </div>
          
          <div className="flex items-center gap-3">
            <button
              onClick={handleResumeLearning}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FEF08A] dark:bg-yellow-950/40 border-2 border-black dark:border-white px-4 py-2.5 text-xs font-bold text-black dark:text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all h-10 flex-shrink-0 font-sans"
            >
              <Compass className="h-4 w-4" />
              Resume Learning
            </button>

            <button 
              onClick={() => {
                fetchCourses();
                fetchQuizHistory();
                fetchDashboardStats();
                fetchDocuments();
              }} 
              className="p-2.5 border-2 border-black dark:border-white bg-white dark:bg-[#242424] hover:bg-slate-50 dark:hover:bg-neutral-800 rounded-xl text-black dark:text-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:shadow-[3px_3px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all h-10 w-10 flex items-center justify-center"
              title="Refresh Data"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="mb-8 relative max-w-md">
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-slate-500" />
            </span>
            <input
              type="text"
              placeholder="Search chapters, topics, lessons..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-white dark:bg-[#242424] border-2 border-black dark:border-white rounded-xl text-black dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#10B981] transition font-medium"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-0 pr-4 flex items-center text-xs font-bold text-slate-500 hover:text-black dark:text-slate-400 dark:hover:text-white"
              >
                Clear
              </button>
            )}
          </div>

          {/* Search Results Dropdown Panel */}
          {searchQuery && (
            <div className="absolute z-30 w-full mt-2 bg-white dark:bg-[#242424] border-2 border-black dark:border-white rounded-2xl shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] dark:shadow-[6px_6px_0px_0px_rgba(255,255,255,1)] p-4 space-y-3 max-h-80 overflow-y-auto">
              <div className="flex items-center justify-between text-[9px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
                <span>Search Matches</span>
                <span>{isSearching ? "Searching..." : `${searchResults.length} matches`}</span>
              </div>

              {searchResults.length === 0 && !isSearching ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">No matching lessons found.</p>
              ) : (
                <div className="space-y-2">
                  {searchResults.map((res, i) => (
                    <div 
                      key={i}
                      onClick={() => router.push(`/courses/${res.course_id}?lesson=${res.lesson_id}`)}
                      className="p-3 rounded-xl hover:bg-[#EFECE6]/50 dark:hover:bg-[#1E1E1E]/50 border border-transparent hover:border-black/15 dark:hover:border-white/15 cursor-pointer transition text-left"
                    >
                      <div className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">
                        {res.course_title} &bull; {res.chapter_title}
                      </div>
                      <h4 className="text-xs font-bold text-black dark:text-white mt-1">{res.title}</h4>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5 font-light">{res.snippet}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bento Statistics Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-5 mb-8">
          <div className="bg-[#D1FAE5] dark:bg-emerald-950/40 border-2 border-black dark:border-white rounded-2xl p-5 flex items-center gap-4.5 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white text-black dark:text-white">
              <BrainCircuit className="h-5 w-5" />
            </div>
            <div className="text-left">
              <p className="text-[10px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">Active Courses</p>
              <h2 className="text-xl font-black text-black dark:text-white mt-0.5">{courses.length}</h2>
            </div>
          </div>

          <div className="bg-[#E0F2FE] dark:bg-sky-950/40 border-2 border-black dark:border-white rounded-2xl p-5 flex items-center gap-4.5 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white text-black dark:text-white">
              <CheckCircle className="h-5 w-5" />
            </div>
            <div className="text-left">
              <p className="text-[10px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">Lessons Finished</p>
              <h2 className="text-xl font-black text-black dark:text-white mt-0.5">{totalLessonsCompleted}</h2>
            </div>
          </div>

          <div className="bg-[#F3E8FF] dark:bg-purple-950/40 border-2 border-black dark:border-white rounded-2xl p-5 flex items-center gap-4.5 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white text-black dark:text-white">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div className="text-left">
              <p className="text-[10px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">Time Studied</p>
              <h2 className="text-xl font-black text-black dark:text-white mt-0.5">{studyTimeMinutes} min</h2>
            </div>
          </div>

          <div className="bg-[#FEF08A] dark:bg-yellow-950/40 border-2 border-black dark:border-white rounded-2xl p-5 flex items-center gap-4.5 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white dark:bg-[#242424] border-2 border-black dark:border-white text-black dark:text-white">
              <Flame className="h-5 w-5" />
            </div>
            <div className="text-left">
              <p className="text-[10px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">Study Streak</p>
              <h2 className="text-xl font-black text-black dark:text-white mt-0.5">
                {studyStreak} Day{studyStreak !== 1 ? "s" : ""}
              </h2>
            </div>
          </div>
        </section>

        {/* Upload Zone */}
        <section className="bg-white dark:bg-[#1E1E1E] border-2 border-dashed border-black dark:border-white rounded-[24px] p-8 mb-8 text-center relative hover:bg-slate-50 dark:hover:bg-[#242424] transition duration-300 shadow-[4px_4px_0px_0px_rgba(13,13,13,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
          <div 
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className="flex flex-col items-center justify-center cursor-pointer"
            onClick={() => fileInputRef.current?.click()}
          >
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleFileInputChange}
              accept=".pdf" 
              className="hidden"
            />
            
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FAF7F2] dark:bg-[#242424] text-[#10B981] border-2 border-black dark:border-white mb-4 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)]">
              <UploadCloud className="h-5.5 w-5.5 text-black dark:text-white" />
            </div>
            
            <h3 className="text-sm font-bold text-black dark:text-white">Upload Textbook PDF</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm font-medium">
              Drag & drop your study PDF textbook, notes, or paper (Max 50MB) or <span className="text-emerald-700 underline font-bold">browse files</span>.
            </p>
          </div>

          {/* Upload Progress/Status */}
          {processingStatus === "processing" && (
            <div className="mt-6 max-w-sm mx-auto space-y-3">
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 font-bold">
                <span className="flex items-center gap-2">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-600 animate-spin" />
                  Generating course chapters syllabus...
                </span>
                <span>{uploadProgress > 0 ? `${uploadProgress}%` : "In Queue"}</span>
              </div>
              <div className="w-full h-3 bg-[#EFECE6] dark:bg-[#242424] border-2 border-black dark:border-white rounded-full overflow-hidden">
                <div 
                  className="h-full bg-[#10B981] transition-all duration-300" 
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {processingStatus === "ready" && (
            <div className="mt-6 max-w-sm mx-auto rounded-xl bg-emerald-100 dark:bg-emerald-950/20 border-2 border-black dark:border-white p-3.5 flex items-center gap-3 text-left shadow-[2px_2px_0px_0px_rgba(0,0,0,0.05)]">
              <CheckCircle className="h-4.5 w-4.5 text-[#059669] flex-shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-black dark:text-white">Course Generated Successfully!</h4>
                <p className="text-[10px] text-slate-550 dark:text-slate-400">Your custom learning syllabus is ready. View it below.</p>
              </div>
            </div>
          )}

          {processingStatus === "failed" && (
            <div className="mt-6 max-w-sm mx-auto rounded-xl bg-red-100 dark:bg-red-950/20 border-2 border-black dark:border-white p-3.5 flex items-center gap-3 text-left shadow-[2px_2px_0px_0px_rgba(0,0,0,0.05)]">
              <AlertCircle className="h-4.5 w-4.5 text-red-700 flex-shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-black dark:text-white">Generation Failed</h4>
                <p className="text-[10px] text-slate-550 dark:text-slate-400">
                  {uploadError || "An error occurred parsing the PDF document."}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Two-Column Course & Quiz Dashboard */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Column 1: Courses list (takes 2 cols) */}
          <div className="lg:col-span-2 space-y-5">
            <h2 className="text-sm font-bold text-[#0D0D0D] dark:text-white tracking-tight flex items-center gap-2.5 text-left">
              <FileText className="h-4.5 w-4.5 text-slate-500" />
              My Learning Courses
            </h2>

            {loadingCourses ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {[1, 2].map((i) => (
                  <div key={i} className="bg-[#EFECE6] dark:bg-[#1E1E1E] border-2 border-black dark:border-white h-48 rounded-2xl animate-pulse" />
                ))}
              </div>
            ) : courses.length === 0 ? (
              <div className="bg-white dark:bg-[#1E1E1E] border-2 border-black dark:border-white rounded-[24px] p-12 text-center shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
                <div className="text-slate-500 mb-4 flex justify-center">
                  <BrainCircuit className="h-10 w-10 text-slate-700 dark:text-slate-350" />
                </div>
                <h3 className="text-xs font-bold text-black dark:text-white uppercase tracking-wider">No courses generated yet</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto mt-1.5 leading-relaxed font-light">
                  Upload your first study PDF above to automatically generate a structured learning course!
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {courses.map((course) => (
                  <article 
                    key={course.id} 
                    className="bg-[#EFECE6] dark:bg-[#1E1E1E] rounded-2xl p-5 border-2 border-black dark:border-white shadow-[4px_4px_0px_0px_rgba(13,13,13,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] transition-all cursor-pointer group flex flex-col justify-between text-left"
                    onClick={() => router.push(`/courses/${course.id}`)}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex rounded-lg bg-white dark:bg-[#242424] border border-black dark:border-white px-2 py-0.5 text-[9px] font-bold text-slate-700 dark:text-slate-350 uppercase tracking-wide">
                          {course.difficulty}
                        </span>
                        <span className="text-[9px] text-slate-500 dark:text-slate-400 flex items-center gap-1 max-w-[120px] truncate" title={course.document_filename}>
                          <FileText className="h-3 w-3 flex-shrink-0" />
                          {course.document_filename}
                        </span>
                      </div>

                      <h3 className="text-sm font-black text-black dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-450 transition truncate">
                        {course.title}
                      </h3>
                      
                      <p className="text-[11px] text-slate-700 dark:text-slate-300 line-clamp-2 h-8 leading-relaxed font-light">
                        {course.description}
                      </p>
                    </div>

                    <div className="border-t-2 border-black/10 dark:border-white/10 mt-5 pt-4 space-y-3">
                      <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <span>
                          {course.completed_lessons} / {course.total_lessons} completed
                        </span>
                        <span className="font-bold text-emerald-700">{course.completion_percentage}%</span>
                      </div>

                      <div className="w-full h-2.5 bg-white dark:bg-[#242424] border border-black dark:border-white rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-[#10B981] rounded-full transition-all duration-500" 
                          style={{ width: `${course.completion_percentage}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between pt-0.5">
                        <span className="text-[9px] text-slate-500 dark:text-slate-400 font-mono uppercase font-semibold">{course.est_time_minutes} min duration</span>
                        <span className="text-[10px] font-bold text-emerald-700 flex items-center gap-0.5 group-hover:underline">
                          Start Learning →
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Column 2: Quiz Attempts / Scoreboard */}
          <div className="space-y-5">
            <h2 className="text-sm font-bold text-[#0D0D0D] dark:text-white tracking-tight flex items-center gap-2.5 text-left">
              <Trophy className="h-4.5 w-4.5 text-slate-500" />
              Quiz Scoreboard
            </h2>

            <div className="bg-white dark:bg-[#1E1E1E] border-2 border-black dark:border-white rounded-[24px] p-5 space-y-4 shadow-[4px_4px_0px_0px_rgba(13,13,13,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
              <div className="flex items-center justify-between pb-1 border-b-2 border-black/10 dark:border-white/10">
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Attempt History</span>
                <span className="text-[9px] bg-[#EFECE6] dark:bg-[#242424] border border-black/15 dark:border-white/15 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-md font-mono font-bold">Log</span>
              </div>

              {loadingQuizHistory ? (
                <div className="space-y-3 animate-pulse">
                  {[1, 2].map((i) => (
                    <div key={i} className="h-12 bg-[#EFECE6] dark:bg-[#242424] rounded-xl" />
                  ))}
                </div>
              ) : quizHistory.length === 0 ? (
                <div className="text-center py-6 text-slate-500 space-y-2">
                  <Trophy className="h-7 w-7 mx-auto text-slate-500/60" />
                  <p className="text-xs font-bold text-black dark:text-white">No quizzes attempted yet</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 max-w-[180px] mx-auto leading-relaxed font-light">
                    Complete chapters and take chapter quizzes to populate your scoreboard!
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 text-left">
                  {quizHistory.slice(0, 5).map((attempt) => (
                    <div 
                      key={attempt.id} 
                      onClick={() => router.push(`/courses/${attempt.quiz_id}`)}
                      className="p-3 bg-[#EFECE6]/50 dark:bg-[#242424]/50 border border-black/10 dark:border-white/10 hover:border-black dark:hover:border-white rounded-xl flex items-center justify-between transition cursor-pointer"
                    >
                      <div className="min-w-0 pr-2">
                        <h4 className="text-xs font-bold text-black dark:text-white truncate max-w-[140px]" title={attempt.chapter_title}>
                          {attempt.chapter_title}
                        </h4>
                        <div className="flex items-center gap-1 text-[9px] text-slate-500 dark:text-slate-400 mt-0.5">
                          <Calendar className="h-2.5 w-2.5" />
                          <span>{formatDate(attempt.attempted_at)}</span>
                        </div>
                      </div>
                      
                      <div className="text-right flex-shrink-0">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border-2 border-black dark:border-white bg-white dark:bg-[#242424] ${
                          attempt.score >= 80 
                            ? "text-[#059669]"
                            : attempt.score >= 50
                            ? "text-amber-700"
                            : "text-red-700"
                        }`}>
                          {Math.round(attempt.score)}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Recommendation panel */}
            <div className="bg-[#EFECE6] dark:bg-[#1E1E1E] border-2 border-black dark:border-white rounded-[24px] p-5 space-y-2.5 text-left shadow-[4px_4px_0px_0px_rgba(13,13,13,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
              <h3 className="text-[10px] font-bold text-black dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                <BrainCircuit className="h-4 w-4 text-emerald-700" />
                Study Recommendation
              </h3>
              <p className="text-[11px] text-slate-700 dark:text-slate-350 leading-relaxed font-medium font-sans">
                Consistency builds neural pathways! Review topics for 15 minutes each day and prompt the AI Study Tutor with open-ended questions about code syntax to accelerate mastery.
              </p>
            </div>
          </div>
        </div>

        {/* PDF Summarization Dashboard section */}
        <section className="mt-12 space-y-5">
          <h2 className="text-sm font-bold text-[#0D0D0D] dark:text-white tracking-tight flex items-center gap-2.5 text-left">
            <FileText className="h-4.5 w-4.5 text-slate-500" />
            PDF Textbooks Summary Dashboard
          </h2>
          
          {loadingDocuments ? (
            <div className="bg-[#EFECE6] dark:bg-[#1E1E1E] border-2 border-black dark:border-white h-24 rounded-2xl animate-pulse" />
          ) : documents.length === 0 ? (
            <div className="bg-white dark:bg-[#242424] border-2 border-black dark:border-white rounded-[24px] p-8 text-center shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)]">
              <p className="text-xs text-slate-500 font-medium">No documents uploaded yet.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {documents.map((doc) => (
                <div 
                  key={doc.id}
                  className="bg-white dark:bg-[#242424] border-2 border-black dark:border-white rounded-2xl p-5 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] dark:shadow-[4px_4px_0px_0px_rgba(255,255,255,1)] text-left space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4.5 w-4.5 text-slate-700 dark:text-slate-350" />
                        <h3 className="text-xs font-black text-black dark:text-white">{doc.filename}</h3>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider font-mono">
                        Uploaded {formatDate(doc.uploaded_at)} &bull; {doc.page_count || 0} pages
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className={`inline-flex rounded-lg border border-black dark:border-white px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide bg-white dark:bg-[#242424] ${
                        doc.status === "ready" 
                          ? "text-[#059669] dark:text-[#10B981]" 
                          : doc.status === "failed"
                          ? "text-red-500 dark:text-red-400"
                          : "text-amber-500 dark:text-amber-450 animate-pulse"
                      }`}>
                        {doc.status}
                      </span>
                      
                      <button
                        onClick={() => setExpandedDocId(expandedDocId === doc.id ? null : doc.id)}
                        className="inline-flex items-center justify-center rounded-xl bg-[#FAF7F2] dark:bg-[#1E1E1E] hover:bg-[#EFECE6]/50 border-2 border-black dark:border-white px-3 py-1.5 text-[10px] font-bold text-black dark:text-white shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)] hover:shadow-none hover:translate-x-[1px] hover:translate-y-[1px] transition-all"
                      >
                        {expandedDocId === doc.id ? "Hide Summary" : "View AI Summary"}
                      </button>
                    </div>
                  </div>

                  {expandedDocId === doc.id && (
                    <div className="p-4 bg-[#FAF7F2] dark:bg-[#1E1E1E] border-2 border-black dark:border-white rounded-xl space-y-2 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,1)]">
                      <h4 className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest font-mono">
                        AI Executive Summary Overview
                      </h4>
                      <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed font-normal whitespace-pre-wrap">
                        {doc.summary || "No executive summary available for this document."}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
