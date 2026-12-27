# RideTrace by Subodh

[Open RideTrace](https://hitandthrow.github.io/ridetrace/) and paste a shared Rapido link or trip ID. The first screen shows a map of Delhi centered on Connaught Place. Ride markers and route lines appear only after a trip loads.

## Development

Use Node 22 or later. Run these commands from the repository root.

```sh
npm ci --prefix components --ignore-scripts
(cd components && node build.mjs)
npm test
python3 -m http.server 4781 --bind 127.0.0.1
```

Open [the local tracker](http://127.0.0.1:4781/). On phones, drag or tap the sheet handle to keep the map open with the ride status and ETA. Tap it again to return to the full details.

## GitHub Pages

1. Put the **contents** of this directory at the root of your repository on branch `main`, including `.github/workflows/pages.yml`.
2. In **Settings → Pages → Build and deployment** select **GitHub Actions**. Run **Actions → Publish RideTrace → Run workflow** or push to `main`. The workflow runs tests, builds the ride components, stages the runtime files and deploys the static site. Neither a key nor a resolver is required.
3. For Google Maps and traffic estimates, enable billing, Maps JavaScript API and Routes API in the same Google Cloud project. Set the repository Actions secret `GOOGLE_MAPS_API_KEY` to a browser key restricted to both APIs. Restrict the key to your actual site, for example `https://YOUR-USERNAME.github.io/*`. Use a separate development key allowing `http://127.0.0.1:4781/*` for local testing. A deployed browser key is visible to site visitors. Set quotas and billing alerts. You can also enter a key for this tab in **How it works → Map settings**.
4. For optional captain photos, see the section below. Rerun the workflow after changing the secret or variable. Check tracking with a ride shared with you on the deployed origin.

See [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) and [Google key restrictions](https://developers.google.com/maps/api-security-best-practices).

## Captain photos

[api/avatar.js](api/avatar.js) runs separately as a Vercel Function. The browser posts only the image path suffix and its query as plain text. The function requests the corresponding Rapido `/api/static/` resource with the tracker origin, referrer and mobile user agent. It returns a signed HTTPS image URL from an allowed Google host with private, no-store headers. The browser then loads the image. No ride ID, OTP or location is sent to this function by the tracker. If photo resolution fails, the avatar shows initials and retries after a minute during live tracking.

For a separate deployment, set the Vercel project’s `SITE_ORIGIN` to your Pages origin without a path or trailing slash. The default is `https://hitandthrow.github.io`. Run `vercel deploy --prod` from the project root and set the GitHub Actions repository variable `AVATAR_RESOLVER` to the production URL ending in `/api/avatar`. Rerun the Pages workflow. Deploy function changes separately. Origin filtering restricts browsers and does not authenticate callers.

## How tracking works

- The browser requests `https://trk-api.rapido.bike/api/track/<id>` without cookies. The normal interval is 4 seconds after the previous response. Tracking pauses in hidden tabs, backs off on temporary errors, and stops on completion, cancellation or an unavailable trip. A failed initial request offers the official tracker. Rapido controls this endpoint, its response shape and cross-origin access.
- Accepted inputs include raw alphanumeric IDs, `https://trk.rapido.bike/RAPIDO/<id>`, shared text containing that URL, `#id=<id>`, and `?id=<id>` on the homepage. New shares use the URL fragment. Treat the entire link as private.
- **Route** comes only from Rapido's encoded `polyline` at precision 5. A missing or malformed line leaves the markers only. Movement between GPS fixes follows nearby turns on that polyline when possible. The marker ends at the reported coordinates.
- **ETA** uses [Google Maps Route Matrix](https://developers.google.com/maps/documentation/javascript/reference/route-matrix) with traffic. The origin is the latest captain location. The target is pickup before the ride and drop-off during it. Bike rides use two-wheeler mode and other rides use driving mode. Google estimates travel time independently and may choose a different path from the Rapido line on screen. The tracker requests one estimate per minute while visible, with an immediate refresh for a new leg. Google usage may incur charges.
- When Google cannot provide a traffic estimate, the app labels the fallback as Rapido. Before pickup it prefers `eta`, then `riderLocation.eta` after pickup. No estimate appears if both sources are unavailable.
- **OTP** is masked and can be revealed only for known pre-start states when present. Starting a ride clears the code and locks it out for that tracking session, even if a late pre-start response arrives. Hidden tabs, interrupted updates and unknown statuses do not expose a code.
- **Snapshot** under How it works displays a single response without polling or photo resolution. The map can request tiles for the displayed area. See [privacy and terms](privacy.html).

## Components and verification

The mobile panel adapts the [21st.dev Astryx Bottom Sheet](https://21st.dev/@Astryxdesign/components/astryx-bottom-sheet) interaction pattern for a non-modal map. The Astryx Avatar and MetadataList components load on demand. The Pages workflow builds `vendor/ride.js` and `vendor/ride.css` from the source and lockfile in `components/`. Unit tests use synthetic data.

The Delhi preview is an original rendering using [OpenFreeMap](https://openfreemap.org/) and [© OpenMapTiles](https://openmaptiles.org/) data from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Street tiles follow the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). Review provider capacity before larger deployments. Leaflet, Lucide, Plus Jakarta Sans and Inter licenses are bundled in `vendor/`. The scooter illustration was created for this project with OpenAI image generation.

RideTrace is independent of Rapido. Review the site's privacy and terms page before public deployment.
