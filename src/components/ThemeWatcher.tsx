"use client";

import { useLayoutEffect } from "react";
import { applyTheme, readThemeChoice, subscribeToTheme } from "@/lib/theme";

// Invisible helper in the root layout. It keeps data-theme on <html> right:
// - when the device switches light/dark and the student chose "Match my device"
// - when the theme is changed in another tab
// - in development, where React resets <html> once and clears data-theme.
// useLayoutEffect runs before the browser paints, so there's no flash.
export function ThemeWatcher() {
  useLayoutEffect(() => {
    const update = () => applyTheme(readThemeChoice());
    update();
    return subscribeToTheme(update);
  }, []);

  return null;
}
