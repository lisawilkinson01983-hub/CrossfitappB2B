import { NextResponse } from "next/server";
import { statfs } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { uploadsDir } from "@/lib/uploads";

export const runtime = "nodejs";
// Never cached — an uptime monitor polling this needs the live state every
// time, not a stale snapshot from the edge/CDN.
export const dynamic = "force-dynamic";

// Tuned around the incident that prompted this endpoint: the uploads
// volume filled to 99% and every write in the app (workouts, likes,
// comments, posts) started failing with a generic error, days before
// anyone noticed. "warning" is an early heads-up to free up space or
// resize the volume; "critical" is close enough to the same wall that an
// uptime monitor should actually page someone.
const DISK_WARNING_PERCENT = 75;
const DISK_CRITICAL_PERCENT = 90;

type CheckStatus = "ok" | "warning" | "critical";

async function checkDisk(): Promise<{ status: CheckStatus; usedPercent: number | null; availableBytes: number | null; error?: string }> {
  try {
    const stats = await statfs(uploadsDir());
    const total = stats.blocks * stats.bsize;
    const available = stats.bavail * stats.bsize;
    const usedPercent = total > 0 ? Math.round(((total - available) / total) * 1000) / 10 : null;
    const status: CheckStatus =
      usedPercent == null
        ? "ok"
        : usedPercent >= DISK_CRITICAL_PERCENT
          ? "critical"
          : usedPercent >= DISK_WARNING_PERCENT
            ? "warning"
            : "ok";
    return { status, usedPercent, availableBytes: available };
  } catch (err) {
    // Can't read disk stats at all is itself worth flagging, but shouldn't
    // be confused with "disk is full" — a different failure shape.
    return { status: "critical", usedPercent: null, availableBytes: null, error: err instanceof Error ? err.message : "unknown error" };
  }
}

async function checkDatabase(): Promise<{ status: CheckStatus; error?: string }> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: "ok" };
  } catch (err) {
    return { status: "critical", error: err instanceof Error ? err.message : "unknown error" };
  }
}

const SEVERITY_ORDER: Record<CheckStatus, number> = { ok: 0, warning: 1, critical: 2 };
function worstOf(...statuses: CheckStatus[]): CheckStatus {
  return statuses.reduce((worst, s) => (SEVERITY_ORDER[s] > SEVERITY_ORDER[worst] ? s : worst), "ok" as CheckStatus);
}

/**
 * Plain, unauthenticated health check — meant to be polled by an external
 * uptime monitor (UptimeRobot, Better Uptime, etc.), not browsed by users.
 * Returns 200 for ok/warning (the app is still functioning) and 503 for
 * critical, so even a bare "is this a 200" monitor fires on the failure
 * mode that actually happened: a full disk or an unreachable database.
 */
export async function GET() {
  const [disk, database] = await Promise.all([checkDisk(), checkDatabase()]);
  const status = worstOf(disk.status, database.status);

  return NextResponse.json(
    {
      status,
      checks: { disk, database },
      timestamp: new Date().toISOString(),
    },
    { status: status === "critical" ? 503 : 200 }
  );
}
