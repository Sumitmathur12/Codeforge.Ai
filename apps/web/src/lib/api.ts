import { supabase } from "./supabase";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function apiFetch(path: string, options: RequestInit = {}) {
  // Get active session token from Supabase Auth
  const { data: { session } } = await supabase.auth.getSession();
  let token = session?.access_token || null;
  
  // Sandbox mode fallback
  if (!token && typeof window !== "undefined") {
    token = localStorage.getItem("cf_mock_token");
  }
  
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  
  const cleanUrl = `${API_BASE_URL}${path}`.replace(/([^:])\/\/+/g, "$1/");
  const response = await fetch(cleanUrl, {
    ...options,
    headers,
  });
  
  if (response.status === 401) {
    // Session is invalid or expired
    console.warn("API request returned 401 Unauthorized.");
  }
  
  return response;
}

export async function apiFetchJson(path: string, options: RequestInit = {}) {
  const response = await apiFetch(path, options);
  if (!response.ok) {
    const errorBody = await response.text();
    let errorMessage = `API Error (${response.status})`;
    try {
      const parsed = JSON.parse(errorBody);
      errorMessage = parsed.detail || errorMessage;
    } catch {
      errorMessage = errorBody || errorMessage;
    }
    throw new Error(errorMessage);
  }
  return response.json();
}
