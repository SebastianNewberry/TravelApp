import { createAuthClient } from "better-auth/react";
import { expoClient } from "@better-auth/expo/client";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { API_BASE_URL } from "./config";

export const authClient = createAuthClient({
  baseURL: API_BASE_URL,
  plugins:
    Platform.OS === "web"
      ? []
      : [
          expoClient({
            scheme: "travelapp",
            storagePrefix: "travelapp",
            storage: SecureStore,
          }),
        ],
});

export async function getAuthCookieHeader(): Promise<string | null> {
  if (Platform.OS === "web") {
    return null;
  }
  const clientWithCookie = authClient as typeof authClient & {
    getCookie?: () => Promise<string> | string;
  };
  if (typeof clientWithCookie.getCookie === "function") {
    try {
      const cookie = await clientWithCookie.getCookie();
      return cookie || null;
    } catch {
      return null;
    }
  }
  return null;
}

export const { signIn, signUp, signOut, useSession } = authClient;
