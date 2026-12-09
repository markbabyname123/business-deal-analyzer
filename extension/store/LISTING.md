# Store listing: Business Deal Analyzer: Listing Import

Everything needed to submit the extension. Nothing has been submitted and no store account has been created.

## Files
| Store | Upload this zip | Notes |
|---|---|---|
| Chrome Web Store ($5 one-time developer fee) | `public/extension/business-deal-analyzer-chrome.zip` (also at https://businessdealanalyzer.com/extension/business-deal-analyzer-chrome.zip) | Manifest V3, manifest.json at the zip root |
| Microsoft Edge Add-ons (free) | `public/extension/business-deal-analyzer-edge.zip` | Same package as Chrome |
| Firefox Add-ons / AMO (free) | `public/extension/business-deal-analyzer-firefox.zip` | gecko id `deal-analyzer@businessdealanalyzer.com`, `data_collection_permissions: none`, Firefox 140+. Code is not minified or bundled, so no separate source upload is needed |

Images (this folder): `icon-128.png`, `screenshot-1.png`, `screenshot-2.png`, `screenshot-3.png` (all 1280x800), `promo-440x280.png` (small promo tile).

## Name
Business Deal Analyzer: Listing Import

## Summary (132 characters max)
Click on a business-for-sale listing to copy its asking price, revenue and cash flow into the free Business Deal Analyzer.

## Description
Looking at a business for sale? Click the Deal Analyzer button and the listing's numbers go straight into the free Business Deal Analyzer at businessdealanalyzer.com.

How it works
1. Open a business-for-sale listing on any website.
2. Click the Deal Analyzer button in your toolbar.
3. Check the numbers it found: asking price, revenue, cash flow / SDE, EBITDA, inventory, FF&E, year established, employees, location and title. Fix anything that is wrong.
4. Click "Open in Deal Analyzer". Cash after loan payments, cash-on-cash return, debt coverage, a five-year projection and a loan schedule appear straight away.

Private by design
- Reads a page only when you click, and only the tab you are looking at (activeTab). It never runs in the background and never visits other pages.
- Collects nothing, stores nothing and sends nothing. The numbers travel to the analyzer after the # in the address, which browsers never send to any server.
- No account, no ads, no analytics, no remote code.

Works on any listing site, with no site-specific scraping. You open the listing; the extension reads what is on your screen.

Educational estimates only. Not financial, legal or tax advice. Not affiliated with any marketplace.

## Category / language
Productivity (Chrome: "Productivity > Tools"; Edge: "Productivity"; Firefox: "Other" or "Shopping"). English.

## Single purpose (Chrome)
Copy the figures from the business-for-sale listing the user is viewing into the Business Deal Analyzer calculator, after the user reviews them.

## Permission justifications (Chrome)
- **activeTab**: after the user clicks the toolbar button, read the visible text of the current tab once to find the listing's figures. No access to any tab otherwise.
- **scripting**: run that one read-only function (returns the page text, heading and address) in the current tab, only after the click.
- No host permissions, no remote code.

## Data usage disclosures (Chrome privacy tab)
- Collects: none of the listed data types.
- Certify: not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not used for creditworthiness or lending.

## Privacy policy URL
https://businessdealanalyzer.com/extension/privacy/

## Homepage / support
https://businessdealanalyzer.com/extension/ · daniel@drvstaffing.com

## To submit (Daniel)
1. Chrome: sign in at https://chrome.google.com/webstore/devconsole with the Google account that should own it, pay the $5 fee, New item, upload the Chrome zip, paste the text above, add the images, set visibility Public, submit for review.
2. Edge: https://partner.microsoft.com/dashboard/microsoftedge (free), upload the Edge zip with the same text and images.
3. Firefox: https://addons.mozilla.org/developers/ (free), Submit a New Add-on, "On this site", upload the Firefox zip.
After approval, swap the download buttons on /extension/ for the store links.
