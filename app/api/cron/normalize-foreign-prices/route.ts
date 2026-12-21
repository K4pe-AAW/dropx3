import { NextRequest, NextResponse } from "next/server"
import { normalizeStoredForeignPrices } from "@/lib/foreign-price-migration"

export const maxDuration = 120

export async function GET(req: NextRequest) {
  const provided = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "")
  if (!process.env.CRON_SECRET || provided !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    const result = await normalizeStoredForeignPrices()
    console.info("foreign price normalization completed", {
      articlesUpdated: result.articlesUpdated,
      draftsUpdated: result.draftsUpdated,
      scheduledUpdated: result.scheduledUpdated,
    })
    return NextResponse.json({ ok: true, ...result })
  } catch (error) {
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }, { status: 500 })
  }
}
