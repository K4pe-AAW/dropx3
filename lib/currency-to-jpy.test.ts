import assert from "node:assert/strict"
import test from "node:test"
import {
  containsForeignCurrency,
  convertForeignCurrencyTextToJpy,
  normalizeArticleForeignPrices,
  type JpyRateProvider,
} from "./currency-to-jpy"
import type { Article } from "./types"

const rates: JpyRateProvider = async (currency) => ({
  rate: currency === "EUR" ? 170 : currency === "GBP" ? 200 : 155,
  rateDate: "2026-08-07",
})

test("米ドル・ユーロ・英ポンドを円だけの表示へ変換する", async () => {
  assert.equal(
    await convertForeignCurrencyTextToJpy("価格は200ドル", { date: "2026-08-07", rateProvider: rates }),
    "価格は約31,000円（2026年8月7日の参考為替で換算）"
  )
  assert.equal(
    await convertForeignCurrencyTextToJpy("€1,455 / £20", { date: "2026-08-07", rateProvider: rates }),
    "約247,000円（2026年8月7日の参考為替で換算） / 約4,000円（2026年8月7日の参考為替で換算）"
  )
  assert.equal(
    await convertForeignCurrencyTextToJpy("EUR 1.455,00", { date: "2026-08-07", rateProvider: rates }),
    "約247,000円（2026年8月7日の参考為替で換算）"
  )
})

test("ミドル等の通常語と既存の円価格は外貨と誤判定しない", async () => {
  const text = "ミドル丈のジャケットは38,500円（税込）"
  assert.equal(containsForeignCurrency(text), false)
  assert.equal(await convertForeignCurrencyTextToJpy(text, { rateProvider: rates }), text)
})

test("記事本文と構造化価格を同じ換算日で正規化する", async () => {
  const article: Article = {
    id: "article-1",
    slug: "article-1",
    title: "新作が登場",
    excerpt: "価格はUSD 200。",
    bodyParagraphs: ["価格：$200", "ミドルカット仕様。"],
    coverImage: "/cover.jpg",
    coverImageAlt: "cover",
    galleryImages: [],
    category: "sneaker",
    brands: ["TEST"],
    tags: [],
    publishedAt: "2026-08-07T06:00:00.000Z",
    featured: false,
    colorways: [{ colorName: "Black", price: "200米ドル" }],
    affiliateLinks: [{ label: "購入", retailer: "公式", url: "https://example.com", price: "US$200" }],
    officialProducts: [{ name: "関連商品", image: "/item.jpg", url: "https://example.com/item", price: "200 USD" }],
    officialLinks: [],
    sourceRefs: [],
  }
  const normalized = await normalizeArticleForeignPrices(article, rates)
  const serialized = JSON.stringify(normalized)
  assert.equal(containsForeignCurrency(serialized), false)
  assert.match(serialized, /約31,000円/)
  assert.match(serialized, /2026年8月7日の参考為替/)
  assert.match(serialized, /ミドルカット/)
})
