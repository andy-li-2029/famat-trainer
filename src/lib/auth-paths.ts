// Pages you use to get in.
const AUTH_PATHS = [
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
  "/auth/confirm",
];

const isAuthPath = (pathname: string) => AUTH_PATHS.includes(pathname);

/** No menu here: until you're signed in and set up, its links would only send you back. */
export const hasNoMenu = (pathname: string) => isAuthPath(pathname) || pathname === "/setup";

/** Open to people who aren't signed in. Choosing a new password isn't: the emailed link
 *  signs you in first. */
export const isPublicPath = (pathname: string) =>
  isAuthPath(pathname) && pathname !== "/reset-password";

/** Pointless once you're signed in, so we send you home. */
export const isSignedOutOnlyPath = (pathname: string) =>
  ["/sign-in", "/sign-up", "/forgot-password"].includes(pathname);
