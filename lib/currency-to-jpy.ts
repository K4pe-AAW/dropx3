import type { Article, Draft, ScheduledArticle } from "./types"

type ForeignCurrency = "USD" | "EUR" | "GBP" | "KRW" | "CNY" | "HKD" | "CAD" | "AUD" | "CHF" | "SGD" | "NZD"

type JpyRate = {
  rate: number
  rateDate: string
}

export type JpyRateProvider = (currency: ForeignCurrency, date: string) => Promise<JpyRate>

const RATE_CACHE = new Map<string, Promise<JpyRate>>()

const CURRENCY_PATTERNS: Record<ForeignCurrency, RegExp[]> = {
  USD: [
    /(?:US\s*\$|USD\s*|米ドル\s*|USドル\s*|\$)\s*([0-9][0-9,]*(?:\.[0-9]+)?)/giu,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:USD|米ドル|USドル|ドル(?![ァ-ヶー])|US\s+dollars?|dollars?)/giu,
  ],
  EUR: [
    /(?:€|EUR\s*)\s*([0-9][0-9.,]*(?:\.[0-9]+)?)/giu,
    /([0-9][0-9.,]*(?:\.[0-9]+)?)\s*(?:EUR|ユーロ|euros?)/giu,
  ],
  GBP: [
    /(?:£|GBP\s*)\s*([0-9][0-9,]*(?:\.[0-9]+)?)/giu,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:GBP|英ポンド|ポンド|pounds?)/giu,
  ],
  KRW: [
    /(?:₩|KRW\s*)\s*([0-9][0-9,]*(?:\.[0-9]+)?)/giu,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:KRW|韓国ウォン|ウォン)/giu,
  ],
  CNY: [
    /(?:CNY\s*|RMB\s*|人民元\s*)([0-9][0-9,]*(?:\.[0-9]+)?)/giu,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:CNY|RMB|人民元)/giu,
  ],
  HKD: [
    /(?:HK\$|HKD\s*|香港ドル\s*)([0-9][0-9,]*(?:\.[0-9]+)?)/giu,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:HKD|香港ドル)/giu,
  ],
  CAD: [
    /(?:CA\$|CAD\s*|カナダドル\s*)([0-9][0-9,]*(?:\.[0-9]+)?)/giu,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:CAD|カナダドル)/giu,
  ],
  AUD: [
    /(?:A\$|AUD\s*|豪ドル\s*|オーストラリアドル\s*)([0-9][0-9,]*(?:\.[0-9]+)?)/giu,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:AUD|豪ドル|オーストラリアドル)/giu,
  ],
  CHF: [
    /(?:CHF\s*|スイスフラン\s*)([0-9][0-9,]*(?:\.[0-9]+)?)/giu,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:CHF|スイスフラン)/giu,
  ],
  SGD: [
    /(?:S\$|SGD\s*|シンガポールドル\s*)([0-9][0-9,]*(?:\.[0-9]+)?)/giu,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:SGD|シンガポールドル)/giu,
  ],
  NZD: [
    /(?:NZ\$|NZD\s*|ニュージーランドドル\s*)([0-9][0-9,]*(?:\.[0-9]+)?)/giu,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:NZD|ニュージーランドドル)/giu,
  ],
}

function isoDate(value?: string): string {
  const parsed = value ? new Date(value) : new Date()
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString().slice(0, 10)
  return parsed.toISOString().slice(0, 10)
}

function parseAmount(value: string): number {
  const comma = value.lastIndexOf(",")
  const dot = value.lastIndexOf(".")
  let normalized = value
  if (comma >= 0 && dot >= 0 && comma > dot) {
    normalized = value.replace(/\./g, "").replace(",", ".")
  } else if (comma >= 0 && dot < 0 && value.length - comma - 1 <= 2) {
    normalized = value.replace(",", ".")
  } else {
    normalized = value.replace(/,/g, "")
  }
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : Number.NaN
}

function roundReferenceYen(value: number): number {
  const unit = value >= 100_000 ? 1_000 : value >= 10_000 ? 100 : 10
  return Math.round(value / unit) * unit
}

function formatRateDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number)
  return `${year}年${month}月${day}日`
}

async function frankfurterRate(currency: ForeignCurrency, date: string): Promise<JpyRate> {
  const today = new Date().toISOString().slice(0, 10)
  const endpoint = date > today ? "latest" : date
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8_000)
  try {
    const response = await fetch(`https://api.frankfurter.dev/v1/${endpoint}?base=${currency}&symbols=JPY`, {
      signal: controller.signal,
      cache: "no-store",
    })
    if (!response.ok) throw new Error(`為替APIがHTTP ${response.status}を返しました`)
    const json = await response.json() as { date?: unknown; rates?: { JPY?: unknown } }
    const rate = json.rates?.JPY
    if (typeof json.date !== "string" || typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
      throw new Error(`為替APIから${currency}/JPYの有効なレートを取得できません`)
    }
    return { rate, rateDate: json.date }
  } finally {
    clearTimeout(timeout)
  }
}

export async function getJpyRate(currency: ForeignCurrency, date: string): Promise<JpyRate> {
  const key = `${currency}:${date}`
  const cached = RATE_CACHE.get(key)
  if (cached) return cached
  const pending = frankfurterRate(currency, date).catch((error) => {
    RATE_CACHE.delete(key)
    throw error
  })
  RATE_CACHE.set(key, pending)
  return pending
}

export function containsForeignCurrency(text: string | undefined): boolean {
  if (!text) return false
  return Object.values(CURRENCY_PATTERNS).some((patterns) => patterns.some((pattern) => {
    pattern.lastIndex = 0
    return pattern.test(text)
  }))
}

export async function convertForeignCurrencyTextToJpy(
  text: string,
  options: { date?: string; rateProvider?: JpyRateProvider } = {}
): Promise<string> {
  if (!containsForeignCurrency(text)) return text
  const date = isoDate(options.date)
  const rateProvider = options.rateProvider ?? getJpyRate
  let converted = text

  for (const currency of Object.keys(CURRENCY_PATTERNS) as ForeignCurrency[]) {
    const patterns = CURRENCY_PATTERNS[currency]
    if (!patterns.some((pattern) => {
      pattern.lastIndex = 0
      return pattern.test(converted)
    })) continue

    const { rate, rateDate } = await rateProvider(currency, date)
    for (const pattern of patterns) {
      pattern.lastIndex = 0
      converted = converted.replace(pattern, (match, amountText: string) => {
        const amount = parseAmount(amountText)
        if (!Number.isFinite(amount)) return match
        const yen = roundReferenceYen(amount * rate)
        return `約${yen.toLocaleString("ja-JP")}円（${formatRateDate(rateDate)}の参考為替で換算）`
      })
    }
  }

  if (containsForeignCurrency(converted)) {
    throw new Error("未変換の外貨価格が残っているため公開を停止しました")
  }
  return converted
}

async function normalizePriceBearingFields<T extends Article | ScheduledArticle>(
  article: T,
  date: string,
  rateProvider?: JpyRateProvider
): Promise<T> {
  const convert = (text: string) => convertForeignCurrencyTextToJpy(text, { date, rateProvider })
  return {
    ...article,
    title: await convert(article.title),
    excerpt: await convert(article.excerpt),
    bodyParagraphs: await Promise.all(article.bodyParagraphs.map(convert)),
    coverImageAlt: await convert(article.coverImageAlt),
    ...(article.coverImageCredit ? { coverImageCredit: await convert(article.coverImageCredit) } : {}),
    ...(article.editorialAuthor ? { editorialAuthor: await convert(article.editorialAuthor) } : {}),
    ...(article.seriesName ? { seriesName: await convert(article.seriesName) } : {}),
    brands: await Promise.all(article.brands.map(convert)),
    galleryImages: await Promise.all(article.galleryImages.map(async (image) => ({
      ...image,
      alt: await convert(image.alt),
      ...(image.credit ? { credit: await convert(image.credit) } : {}),
    }))),
    ...(article.quote ? {
      quote: {
        text: await convert(article.quote.text),
        sourceLabel: await convert(article.quote.sourceLabel),
      },
    } : {}),
    tags: await Promise.all(article.tags.map(convert)),
    ...(article.snapProfile ? {
      snapProfile: {
        ...article.snapProfile,
        displayName: await convert(article.snapProfile.displayName),
        ...(article.snapProfile.ageGroup ? { ageGroup: await convert(article.snapProfile.ageGroup) } : {}),
        ...(article.snapProfile.occupation ? { occupation: await convert(article.snapProfile.occupation) } : {}),
        ...(article.snapProfile.location ? { location: await convert(article.snapProfile.location) } : {}),
        stylePoint: await convert(article.snapProfile.stylePoint),
        items: await Promise.all(article.snapProfile.items.map(async (item) => ({
          ...item,
          brand: await convert(item.brand),
          itemName: await convert(item.itemName),
          ...(item.category ? { category: await convert(item.category) } : {}),
          ...(item.note ? { note: await convert(item.note) } : {}),
        }))),
      },
    } : {}),
    ...(article.colorways ? {
      colorways: await Promise.all(article.colorways.map(async (item) => ({
        ...item,
        colorName: await convert(item.colorName),
        ...(item.size ? { size: await convert(item.size) } : {}),
        ...(item.releaseDate ? { releaseDate: await convert(item.releaseDate) } : {}),
        ...(item.retailers ? { retailers: await Promise.all(item.retailers.map(convert)) } : {}),
        ...(item.price ? { price: await convert(item.price) } : {}),
      }))),
    } : {}),
    ...(article.purchaseChannels ? {
      purchaseChannels: await Promise.all(article.purchaseChannels.map(async (item) => ({
        ...item,
        retailerName: await convert(item.retailerName),
        ...(item.date ? { date: await convert(item.date) } : {}),
      }))),
    } : {}),
    affiliateLinks: await Promise.all(article.affiliateLinks.map(async (item) => ({
      ...item,
      label: await convert(item.label),
      retailer: await convert(item.retailer),
      ...(item.price ? { price: await convert(item.price) } : {}),
    }))),
    ...(article.relatedArticles ? {
      relatedArticles: await Promise.all(article.relatedArticles.map(async (item) => ({
        ...item,
        title: await convert(item.title),
        ...(item.note ? { note: await convert(item.note) } : {}),
      }))),
    } : {}),
    ...(article.officialProducts ? {
      officialProducts: await Promise.all(article.officialProducts.map(async (item) => ({
        ...item,
        name: await convert(item.name),
        ...(item.price ? { price: await convert(item.price) } : {}),
      }))),
    } : {}),
    officialLinks: await Promise.all(article.officialLinks.map(async (item) => ({
      ...item,
      label: await convert(item.label),
    }))),
    sourceRefs: await Promise.all(article.sourceRefs.map(async (item) => ({
      ...item,
      name: await convert(item.name),
    }))),
  }
}

export async function normalizeArticleForeignPrices(article: Article, rateProvider?: JpyRateProvider): Promise<Article> {
  return normalizePriceBearingFields(article, article.publishedAt, rateProvider)
}

export async function normalizeScheduledArticleForeignPrices(
  article: ScheduledArticle,
  rateProvider?: JpyRateProvider
): Promise<ScheduledArticle> {
  return normalizePriceBearingFields(article, article.scheduledPublishAt, rateProvider)
}

export async function normalizeDraftForeignPrices(draft: Draft, rateProvider?: JpyRateProvider): Promise<Draft> {
  const date = draft.sourcePublishedAt ?? draft.createdAt
  const convert = (text: string) => convertForeignCurrencyTextToJpy(text, { date, rateProvider })
  return {
    ...draft,
    title: await convert(draft.title),
    excerpt: await convert(draft.excerpt),
    bodyParagraphs: await Promise.all(draft.bodyParagraphs.map(convert)),
    ...(draft.editorialAuthor ? { editorialAuthor: await convert(draft.editorialAuthor) } : {}),
    ...(draft.seriesName ? { seriesName: await convert(draft.seriesName) } : {}),
    brands: await Promise.all(draft.brands.map(convert)),
    tags: await Promise.all(draft.tags.map(convert)),
    suggestedAffiliateSearch: await Promise.all(draft.suggestedAffiliateSearch.map(convert)),
    sourceRefs: await Promise.all(draft.sourceRefs.map(async (item) => ({ ...item, name: await convert(item.name) }))),
    ...(draft.suggestedGalleryImages ? {
      suggestedGalleryImages: await Promise.all(draft.suggestedGalleryImages.map(async (image) => ({
        ...image,
        alt: await convert(image.alt),
        ...(image.credit ? { credit: await convert(image.credit) } : {}),
      }))),
    } : {}),
    ...(draft.snapProfile ? {
      snapProfile: {
        ...draft.snapProfile,
        displayName: await convert(draft.snapProfile.displayName),
        ...(draft.snapProfile.ageGroup ? { ageGroup: await convert(draft.snapProfile.ageGroup) } : {}),
        ...(draft.snapProfile.occupation ? { occupation: await convert(draft.snapProfile.occupation) } : {}),
        ...(draft.snapProfile.location ? { location: await convert(draft.snapProfile.location) } : {}),
        stylePoint: await convert(draft.snapProfile.stylePoint),
        items: await Promise.all(draft.snapProfile.items.map(async (item) => ({
          ...item,
          brand: await convert(item.brand),
          itemName: await convert(item.itemName),
          ...(item.category ? { category: await convert(item.category) } : {}),
          ...(item.note ? { note: await convert(item.note) } : {}),
        }))),
      },
    } : {}),
    ...(draft.suggestedColorways ? {
      suggestedColorways: await Promise.all(draft.suggestedColorways.map(async (item) => ({
        ...item,
        colorName: await convert(item.colorName),
        ...(item.size ? { size: await convert(item.size) } : {}),
        ...(item.releaseDate ? { releaseDate: await convert(item.releaseDate) } : {}),
        ...(item.retailers ? { retailers: await Promise.all(item.retailers.map(convert)) } : {}),
        ...(item.price ? { price: await convert(item.price) } : {}),
      }))),
    } : {}),
    ...(draft.suggestedPurchaseChannels ? {
      suggestedPurchaseChannels: await Promise.all(draft.suggestedPurchaseChannels.map(async (item) => ({
        ...item,
        retailerName: await convert(item.retailerName),
        ...(item.date ? { date: await convert(item.date) } : {}),
      }))),
    } : {}),
    ...(draft.suggestedOfficialLinks ? {
      suggestedOfficialLinks: await Promise.all(draft.suggestedOfficialLinks.map(async (item) => ({
        ...item,
        label: await convert(item.label),
      }))),
    } : {}),
  }
}
