# MathVisuals: launch checklist

Items marked **[blocker]** will break something or cause a real problem if skipped.

## 0. Uploading this version (MathVisuals-2)

- [ ] Download a copy of what is on the server now, including `data/submissions.csv`, so you can go back.
- [ ] **[blocker]** Open the server's `.htaccess` and compare it with the new one before replacing it. The live site sends http visitors to `https://mathvisuals.online`. If lines starting with `Rewrite` in the server's file do that, copy them into the new file first.
- [ ] Upload everything **inside** `MathVisuals.online/`, including the hidden `.htaccess`, to the site's root folder.
- [ ] **[blocker]** Don't delete the server's `data/` folder. It holds the suggestions teachers have sent.
- [ ] **[blocker]** Delete `README.md` and `TODO.md` from the server. They were public when the audit checked. Uploading doesn't remove them.
- [ ] Optional: delete the old `assets/img/tools/` folder from the server. Nothing uses it now.
- [ ] Open these and check they say the page isn't here: `/README.md`, `/TODO.md`, `/data/submissions.csv`.
- [ ] Open `http://mathvisuals.online` and check that it still becomes `https://mathvisuals.online`.
- [ ] Open all 15 tools from the homepage.

## In your classroom (nobody else can check these)

- [ ] Measure the height of the projected picture and the distance to the last row. The type sizes assume 2 feet and 20 to 30 feet.
- [ ] Ask a colleague in the last seat to copy "3 − (−2) = 5" and three axis numbers.
- [ ] Lights on, blinds open: which theme is easier to read?
- [ ] On the whiteboard, drag a tile, a point and the end of a line with a finger and with the pen.
- [ ] Open one tool on a student Chromebook and one on an iPad.
- [ ] In the Trig Ratio Explorer, print one worksheet and its answer key, and check both on paper (Practice, then Print).

## 1. Domain and hosting

- [x] Choose the domain: **mathvisuals.online**. Buy it if you haven't yet.
- [ ] **[blocker]** Choose a host that runs **Apache** (so `.htaccess` works) and **PHP 8.1 or newer**.
      `contact.php` uses `str_contains()` and the `never` return type, which crash on PHP 8.0 and older.
      If the host uses Nginx instead, `data/.htaccess` is ignored and `data/submissions.csv` (teachers' names and emails) becomes publicly downloadable. Block `/data/` in the Nginx config or move the file outside the web root.
- [ ] **[blocker]** Put the site at the **domain root** (e.g. `public_html/`), not in a sub-folder. Otherwise the 404 page and the `/404.html` rule in `.htaccess` break.
- [x] Turn on HTTPS (free Let's Encrypt certificate on most hosts).
- [x] HTTP→HTTPS redirect: working on the live site on 2026-12-22 (see section 0 before you replace `.htaccess`). If it is ever lost, these lines in `.htaccess` do it. The site uses `mathvisuals.online` without `www`, so this also sends `www.` visitors there:
      ```apache
      RewriteEngine On
      RewriteCond %{HTTPS} off [OR]
      RewriteCond %{HTTP_HOST} ^www\. [NC]
      RewriteRule ^ https://mathvisuals.online%{REQUEST_URI} [L,R=301]
      ```

## 2. Replace placeholders

- [x] Replace the placeholder domain with `https://mathvisuals.online` in every file.
- [x] Set `CONTACT_TO` in `contact.php` (line 25).
- [x] Update the `<lastmod>` dates in `sitemap.xml` (set to 2026-12-22; change them if you launch much later).

## 3. Contact form

- [x] Set the `From:` header in `contact.php` to `no-reply@mathvisuals.online`.
- [ ] If your host offers it, set up SPF/DKIM for `mathvisuals.online` (usually a few DNS records in the host's control panel). Gmail is much more likely to deliver mail "from" your domain when they exist.
- [ ] Make sure the `data/` folder is **writable** by PHP on the server, so `submissions.csv` can be created.
- [ ] Check that `https://mathvisuals.online/data/submissions.csv` returns **403 Forbidden** in a browser.
- [ ] Send a test submission on the live site, both with JavaScript on and with it off (the no-JS path redirects to `thank-you.html`). Confirm the email arrives and the CSV row is saved.
- [ ] Optional hardening: the spam timer is skipped when the hidden `started` field is missing, and the rate limit relies on a session cookie that bots don't keep. Consider rejecting a missing `started` value, or adding a captcha (e.g. Cloudflare Turnstile) if spam shows up.

## 4. Privacy and legal

- [x] Add a privacy policy page (`privacy.html`), linked in every footer, next to the form's email field, and in `sitemap.xml`.
- [ ] Read the privacy policy and confirm every statement is true for you (for example, the promise to answer requests within 30 days).
- [ ] Optional: self-host the Atkinson Hyperlegible font files instead of loading them from Google. This makes the site faster and removes the third-party request (relevant for EU visitors under GDPR). If you do, remove the Google Fonts section from the privacy policy.
- [x] State the copyright: every footer, the home-page FAQ, the Fraction Visualizer FAQ and each tool's structured data say the tools are your copyright and free to use for now.

## 5. Decide what not to upload

- [x] Keep `README.md` and `TODO.md` out of the upload folder. `.htaccess` also blocks them.
- [ ] Decide whether `style-guide.html` should be public. It's `noindex`, but anyone can open it if they find the link.
- [ ] Don't upload any local `data/submissions.csv` test file.

## 6. Test everything

- [x] Check every link on every page (`node site.js links`). Do it once more on the live site.
- [ ] Test in Chrome, Edge, Firefox and Safari (including iPhone/iPad Safari).
- [ ] Test on a phone, a tablet, and on a **real projector or big screen**.
- [x] Test light and dark mode on every page.
- [x] Test keyboard-only use.
- [ ] Test with a screen reader (NVDA or VoiceOver).
- [ ] Run Lighthouse in Chrome DevTools on the home page and one tool page. Aim for 90+ in every category.
- [ ] Run the HTML through https://validator.w3.org/.
- [ ] Check the structured data with Google's Rich Results Test.
- [ ] Preview the share images (`assets/img/og/*.jpg`) with https://www.opengraph.xyz/ or the LinkedIn Post Inspector.
- [ ] Open a nonexistent URL on the live site and confirm the custom 404 page appears with working links.
- [ ] Proofread all text: home page, About, FAQ, teacher notes on each tool page, thank-you page, 404 page, privacy policy.

## 7. After launch

- [ ] Submit `sitemap.xml` in Google Search Console and Bing Webmaster Tools.
- [ ] Optional: add privacy-friendly analytics (e.g. Plausible or GoatCounter). If you do, mention it in the privacy policy.
- [ ] Commit `Personal/MathVisuals-2/` to git. It is untracked.
- [ ] Set up host backups, and download `data/submissions.csv` regularly.
- [ ] Optional: free uptime monitoring (e.g. UptimeRobot).
- [ ] Share the link with teachers and collect feedback.
