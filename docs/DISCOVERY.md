# OmniPlay search and visitor analytics

## Production rollout

[Web Analytics](https://vercel.com/anilsuvas-projects/games-frontend/analytics) is enabled on the included Hobby plan. [Google Search Console](https://search.google.com/search-console?resource_id=https%3A%2F%2Fgames.anilsuva.com%2F) verified the URL-prefix property through the domain provider. Keep the existing verification DNS record. No HTML tag or database is required.

1. Deploy the frontend changes through the normal production workflow. Vercel's system environment variables must be available at build time because the analytics component loads only when `VERCEL_ENV=production`.
2. Verify [robots.txt](https://games.anilsuva.com/robots.txt) and [sitemap.xml](https://games.anilsuva.com/sitemap.xml) return the new text and XML files. The sitemap should list the home page and all visible playable games.
3. Open [Sitemaps](https://search.google.com/search-console/sitemaps?resource_id=https%3A%2F%2Fgames.anilsuva.com%2F) and submit `sitemap.xml`. Check that Google can read it. Use URL Inspection on the homepage and a game page to check indexing status. Submission does not guarantee indexing.

If moving to another domain, set `NEXT_PUBLIC_SITE_URL` to the public origin and verify the new property. For optional HTML tag verification, set `GOOGLE_SITE_VERIFICATION` to the tag's public content value before building.

## Verify traffic

Open a production game page with extensions disabled, then follow a related game link. Check for successful requests to `/_vercel/insights/script.js` and the analytics view endpoint in the browser network panel. Check **Analytics** for page views and visitors. These count page visits, including game opens, not completed matches.

For a WhatsApp promotion, share [this Mini Golf Duel link](https://games.anilsuva.com/games/mini-golf-duel?utm_source=whatsapp&utm_medium=social&utm_campaign=first_players). Change the source for each channel. The analytics URL filter preserves only `utm_source`, `utm_medium` and `utm_campaign`. Keep personal information out of campaign tags. Use the in-game invite button for private matches.

## Local checks

From the repository root, run `npm run test:web` and `npm run build:web`. The sitemap follows the playable registry. When adding a game, update its description, how-to guide and related game links. No backend changes are needed on Render.
