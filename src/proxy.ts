import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isPublicPath, isSignedOutOnlyPath } from "@/lib/auth-paths";
import { cookieOptions, supabaseConfig } from "@/lib/supabase/config";

// Next.js runs this before every page. It does two jobs:
//   1. Renews the login. Supabase logins last an hour and are swapped for fresh ones.
//   2. Sends signed-out visitors to the sign-in page.
//
// This only decides which page you land on. What actually protects the data is the
// database's own rules (RLS), so server code must never assume this ran.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const { url, key } = supabaseConfig();
  const supabase = createServerClient(url, key, {
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        // Give the renewed login to the page being loaded...
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        // ...and to the browser, for next time.
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        // "Don't cache this": a stored copy could hand one person's login to another.
        for (const [name, value] of Object.entries(headers)) {
          response.headers.set(name, value);
        }
      },
    },
  });

  // Checks the login's signature, so a made-up cookie doesn't count. Keep this right
  // after createServerClient: it's also what triggers the renewal.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const { pathname } = request.nextUrl;

  if (!signedIn && !isPublicPath(pathname)) return redirectTo("/sign-in");
  if (signedIn && isSignedOutOnlyPath(pathname)) return redirectTo("/");
  return response;

  function redirectTo(path: string) {
    const redirect = NextResponse.redirect(new URL(path, request.url));
    // Keep any renewed (or cleared) login cookies and the "don't cache" headers.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    for (const name of ["cache-control", "expires", "pragma"]) {
      const value = response.headers.get(name);
      if (value) redirect.headers.set(name, value);
    }
    return redirect;
  }
}

export const config = {
  // Everything except Next.js's own files and images.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
