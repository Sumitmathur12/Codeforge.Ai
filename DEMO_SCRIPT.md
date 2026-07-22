# CourseForge AI - 5-Minute Presentation Script

This script walks you through presenting every major capability of CourseForge AI in under 5 minutes.

---

## Preparation
1. Start the FastAPI backend: `python -m app.main` in `apps/api`.
2. Run the Next.js dev server: `npm run dev` in `apps/web`.
3. Seed the database (recommended): `python seed_demo.py` in `apps/api` (this preloads content so you don't have to wait for AI generation during a live pitch).
4. Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Click Path Walkthrough

### 1. Landing Page & Login (1 Minute)
*   **Action**: Point out the modern dark-themed hero landing page. Mention the stack (Next.js 14, Tailwind, FastAPI, Supabase with pgvector, and Groq).
*   **Action**: Click the **Start Forging Free** button.
*   **Action**: Register a new user using a test email/password, or type credentials of an existing account and click **Sign In**.
*   **Result**: You are redirected to the **Student Dashboard**.

### 2. Dashboard Shell & Upload (1 Minute)
*   **Action**: Highlight the dynamic statistics cards (Active Courses, Lessons Finished, Average Progress).
*   **Action**: Point to the **My Courses** section showing the pre-seeded demo courses (like "Introduction to Artificial Intelligence" and "Modern Web Development Fundamentals").
*   **Action**: (Optional/Showcase) Drag and drop a small PDF file onto the dashed upload dropzone. Explain that a background worker parsing task is triggered, chunking the pages and preparing the AI course outline.
*   **Action**: Point to the status loader bar in the dropzone showing syllabus creation updates.

### 3. Study Course Reader (1.5 Minutes)
*   **Action**: Click on the **Modern Web Development Fundamentals** course card.
*   **Result**: The Course Reader layout opens, showing a collapsible table of contents sidebar on the left and the main study pane in the center.
*   **Action**: Click through the lessons (e.g. *Semantic HTML5*). Show off the tabs:
    *   **Content**: Scroll through the rendered Markdown syllabus text.
    *   **Tutor Notes**: Highlight specific tips.
    *   **Examples**: Point to the card list of real-world use-cases.
    *   **Summary**: Review the takeaways.
*   **Action**: Click the **Mark Complete** button in the top right.
*   **Result**: A green checkmark instantly appears next to the lesson in the left sidebar, and the main page navigation switches.

### 4. Interactive Chapter Quiz (0.5 Minute)
*   **Action**: Scroll down the sidebar and click on the **Chapter Quiz** button.
*   **Result**: The quiz panel opens in the center.
*   **Action**: Select answers for the MCQ radio buttons and True/False toggles, then fill out the short answer prompt.
*   **Action**: Click **Submit Answers**.
*   **Result**: The interface instantly updates to display your score (e.g. `80%`), marking answers in green (correct) or red (incorrect), and shows the Tutor's detailed conceptual explanations.

### 5. Scoped AI Chat Companion (1 Minute)
*   **Action**: Click the **AI Tutor Chat** button in the top right of the navigation header.
*   **Result**: The right-side Chat Sidebar slides open, showing history logs.
*   **Action**: Type a question in the chat input, for example: *"Can you explain why search engines prefer Semantic HTML?"* and press Enter.
*   **Result**: The AI Companion fetches matching PDF text chunks in the database (RAG) and streams the response token-by-token.
*   **Action**: Type *"generate a quick quiz question for me"* and submit. The tutor asks a contextual question right in the chat context.
*   **Action**: Log out of the sidebar card to end the demo.
