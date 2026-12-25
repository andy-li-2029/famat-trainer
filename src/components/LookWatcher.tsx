"use client";

import { useLayoutEffect } from "react";
import { applyLook, subscribeToLook } from "@/lib/look";

// Invisible helper in the root layout. It keeps the theme, font and text size on <html> right:
// - when the device switches light/dark and the student chose "Match my device"
// - when something is changed in another tab
// - in development, where React resets <html> once and clears the attributes.
// useLayoutEffect runs before the browser paints, so there's no flash.
export function LookWatcher() {
  useLayoutEffect(() => {
    applyLook();
    return subscribeToLook(applyLook);
  }, []);

  return null;
}
