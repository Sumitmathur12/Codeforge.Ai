import { create } from "zustand";

interface ChatMessage {
  id?: string;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
}

interface AppState {
  // Chat state
  isChatOpen: boolean;
  setChatOpen: (isOpen: boolean) => void;
  chatMessages: ChatMessage[];
  setChatMessages: (messages: ChatMessage[]) => void;
  addChatMessage: (msg: ChatMessage) => void;
  isStreaming: boolean;
  setStreaming: (streaming: boolean) => void;

  // Course processing state
  uploadProgress: number;
  setUploadProgress: (progress: number) => void;
  processingDocumentId: string | null;
  setProcessingDocumentId: (docId: string | null) => void;
  processingStatus: "idle" | "processing" | "ready" | "failed";
  setProcessingStatus: (status: "idle" | "processing" | "ready" | "failed") => void;

  // Active learning state
  currentLessonId: string | null;
  setCurrentLessonId: (lessonId: string | null) => void;
  completedLessons: string[];
  setCompletedLessons: (lessonIds: string[]) => void;
  toggleLessonCompleted: (lessonId: string) => void;

  // Theme state
  isDarkMode: boolean;
  toggleDarkMode: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  // Chat state
  isChatOpen: false,
  setChatOpen: (isOpen) => set({ isChatOpen: isOpen }),
  chatMessages: [],
  setChatMessages: (messages) => set({ chatMessages: messages }),
  addChatMessage: (msg) => set((state) => ({ chatMessages: [...state.chatMessages, msg] })),
  isStreaming: false,
  setStreaming: (streaming) => set({ isStreaming: streaming }),

  // Upload/Processing state
  uploadProgress: 0,
  setUploadProgress: (progress) => set({ uploadProgress: progress }),
  processingDocumentId: null,
  setProcessingDocumentId: (docId) => set({ processingDocumentId: docId }),
  processingStatus: "idle",
  setProcessingStatus: (status) => set({ processingStatus: status }),

  // Active learning state
  currentLessonId: null,
  setCurrentLessonId: (lessonId) => set({ currentLessonId: lessonId }),
  completedLessons: [],
  setCompletedLessons: (lessonIds) => set({ completedLessons: lessonIds }),
  toggleLessonCompleted: (lessonId) => set((state) => {
    const isCompleted = state.completedLessons.includes(lessonId);
    const completed = isCompleted
      ? state.completedLessons.filter((id) => id !== lessonId)
      : [...state.completedLessons, lessonId];
    return { completedLessons: completed };
  }),

  // Theme state
  isDarkMode: false,
  toggleDarkMode: () => set((state) => {
    const nextVal = !state.isDarkMode;
    if (typeof window !== "undefined") {
      if (nextVal) {
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.classList.remove("dark");
      }
    }
    return { isDarkMode: nextVal };
  }),
}));
