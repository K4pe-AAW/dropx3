# DROP DROP DROP

スニーカー＆ストリートファッションのニュース・アフィリエイトメディア。
[uptodate.tokyo](https://uptodate.tokyo/) の構成（新着/おすすめタブ、ブランドタグ、月別アーカイブ、
商品への購入導線）を参考にしつつ、デザイン・コード・収集パイプラインはゼロから独自に実装している。

`../4over-fashion-news`（40代男性向けメディアの社内キュレーションツール）とは別プロジェクト。統合しない。

## ローカル開発

ブランド名は **DROP DROP DROP** で確定済み。ブランド設定の正は
[lib/site-config.ts](lib/site-config.ts) にあり、ヘッダー・フッター・メタタグ・法的ページへ反映される。

1. `.env.example` を `.env.local` にコピーして値を埋める。
2. `npm install && npm run dev` → http://localhost:3000

```bash
cp .env.example .env.local
npm install
npm run dev
```

## 技術構成

Next.js 16 (App Router) / TypeScript / Tailwind CSS v4。データは Vercel Blob 上の
articles.json / drafts.json への読み書き（[lib/storage.ts](lib/storage.ts)）。
リレーショナルDBは使わず、フラットなJSONを丸ごと読み書きする方式は維持しているが、
Vercelの本番環境はファイルシステムへの書き込みが永続化されないため、ローカルファイルでは
なくBlobストレージを使っている。`BLOB_READ_WRITE_TOKEN`が未設定だとエラーになる
（ローカルファイルへのフォールバックはない）。初回セットアップは下記「Vercel Blobのセットアップ」参照。

- `lib/site-config.ts` — サイト名・タグライン等の一元設定
- `lib/types.ts` — Article / Draft の型定義
- `lib/storage.ts` — articles.json / drafts.json のBlob読み書き(非同期)
- `lib/affiliate.ts` — アフィリエイトリンクの安全な描画（rel属性、http(s)以外のスキームを拒否）
- `components/` — Header/Footer/ArticleCard/AffiliateCTA等の共通UI
- `app/` — ページ本体（下記「ページ構成」参照）

サイドバーにはプロテイン、ボディケアに加えて「食事・宅食」の独立PR枠を設ける。
食事枠は`SIDEBAR_MEAL_AFFILIATE_PROMO`で一元管理し、現在は提携済みの楽天市場検索リンクを使用する。
nosh等の専用ASP案件と提携した場合は、この設定を発行済みの公式リンク・素材へ差し替える。

## コンテンツの2つの入り口

### 編集部コラム／おすすめ品

管理画面の記事タイプで `COLUMN` または `PICKS` を選ぶと、執筆者名・連載名・PR指定を設定できる。
公開後はそれぞれ `/column` と `/picks` に自動掲載され、トップページにも最新3件の専用枠が表示される。
読了・購入クリックは既存のGA4イベントへ `content_type=COLUMN|PICKS` を付けて集計する。

`SNAP` を選ぶと編集部スナップとして、名前・年代・職業・撮影場所・着用品・今日のポイント・
許可済みInstagram URL・撮影／掲載同意を入力できる。公開後は `/snap` に掲載され、ブランド／
アイテムで絞り込める。同じ全身画像、または同じ人物名＋撮影場所の重複公開は拒否する。
視聴者投稿を自動公開する機能は持たず、編集部が確認した内容だけを公開する。

タイアップ・提供記事は「PR表記」を有効にする。アフィリエイトリンクが1件でもある記事は、従来どおり
この指定に関係なく自動でプロモーション表記が出る。

### 1. 手動で articles.json に追記する

一番シンプルな方法。`data/articles.json` の1要素をコピーして書き換えるだけ。
`Article` 型は [lib/types.ts](lib/types.ts) を参照。`slug` はURLになるので重複しないこと。

### 2. 収集パイプライン（RSS収集 → AI下書き → 人間レビュー → 公開）

```bash
npm run collect
```

[lib/sources.ts](lib/sources.ts) に登録した媒体RSS（FASHIONSNAP / HYPEBEAST JAPAN /
UPTODATE / FULLRESS）、キーワードで絞り込んだPR TIMESのプレスリリースに加え、
A.PRESSE / AURALEE / COMOLI / LEMAIRE / MARKAWARE / MASU / NICENESS / Graphpaper / ssstein /
YOKE / sacai / CLESSTEの公式新着商品ページを取得し、OpenAI
(`gpt-4o-mini`) にDROP DROP DROP独自の文章として書き直させ、`data/drafts.json` に保存する。
**この時点では一切公開されない。**AIは出典の文章を丸写しせず事実ベースでゼロから書くよう
プロンプトで指示している（[lib/ai-draft.ts](lib/ai-draft.ts)）ため、収集元が増えても
「他メディアの文章をそのまま転載する」ことにはならない設計。

国内ブランド／重点デザイナーズ公式の新着は、一覧ページから各ブランド最新6商品だけを取得して初回の過去商品大量流入を防ぐ。
商品URLを重複排除し、ブランド名・`official`区分・公式商品リンクを機械的に固定した上で、
通常記事の自動公開候補では他の媒体記事より先に処理する。商品画像も公式商品ページから取得できた
当該商品の画像候補だけを使う。対象ブランドを増やす場合は
`OFFICIAL_BRAND_LISTING_SOURCES`へ同じ条件で追加する。
収集結果はブランド横断で交互に並べ、1ブランドの初回商品だけでAI下書き上限を使い切らないようにする。

その後、http://localhost:3002/admin （要 `ADMIN_PASSWORD`）で下書き一覧を確認し、各下書きを開いて

- 本文の事実確認・修正（AIの出力は必ず人間がチェックすること）
- カバー画像URLの入力（**必須**。AIは画像を生成しないので、下記「画像の調達方針」に沿って
  用意する）
- アフィリエイトリンクの入力（**AIには実在しないURLを生成させていない**。`suggestedAffiliateSearch`
  に出てくるキーワードでA8.net/バリューコマースの管理画面から実際のリンクを検索し、貼り付ける）

#### 画像の調達方針

uptodate.tokyo・FULLRESSと同じ運用（ブランド公式が提供した画像を保存して自己ホスト）に揃えている。
[public/images/](public/images/) に保存し、記事からは`/images/xxx.jpg`のようにローカルパスで参照する
（外部ホットリンクはしない）。

- **OK**: FASHIONSNAP（画像に"Image by: [ブランド名]"表記あり）、HYPEBEAST JAPAN（画像に配信元
  ブランド名が明記）、PR TIMESの「素材をダウンロード」（報道機関向けに明示的に提供されている）
  → いずれもブランドが提供した画像を転載しているだけと確認できるソース
- **NG**: HOUYHNHNM・EYESCREAM等、"Photography_◯◯"のような撮影者クレジットが入る自社発注の
  オリジナル記事が中心のメディア → その媒体自身の著作物なので画像は使わない（`lib/sources.ts`
  からも情報源として除外済み。テキストをAIが書き直しても、画像を転載すればその媒体の著作物を
  そのまま使うことになるため）
- 上記いずれにも該当しない/確認が面倒な場合は、`https://placehold.co/...`のプレースホルダーで
  代用する（シード記事と同じ体裁）。「ブランド提供画像かどうか自信が持てないなら転載しない」が原則。

を行ってから「公開する」を押すと Blob上の articles.json に反映される。

外部cronから定期実行したい場合は `GET /api/cron/collect` を叩く。認証は
`Authorization: Bearer $CRON_SECRET`（[vercel.json](vercel.json)のVercel Cronが自動送信）
または `x-cron-secret: $CRON_SECRET` ヘッダーのどちらでも通る。

uptodate.tokyoはデザイン参考元だが、RSS配信とrobots.txtでのクロール許可を他の競合4誌と同条件で
確認できたため収集元に含めている（デザインを参考にしたことと、ニュースの一次ソースとして
公開RSSを読むことは別の話という整理）。
UPTODATEとFULLRESSが同じ商品・ニュースを扱った場合は、型番一致を最優先に重複判定し、
UPTODATE側だけを下書きへ残す。型番が無い場合も商品名の一致が十分な場合に限り同じ扱いとし、
別カラー・別型番や他媒体の記事は統合しない。
ソースを追加する場合は `curl -I <feed-url>` で200が返ることと `curl <site>/robots.txt` の内容を
確認してから `lib/sources.ts` に追記すること。

### Vercel Blobのセットアップ（本番・ローカル共通で必須）

1. Vercelダッシュボード → プロジェクト → Storage → Create Database → Blob
2. プロジェクトに接続すると `BLOB_READ_WRITE_TOKEN` が自動でVercel側の環境変数に入る
3. ローカルでも同じ値を `.env.local` に追加する（`vercel env pull .env.local` でも可）
4. 初回のみ、ローカルの `data/articles.json` / `data/drafts.json` の内容をBlobへ移す:
   ```bash
   npm run seed-blob
   ```
   以後はBlob側が正のデータになる。ローカルの `data/*.json` は初期シード用の控えとして残るだけで、
   アプリはもう読みに行かない。

### 本番の自動実行について

[vercel.json](vercel.json) に `GET /api/cron/collect` を1時間おきに実行する
Vercel Cronを設定済み。Vercel側で `CRON_SECRET` を設定していれば追加作業なしで動く
(Mac側のスリープ状態に左右されない)。実行頻度を変える場合も、二重実行を避けるため
クラウド側だけを変更する。

#### 条件付き自動公開

`/api/cron/daily-auto-publish`を毎時15分・45分に実行し、各2時間枠で最低2件・最大5件を公開する。最低2件に届かない場合は同じ枠内で再試行し、良質な候補が追加された場合は最大5件まで公開できる。
公開候補の選び方は2026-09-04までの運用へ戻し、下書きを情報区分や媒体名で一律除外しない。
本文、参照可能な出典または公式リンク、カバー画像、具体的な商品検索語が揃った下書きからランダムに公開を試す。
YouTubeは4時間（6記事）につき最大2件まで先行選定し、残りを通常記事にする。
公開条件を満たすYouTube候補がない場合は無理に混ぜず、通常記事で公開枠を埋める。
女性向け単独記事は6記事中最大1件、PR TIMES由来とFASHIONSNAP由来はそれぞれJSTで1日最大3件に抑える。FASHIONSNAPは従来どおり8時間ごと最大1件に分散し、同じ日次上限をX投稿候補にも適用する。
Goss!p・リークは未確認表示を必ず残し、断定情報としては扱わない。
状態ファイルで同じJSTの2時間枠の公開数を記録し、5件に達した後の重複実行を防止する。

#### 公開済み記事の自動再確認

`/api/cron/recheck-published` を毎日7:30（JST）に実行する。過去120日以内の記事から、記事に保存済みの
確認済み公式商品ページまたは楽天の商品詳細ページを持つものを1回最大4件再確認する。価格・発売日・本文に
更新があれば既存URLのまま更新し、Goss!pは商品実在の根拠を確認できた場合だけREPORTへ変更する。リークは
解除しない。検索結果や推測した公式ドメインは使わず、カバー画像・ギャラリー画像の追加・削除も行わない。
楽天の商品詳細ページを確認できた場合は、楽天検索リンクを同じA8楽天プログラムの商品ディープリンクへ
自動更新する。検索結果・店舗トップ・類似商品ページは商品ディープリンクの根拠にしない。

#### X配信キュー

`/api/cron/social-queue` を毎時20分に実行し、公開記事からX向け投稿候補を自動生成する。
優先順位は発売当日、24時間以内の販売情報更新、具体的な型番・発売日・公式リンクがある48時間以内の新着。
内部候補にはGoss!p・リークも未確認表示付きで保持する。TypefullyではGoss!pを1日最大1件まで公開し、リークは公開しない。
記事URLには `utm_source=x&utm_medium=social` を付ける。候補IDへJST日付を含めて同一日内の重複を防ぎ、
Typefully側では公開履歴を再確認して同一記事・商品を7日間再投稿しない。

読み取り専用の `/api/social-feed` をOpenClawのTypefully同期が取得し、公式X `@dropx3tokyo` の
内部候補16件から、Typefullyへ毎日10:00／11:00／12:00／13:00／14:00／15:00／16:00／17:00／18:00／20:00（JST）の最大10件を予約する。
ドメスティックブランド／ストリートブランドの新着・本日発売・更新情報を最大10件配信する。新着投稿は1日最大4件に抑え、本日発売と販売情報更新を優先する。Goss!pは未確認と明示して1日最大1件まで、リークは自動配信しない。候補が弱い日は10件を埋めない。
同一商品は7日間再投稿せず、同じ型番の商品は別記事でも当日1件にまとめる。
記事末には公式Xへの計測付きフォロー導線を置き、`social_follow_click` で配置別に効果を比較する。
候補は本日発売、24時間以内の販売情報更新、24時間以内の新着、24〜48時間の新着の順で扱い、
同じ種類では公開・更新時刻が新しい記事を優先する。
X投稿はファッション系カテゴリー、または本文にスニーカー・アパレル・服飾小物などの具体的な
ファッション商品がある記事に限定する。家電、食品・飲食、宿泊などの一般商材は投稿しない。
異業種コラボでもTシャツやスニーカー等のファッション商品が明示される場合は対象に残す。
管理画面 `/admin/social` で投稿文・カバー画像・選定理由を確認できる。
国内デザイナーズブランドの新着は、候補がある場合に16枠中最大4枠へ混ぜる。サイトの自動公開でも
国内ブランドを先頭へ固めず、通常記事2件ごとに1件を差し込む。いずれも24時間以内の鮮度、
メンズ中心、公式商品ページ・画像の確認条件を優先し、候補不足時に古い商品で枠を埋めない。

### ローカルcronは使用しない

macOSのTCC保護により、cron / launchdから`~/Desktop`配下へ安定してアクセスできないことを
実機で確認済み。定期収集は`vercel.json`のVercel Cronを唯一の実行元とし、ローカルcronを
追加しない。

### Googleインデックス監視

`npm run audit:indexability`は本番をGooglebotとして読み、`robots.txt`、通常sitemap、
ニュースsitemap、固定ページ、最新記事、日替わりサンプルを検査する。`/admin`と`/api/`は
意図した除外として扱い、公開URLのrobotsブロック、4xx/5xx、不正リダイレクト、noindexだけを
異常にする。一時的な429/5xxは3回まで再試行する。日次実行はOpenClaw Automationが担当し、
正常時は通知せず、異常時だけURL付きで修復・報告する。

## 管理画面 (`/admin`) の認証について

`ADMIN_PASSWORD` をcookie(sha256ハッシュ化・httpOnly)で照合する簡易的なパスワードゲート
（[proxy.ts](proxy.ts) / [lib/admin-auth.ts](lib/admin-auth.ts)）。本番公開する場合、
より強固な認証が必要ならVercel等のBasic認証機能やIP制限を重ねることを推奨する。
`ADMIN_PASSWORD` を設定しないと `/admin` には一切入れない（安全側のデフォルト）。

## 法令・アフィリエイト表記について

日本のステマ規制（景品表示法、2023年10月施行）対応として、アフィリエイトリンクを含む記事には
自動で「PR」バッジが付く（[components/AffiliateCTA.tsx](components/AffiliateCTA.tsx)）。
フッターとも連動する [app/disclaimer/page.tsx](app/disclaimer/page.tsx)（アフィリエイト表記・免責事項）
と [app/privacy/page.tsx](app/privacy/page.tsx)（プライバシーポリシー）は既に用意済みだが、
**運営者名・連絡先などのプレースホルダーは公開前に必ず実情報に差し替えること**。
A8.net等のASP審査でもこれらのページの実在が求められることが多い。

アフィリエイトリンクは必ず [lib/affiliate.ts](lib/affiliate.ts) の `AffiliateCTA` コンポーネント経由で
描画すること。`rel="sponsored nofollow noopener noreferrer"` の付与と `javascript:` 等の危険なURLの
除外をここで一括して行っているため、素の `<a>` タグで直接埋め込まない。

## ページ構成

| パス | 内容 |
| --- | --- |
| `/` | トップ（新着/おすすめタブ + サイドバー） |
| `/column` | 編集部コラム一覧 |
| `/picks` | 編集部おすすめ品（EDITOR’S PICKS）一覧 |
| `/category/[sneaker\|fashion]` | カテゴリー別一覧 |
| `/brand/[brand]` | ブランド別一覧 |
| `/calendar.ics` | 公開記事から生成する発売予定の購読カレンダー |
| `/style-by-age` | 20代後半〜40代の年代別スタイル入口 |
| `/tag/fashion` `/tag/late-20s-style` `/tag/30s-style` `/tag/40s-style` `/tag/mens-fashion` | 内容に基づくSEOテーマ別一覧 |
| `/archive/[YYYY-MM]` | 月別アーカイブ |
| `/articles/[slug]` | 記事詳細 |
| `/search?q=` | キーワード検索 |
| `/about` `/privacy` `/disclaimer` | 運営情報・法的ページ |
| `/for-brands` | プレスリリース・商品レビュー・広告掲載の受付方針 |
| `/admin` `/admin/drafts/[id]` `/admin/login` | 下書きレビュー・公開（要ログイン） |
| `/admin/operations` | 公開数・失敗理由・下書き滞留・媒体配分・再確認結果（要ログイン） |
| `/admin/monetization` | 購入導線・収益改善候補（要ログイン） |
| `/admin/social` | X投稿候補・UTM付き記事URL・画像の配信キュー（要ログイン） |

重点ブランドのうちA.PRESSE / COMOLI / AURALEE / Graphpaper / NICENESSは、単純な記事一覧ではなく、
独自説明・今後の発売予定・公式サイト・関連記事をまとめる常設ブランドハブとして表示する。
トップページから内部リンクし、サイトマップでは日次更新・優先度0.8として扱う。
`/calendar`はブランド絞り込みと直近／今後の発売区分を持ち、`/calendar.ics`から予定を購読できる。

## 既知の制約・今後の課題

- **Blobの同時更新**: 記事・下書き・収集状態はVercel Blob上のJSONを単位として読み書きする。現在の
  規模では運用できているが、同時編集やデータ量が増えた段階でDB移行を検討する。
- **人気ランキング**: 直近7日間の閲覧・読了・購入クリックを匿名集計して順位付けする。データが少ない時や
  集計取得に失敗した時は、注目記事・新着記事へ自動でフォールバックする。
- **画像**: シード記事のカバー画像は `placehold.co` のプレースホルダー。実運用では提携ASP/ブランドが
  提供する商品画像、または自分で用意した画像に差し替える。
- **ページネーション**: 一覧・管理画面とも実装済み。記事数を減らさず、表示単位を分割している。

## SEOテーマと自動改善

`lib/seo-topics.ts` が記事本文・カテゴリー・既存タグから関連テーマを機械判定する。全記事へ一律に
検索語を追加せず、内容に根拠がある場合だけ「ファッション」「20代後半おしゃれ」「30代おしゃれ」「40代おしゃれ」「メンズファッション」を
補い、専用一覧・記事内リンク・JSON-LD・サイトマップへ反映する。Googleのmeta keywordsは使用しない。

毎日9:20 JSTのOpenClaw automation `drop-growth-obsidian-sync` がGrowth OSのGA4／Search Consoleを
読み取り専用で取得し、Obsidianの収益ダッシュボードとSEO改善キューを更新する。順位4〜20位、低CTR、
表示があるのにクリック0の記事を候補化するが、記事本文やタイトルは自動で書き換えない。

日次バックアップは `data/backup-health.json` へ完了時刻・対象容量・失敗を記録し、
`/admin/operations` で36時間以上停止した場合に警告する。
# Obsidian収益運用

管理画面の `/admin/monetization` では、公開数・古い下書き・購入導線カバー率と、優先改善候補を確認できる。

```bash
npm run obsidian:sync
```

上記で `koh_Knowledge/03_Projects/DROP DROP DROP/` に次を同期する。

- `DROP DROP DROP Monetization Dashboard.md`: KPIと改善候補（実行ごとに更新）
- `DROP DROP DROP Monetization Experiments.md`: バナー比較・判断ログ（初回だけ作成し、その後は上書きしない）

`.env.local` に `BLOB_READ_WRITE_TOKEN` がある場合は本番Blobを使用し、無い場合はリポジトリ内JSONを参考値として使う。秘密情報をObsidianへ書き出さない。
