// The two values that say which Supabase project we talk to. Both are safe for a
// browser to see. They come from .env.local on our computers and from the project's
// environment variables on Vercel.

export function supabaseConfig() {
  // Written out in full because Next.js can only fill in names it can see.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase settings are missing. See .env.example.");
  }
  return { url, key };
}

// The login is kept in cookies. Only our server uses them, so `httpOnly` hides them from
// JavaScript in the page: a bad script couldn't steal someone's login.
export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure: process.env.NODE_ENV === "production", // https only, once it's on the web
} as const;
