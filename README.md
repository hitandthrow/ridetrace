# RideTrace

A static, responsive viewer for shared Rapido trips. The site needs no PHP, database, build tools or tracking proxy. The first screen shows a labeled Bengaluru demo. Choose **Try a demo ride** for simulated movement, or paste a shared link or trip ID.

## Try it locally

From this folder run `python3 -m http.server 4781 --bind 127.0.0.1`. Visit [the local tracker](http://127.0.0.1:4781/). Use HTTP or HTTPS for ES modules. Opening index.html directly from disk will not work.

Live tracking, route display and ETA work without a Google key when Rapido permits the request. OpenStreetMap is the default. The demo uses simulated positions and times. On phones, drag or tap the sheet handle to keep the map open with the ride status and ETA. Tap it again to return to the full details.

## GitHub Pages

1. Put the **contents** of this directory at the root of your repository on branch `main`, including `.github/workflows/pages.yml`.
2. In **Settings → Pages → Build and deployment** select **GitHub Actions**. Run **Actions → Publish RideTrace → Run workflow** or push to `main`. The workflow runs tests, stages the runtime files and deploys the static site. Neither a key nor a resolver is required.
3. For an optional Google base map, set the repository Actions secret `GOOGLE_MAPS_API_KEY` to a website-restricted Maps JavaScript API key. Restrict the key to your actual site, for example `https://YOUR-USERNAME.github.io/*`. Use a separate development key allowing `http://127.0.0.1:4781/*` for local testing. A deployed browser key is visible to site visitors. Set quotas and billing alerts. You can also enter a key for this tab in **How it works → Map settings**. There are no Google Routes or ETA calls.
4. For optional captain photos, see the section below. Rerun the workflow after changing the secret or variable. Check tracking with a ride shared with you on the deployed origin.

See [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) and [Google key restrictions](https://developers.google.com/maps/api-security-best-practices).

## Captain photos

The normal Rapido `/api/static/` URL points at an image resolver. The browser does not request that endpoint directly or use it as an image. The static site defaults to initials generated on-device. An already signed, permitted Google image URL can be displayed directly.

**To enable the optional resolver**, set `SITE_ORIGIN` in [avatar-worker/wrangler.toml](avatar-worker/wrangler.toml) to the exact frontend origin, for example `https://YOUR-USERNAME.github.io`, without a repository path or trailing slash. Deploy the included module from the `avatar-worker` directory with [Wrangler](https://developers.cloudflare.com/workers/wrangler/commands/workers/) using `npx wrangler deploy`. Set **Settings → Secrets and variables → Actions → Variables → New repository variable** named `AVATAR_RESOLVER` to the resulting HTTPS Worker URL and rerun Pages.

An existing trusted HTTPS avatar service compatible with `avatar.php?u=...` can be used instead. It must allow your Pages origin through CORS and return JSON with a signed `url` field. For manual hosting, configure the URL in `js/config.js`. No Worker runs on GitHub Pages itself.

Only the static path suffix and its image query are forwarded. The included resolver accepts one web origin, forwards requests only to Rapido's static endpoint and returns a signed Google image URL with no-store headers. Origin checks alone do not authenticate callers. Keep request logs private, use hosting rate limits and only enable the service for permitted use. Photos depend on Rapido accepting the request. A missing photo or resolver failure leaves the captain's initials in place. Ride tracking never passes through the resolver.

## How tracking works

- The browser requests `https://trk-api.rapido.bike/api/track/<id>` without cookies. The normal interval is 4 seconds after the previous response. Tracking pauses in hidden tabs, backs off on temporary errors, and stops on completion, cancellation or an unavailable trip. A failed initial request offers the official tracker. Rapido controls this endpoint, its response shape and cross-origin access.
- Accepted inputs include raw alphanumeric IDs, `https://trk.rapido.bike/RAPIDO/<id>`, shared text containing that URL, `#id=<id>`, and legacy `track.html?id=<id>` links. New shares use the URL fragment. Treat the entire link as private.
- **Route** comes only from Rapido's encoded `polyline` at precision 5. A missing or malformed line leaves the markers only. Movement between GPS fixes follows nearby turns on that polyline when possible. The marker ends at the reported coordinates.
- **ETA** uses Rapido minutes directly on every update. Heading to pickup, the app prefers `eta`. After pickup, it prefers `riderLocation.eta`. If the preferred value is missing, it tries the other Rapido field. Zero is preserved. The app hides an unavailable estimate and does not synthesize a countdown.
- **OTP** is masked and can be revealed only for known pre-start states when present. Starting a ride clears the code and locks it out for that tracking session, even if a late pre-start response arrives. Hidden tabs, interrupted updates and unknown statuses do not expose a code.
- **Snapshot** under How it works displays a single response without polling or photo resolution. The map can request tiles for the displayed area. See [privacy and terms](privacy.html).

## Components and verification

The mobile panel adapts the [21st.dev Astryx Bottom Sheet](https://21st.dev/@Astryxdesign/components/astryx-bottom-sheet) interaction pattern for a non-modal map. The compiled Astryx Avatar and MetadataList components load on demand from `vendor/ride.js` and `vendor/ride.css`. Component source and lockfile are in `components/`. Only to rebuild those two files, run `npm ci` followed by `node build.mjs` inside `components/`. No Node runtime is needed for hosting.

Run `node tests/trip.test.js` with Node 22 or later. Tests use synthetic data. The browser integration and resolver were checked with simulated responses. Confirm with an authorized active ride and the configured photo service before relying on live results.

The Bengaluru preview is an original rendering using [OpenFreeMap](https://openfreemap.org/) and [© OpenMapTiles](https://openmaptiles.org/) data from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Street tiles follow the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). Review provider capacity before larger deployments. Leaflet, Lucide, Plus Jakarta Sans and Inter licenses are bundled in `vendor/`. The scooter illustration was created for this project with OpenAI image generation.

RideTrace is independent of Rapido. Review the site's privacy and terms page before public deployment.
