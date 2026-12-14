# Newsroom — Backend (Node + Express + MongoDB)

## Run
```bash
cp .env.example .env      # set MONGODB_URI, JWT secrets, Cloudinary keys
npm install
npm run seed              # admin user + FULL demo site: 12 categories, 5 authors, 36 bilingual articles (all with featured images), ads, comments, pages, menus, social links
npm run seed:fresh        # same, but wipes old content first (use this if you ran an older seed)
npm run dev               # http://localhost:5000
npm test                  # end-to-end API test (uses TEST_MONGODB_URI, default local newsroom_test DB; it DROPS that DB)
```
Default admin: `admin@newsroom.local` / `Admin@12345` (change in `.env` before seeding / change password after login).

## Highlights
- JWT access token (15m, Bearer) + rotating refresh token (httpOnly cookie, hashed in DB, reuse detection)
- Role/permission RBAC (editable in DB via /api/admin/roles), activity logs
- Bilingual content stored in MongoDB (en/hi): title, subtitle, excerpt, content, slug, SEO fields
- Hindi is public only after `translation/review → approve`; missing translation returns `404 TRANSLATION_UNAVAILABLE` with `availableLangs` (never English shown as Hindi)
- Editorial workflow: draft → pending_review → approved → published / scheduled (auto-publish job) → unpublished → archived
- Cloudinary: server-side upload (MIME + size validated), replace (keeps media id), delete with reference check (`?force=true` clears references), auto format/quality/responsive URLs
- SEO engine: per-language title/description/canonical/robots/OG/Twitter/hreflang+x-default/JSON-LD (NewsArticle, CollectionPage, Person, WebPage, WebSite) from `/api/public/*` responses; `/sitemap.xml` (hreflang) and `/robots.txt`
- HTML content sanitised server-side (script/XSS stripped; only YouTube/Vimeo iframes)

## API map
Public (`?lang=en|hi`): `/api/public/{home,articles,articles/:slug,articles/:id/view,categories,categories/:slug,authors/:slug,pages/:slug,search,search/suggest,breaking,ads,menus,settings,newsletter/subscribe,articles/:id/comments}`
Auth: `/api/auth/{login,refresh,logout,me,password}`
Admin (Bearer): `/api/admin/{stats,analytics,search,articles,articles/:id/transition,articles/:id/translation/{review,generate},articles/:id/preview,articles/review-queue,media,categories,authors,breaking-news,comments,advertisements,users,roles,settings/{site|seo},menus,newsletters,subscribers,pages,activity-logs}`

## Optional
- `TRANSLATE_API_URL` / `TRANSLATE_API_KEY`: plug any machine-translation HTTP service for Hindi *drafts* (still need human approval).
- Newsletter "send" marks as sent; connect SMTP/SES/SendGrid in `routes/admin.js` to actually deliver.

## Demo content & images
- All demo text is fictional placeholder content; replace it from the admin panel.
- Demo artwork (abstract illustrations) lives in `seed-assets/public` and is served at `/static/...` by this API. Set `API_PUBLIC_URL` in `.env`
  to the public URL of the API (e.g. `https://api.yourdomain.com`) BEFORE seeding, because image and OG URLs are stored as absolute URLs.
- Demo media is flagged `external` — the app never tries to delete/transform it on Cloudinary. Anything you upload later goes to Cloudinary.
- `npm run assets` regenerates the artwork (needs Python + Pillow + numpy); the generated files are already included.

## Open Graph image
Article OG image = the custom OG image if one is set, otherwise the featured image (same rule for category: category image; author: photo).
Sizes (width/height) and alt text are emitted too. Twitter card uses the same image.
