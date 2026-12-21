import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cookieOptions, supabaseConfig } from "./config";

/**
 * Supabase, acting as whoever is signed in, so all the database's access rules (RLS)
 * apply. Use it in server code only, and make a new one for each request.
 */
export async function createClient() {
  const { url, key } = supabaseConfig();
  const cookieStore = await cookies();

  return createServerClient(url, key, {
    cookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Pages can read cookies but not change them. That's fine here: proxy.ts
          // already renewed the login before the page started.
        }
      },
    },
  });
}
