# Catawba Ridge Theatre • February 2027
Preview with the separate standalone HTML file. Its sample data resets on reload.
The site directory is the production build. Keep the repository's existing GitHub Pages workflow.
Before release, confirm the Ludus campaign URL in site/core.mjs and test student attribution. Ludus fundraiser 8073 is OFF. Keep DONATIONS_OPEN false until the dedicated page is live and verified. The inactive address redirects to general donations. No automatic payment reconciliation is assumed.
Coordinate the site release with february.sql in one database transaction. It targets the existing theatre schema and stops if reservations exist. Do not apply while April is still accepting reservations.
Run node --test tests/calendar-core.test.mjs tests/stress.test.mjs with Node 22+. Browser checks require Playwright and Chromium. Verify sign-in, calendar creation, sharing, payment tracking and admin permissions before opening donations.
Production photography from https://crhstheatre.ludus.com/
Kit from https://www.onlineeei.com/50x8_backdrop_kit.cfm
Example camera from https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=800&q=85
