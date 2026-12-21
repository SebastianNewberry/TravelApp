export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:3000";

export const AI_API_BASE_URL =
  process.env.EXPO_PUBLIC_AI_API_URL?.replace(/\/$/, "") || API_BASE_URL;
