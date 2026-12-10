import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import {
  PROFILE_SYNCED_COOKIE,
  PROFILE_SYNCED_MAX_AGE_SECONDS,
  PROFILE_SYNC_DUE_HEADER,
} from "@/lib/auth/profile-sync";

const isPublicRoute = createRouteMatcher([
  "/",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/stays",
  "/stays/(.*)",
  "/privacy",
  "/terms",
  "/refunds",
  "/cookies",
  // These authenticate themselves (Stripe signature / CRON_SECRET bearer token).
  "/api/stripe/webhook",
  "/api/cron/(.*)",
]);

// Pages whose render calls ensureAccount() (Clerk profile sync).
const isProfileSyncRoute = createRouteMatcher(["/dashboard", "/account"]);

export default clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req)) {
    await auth.protect();
  }

  // Throttle for the Clerk profile sync. Server Components cannot set cookies, so the cookie is
  // written here, and the "sync is due" decision is handed to the page through a request header
  // (always overwritten/removed here so a client cannot choose it; it only affects refresh frequency).
  if (!isProfileSyncRoute(req)) return;
  if (req.method !== "GET") return;
  if (req.headers.get("next-router-prefetch") || req.headers.get("purpose") === "prefetch") return;

  const { userId } = await auth();
  const forwarded = new Headers(req.headers);
  forwarded.delete(PROFILE_SYNC_DUE_HEADER);
  const due = !!userId && req.cookies.get(PROFILE_SYNCED_COOKIE)?.value !== userId;
  if (due) forwarded.set(PROFILE_SYNC_DUE_HEADER, "1");

  const response = NextResponse.next({ request: { headers: forwarded } });
  if (due && userId) {
    response.cookies.set(PROFILE_SYNCED_COOKIE, userId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: PROFILE_SYNCED_MAX_AGE_SECONDS,
    });
  }
  return response;
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
