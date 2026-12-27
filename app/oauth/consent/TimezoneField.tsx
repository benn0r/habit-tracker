"use client";

import { useEffect, useRef } from "react";

/** Habit days are the user's local days, which the server can only learn from the browser. */
export default function TimezoneField() {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.value = Intl.DateTimeFormat().resolvedOptions().timeZone;
  }, []);
  return <input ref={input} type="hidden" name="timezone" defaultValue="UTC" />;
}
