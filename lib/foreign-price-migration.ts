import {
  containsForeignCurrency,
  normalizeArticleForeignPrices,
  normalizeDraftForeignPrices,
  normalizeScheduledArticleForeignPrices,
} from "./currency-to-jpy"
import {
  mutateArticles,
  mutateDrafts,
  mutateScheduledArticles,
  readArticles,
  readDrafts,
  readScheduledArticles,
  writeJson,
} from "./storage"

function hasForeignPrice(value: unknown): boolean {
  return containsForeignCurrency(JSON.stringify(value))
}

export async function normalizeStoredForeignPrices() {
  const [articlesData, draftsData, scheduledData] = await Promise.all([
    readArticles(),
    readDrafts(),
    readScheduledArticles(),
  ])
  const { articles } = articlesData
  const { drafts } = draftsData
  const { scheduled } = scheduledData

  const articleTargets = articles.filter(hasForeignPrice)
  const draftTargets = drafts.filter(hasForeignPrice)
  const scheduledTargets = scheduled.filter(hasForeignPrice)

  const [articleCandidates, draftCandidates, scheduledCandidates] = await Promise.all([
    Promise.all(articleTargets.map((article) => normalizeArticleForeignPrices(article))),
    Promise.all(draftTargets.map((draft) => normalizeDraftForeignPrices(draft))),
    Promise.all(scheduledTargets.map((article) => normalizeScheduledArticleForeignPrices(article))),
  ])
  const normalizedArticles = articleCandidates.filter((article, index) => (
    JSON.stringify(article) !== JSON.stringify(articleTargets[index])
  ))
  const normalizedDrafts = draftCandidates.filter((draft, index) => (
    JSON.stringify(draft) !== JSON.stringify(draftTargets[index])
  ))
  const normalizedScheduled = scheduledCandidates.filter((article, index) => (
    JSON.stringify(article) !== JSON.stringify(scheduledTargets[index])
  ))

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-")
  if (normalizedArticles.length > 0) {
    await writeJson(`backups/foreign-price-normalization-${timestamp}/articles.json`, articlesData)
    const replacements = new Map(normalizedArticles.map((article) => [article.id, article]))
    await mutateArticles((data) => {
      data.articles = data.articles.map((article) => replacements.get(article.id) ?? article)
      data.lastUpdated = new Date().toISOString()
      return data
    })
  }

  if (normalizedDrafts.length > 0) {
    await writeJson(`backups/foreign-price-normalization-${timestamp}/drafts.json`, draftsData)
    const replacements = new Map(normalizedDrafts.map((draft) => [draft.id, draft]))
    await mutateDrafts((data) => {
      data.drafts = data.drafts.map((draft) => replacements.get(draft.id) ?? draft)
      return data
    })
  }

  if (normalizedScheduled.length > 0) {
    await writeJson(`backups/foreign-price-normalization-${timestamp}/scheduled.json`, scheduledData)
    const replacements = new Map(normalizedScheduled.map((article) => [article.id, article]))
    await mutateScheduledArticles((data) => {
      data.scheduled = data.scheduled.map((article) => replacements.get(article.id) ?? article)
      return data
    })
  }

  return {
    articlesUpdated: normalizedArticles.length,
    draftsUpdated: normalizedDrafts.length,
    scheduledUpdated: normalizedScheduled.length,
    articleIds: normalizedArticles.map((article) => article.id),
  }
}
