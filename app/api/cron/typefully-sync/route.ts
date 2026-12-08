import { NextRequest, NextResponse } from "next/server"
import { buildSocialQueueDrafts, type SocialQueueState } from "@/lib/social-promotion"
import { readArticles } from "@/lib/storage"
import { syncTypefullyX } from "@/lib/typefully-sync"

export const dynamic = "force-dynamic"
export const maxDuration = 300

function isAuthorized(req: NextRequest): boolean {
  const bearer = req.headers.get("authorization")
  const legacy = req.headers.get("x-cron-secret")
  const provided = bearer?.replace(/^Bearer\s+/i, "") ?? legacy
  return Boolean(process.env.CRON_SECRET && provided === process.env.CRON_SECRET)
}

/**
 * Vercel上で候補生成からTypefully予約まで完結させる。
 * Mac / OpenClaw / Gatewayが停止していても、Vercel CronだけでX予約を継続する。
 */
export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }

  const apiKey = process.env.TYPEFULLY_API_KEY?.trim()
  if (!apiKey) {
    return NextResponse.json(
      { error: "TYPEFULLY_API_KEY is not configured" },
      { status: 503 }
    )
  }

  try {
    const now = new Date()
    const { articles } = await readArticles()
    const feed: SocialQueueState = {
      generatedAt: now.toISOString(),
      mode: "typefully",
      drafts: buildSocialQueueDrafts(articles, now),
    }
    const result = await syncTypefullyX({ apiKey, feed, now })
    return NextResponse.json({
      ok: true,
      generatedAt: feed.generatedAt,
      candidateCount: feed.drafts.length,
      ...result,
    })
  } catch (error) {
    console.error("Vercel Typefully sync failed", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Typefully sync failed" },
      { status: 500 }
    )
  }
}
