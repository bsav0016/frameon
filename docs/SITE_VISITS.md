# Counting visits to the website

The FrameOn website (GitHub Pages, built by `scripts/build-site.mjs` into `site-out/`) can count visitors with [GoatCounter](https://www.goatcounter.com). It is off until you turn it on, it is for the website only, and the app has no analytics.

What it does and does not do: GoatCounter sets no cookies and does not store the visitor's IP address. It records the page, where the visit came from (for example Google), the browser, screen size and country. You see totals only. It ignores visits from local addresses (localhost, a file, a private network). The privacy policy says so (section "Website visits"). Hosted GoatCounter is free for non-commercial use.

## Turn it on

All the GitHub Pages sites share one GoatCounter site (domain `bsav0016.github.io`, dashboard `https://bsav0016.goatcounter.com`). They differ only by path, so type `/frameon/` into **Filter paths** in the dashboard to see this site on its own.

1. In this GitHub repository: **Settings > Secrets and variables > Actions > Variables > New repository variable**. Name `GOATCOUNTER_CODE`, value `bsav0016`. It is public by design: it ends up in every page's source.
2. Run the **Publish site** workflow (Actions > Publish site > Run workflow). The step "Add the visitor counter" says how many pages it changed.
3. Open the site, then reload the dashboard: your visit should show within a minute. (To leave yourself out, open the site once with `#toggle-goatcounter` added to the address; that sets a flag in your browser.)

To turn it off, delete the variable and run the workflow again.

## Details

- `scripts/analytics.js` adds one `<script>` to the head of every built page, in the CI copy only (nothing is committed). With no `GOATCOUNTER_CODE` it changes nothing. The Google verification file is left alone.
- A code that is not made of lowercase letters, digits and hyphens fails the build rather than putting odd text in every page.
- Running the workflow twice does not add the counter twice.
- If an ad blocker blocks GoatCounter (`gc.zgo.at`), that visitor is not counted, so the numbers are a floor.
