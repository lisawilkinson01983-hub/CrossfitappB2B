// TEMPORARY — verifies the Sentry wiring actually reports errors in
// production after SENTRY_DSN/NEXT_PUBLIC_SENTRY_DSN were just set. Visit
// this route once, confirm the error shows up in Sentry's Issues list, then
// this file gets deleted in a follow-up commit.
export async function GET() {
  throw new Error("Sentry test error — safe to ignore, this route is temporary and will be removed");
}
