# Google Play

Everything needed to publish Knowlio on Google Play as an Android app (a Trusted Web Activity built with PWABuilder). This folder is not deployed.

| File | What |
|---|---|
| [release-guide.md](release-guide.md) | Step by step, from the developer account to production, with the checklist of what only the owner can do |
| [store-listing.md](store-listing.md) | Name, short and full description in English and Hebrew, search terms, category, contact details, image alt text |
| [data-safety.md](data-safety.md) | Data safety, content rating, target audience and the other App content answers, from the code; privacy policy gaps |
| [graphics/](graphics/) | Store icon (512 x 512), feature graphic per language (1024 x 500), five phone screenshots per language (1080 x 1920) |

Decided: a new personal developer account, and the app's permanent address `https://knowlio-app-97a42.web.app` (see [Decided](release-guide.md#decided)).

Related code:
- `scripts/assetLinks.mjs`: writes `.well-known/assetlinks.json` into the build from the repository variables `ANDROID_PACKAGE_NAME` and `ANDROID_CERT_SHA256`, and checks the live file after each deploy (`.github/workflows/publish-site.yml`). Without the variables no file is published.
- `scripts/captureScreenshots.mjs --store`: retakes the graphics from a production build ([how](release-guide.md#retaking-the-screenshots)).
