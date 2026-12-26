"use client";

import { useEffect } from "react";
import { LAST_DIVISION } from "./remember";

/** Saves which division is open, so "Team progress" opens it next time. Shows nothing. */
export function RememberDivision({ id }: { id: string }) {
  useEffect(() => {
    const oneYear = 60 * 60 * 24 * 365;
    document.cookie = `${LAST_DIVISION}=${encodeURIComponent(id)}; path=/coach; max-age=${oneYear}; samesite=lax`;
  }, [id]);
  return null;
}
