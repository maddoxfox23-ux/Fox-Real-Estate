"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const INTERVAL_MS = 3000;
const MAX_REFRESHES = 20; // about 60 seconds

/** Re-fetches the server page every 3 seconds (up to ~60 s) while payment is being confirmed. */
export function ConfirmationRefresher() {
  const router = useRouter();

  useEffect(() => {
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      router.refresh();
      if (count >= MAX_REFRESHES) window.clearInterval(timer);
    }, INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [router]);

  return null;
}
