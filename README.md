# RideTrace by Subodh

[Open RideTrace](https://hitandthrow.github.io/ridetrace/) and paste a shared Rapido link or trip ID. The first screen shows Google Maps centered on Connaught Place in Delhi when a browser key is configured. Without a working key, ride details remain available and the map shows setup or reload instructions. Ride markers and route lines appear only after a trip loads.

## Development

Use Node 22 or later. Run these commands from the repository root.

```sh
npm ci --prefix components --ignore-scripts
(cd components && node build.mjs)
npm test
python3 -m http.server 4781 --bind 127.0.0.1
```

Open [the local tracker](http://127.0.0.1:4781/). On phones, drag or tap the sheet handle to keep the map open with the ride status, ETA, vehicle, fare and payment method. Tap it again to return to the full details.

## GitHub Pages

1. Put the **contents** of this directory at the root of your repository on branch `main`, including `.github/workflows/pages.yml`.
2. In **Settings → Pages → Build and deployment** select **GitHub Actions**. Run **Actions → Publish RideTrace → Run workflow** or push to `main`. The workflow runs tests, builds the ride components, stages the runtime files and deploys the static site. Set up the browser key below so shared links load Google Maps for every viewer.
3. Enable billing and the Maps JavaScript API. Set the repository Actions secret `GOOGLE_MAPS_API_KEY` to a browser key restricted to the Maps JavaScript API. For estimated routes when Rapido omits the completed route, also enable the Routes API and allow it on this key. Restrict the key to your actual site, for example `https://YOUR-USERNAME.github.io/*`. Use a separate development key allowing `http://127.0.0.1:4781/*` for local testing. A deployed browser key is visible to site visitors. Set quotas and billing alerts. You can also enter a key for this tab in **How it works → Map settings**.
4. For optional captain photos, see the section below. Rerun the workflow after changing the secret or variable. Check tracking with a ride shared with you on the deployed origin.

See [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) and [Google key restrictions](https://developers.google.com/maps/api-security-best-practices).

### Cache and shared links

The Pages build places JavaScript modules and the avatar bundle in a directory specific to the workflow run and attempt. The public `?v=` value tells browsers which build to load. Ride IDs stay in the fragment on new shares. If an older page references a retired build, the page retries once with a fresh URL and preserves the ride fragment.

## Captain photos

RideTrace recognizes both Rapido tracker links under `trk-api.rapido.bike/api/static/` and customer photo links under `customer.rapido.bike/static/file/v1/`. Both use the same resolver, including on completed rides.

[api/avatar.js](api/avatar.js) runs separately as a Vercel Function. The browser posts only the image path suffix and its query as plain text. The function requests the corresponding Rapido `/api/static/` resource with the tracker origin, referrer and mobile user agent. It returns a signed HTTPS image URL from an allowed Google host with private, no-store headers. The browser then loads the image. No ride ID, OTP or location is sent to this function by the tracker. If photo resolution fails, the avatar shows initials and retries after a minute during live tracking.

For a separate deployment, set the Vercel project’s `SITE_ORIGIN` to your Pages origin without a path or trailing slash. The default is `https://hitandthrow.github.io`. Run `vercel deploy --prod` from the project root and set the GitHub Actions repository variable `AVATAR_RESOLVER` to the production URL ending in `/api/avatar`. Rerun the Pages workflow. Deploy function changes separately. Origin filtering restricts browsers and does not authenticate callers.

## How tracking works

- The browser requests `https://trk-api.rapido.bike/api/track/<id>` without cookies. The normal interval is 4 seconds after the previous response. Tracking pauses in hidden tabs, backs off on temporary errors, and stops on completion, cancellation or an unavailable trip. A failed initial request offers the official tracker. Rapido controls this endpoint, its response shape and cross-origin access.
- Accepted inputs include raw alphanumeric IDs, `https://trk.rapido.bike/RAPIDO/<id>`, shared text containing that URL, `#id=<id>`, and `?id=<id>` on the homepage. New shares use the URL fragment. Treat the entire link as private.
- **Live route** comes from Rapido's encoded `polyline` at precision 5. A missing or malformed line leaves the markers only. Movement between GPS fixes follows nearby turns on that polyline when possible. The marker ends at the reported coordinates.
- **Completed rides** show pickup and destination with the full Rapido route when available. A partial final leg is ignored. The current tab can reuse continuous in-ride positions near both stops or a previous full in-ride route. These are labeled separately and cleared when tracking stops. If neither is available and both stops are known, a live link can make one billable Google Routes request for an estimated driving path. This estimate may differ from the actual ride. If that request fails, the markers and a Google Maps directions link remain. Cancelled rides and snapshots never request estimates.
- **Drop time** stays visible on the collapsed sheet. RideTrace shows Rapido’s `droppedAt` for completed rides. A clock reading stays undated. Absolute timestamps include the date in India. If the time is missing or invalid, the heading reads “Ride completed”.
- **Copy buttons** beside the pickup address, destination and trip ID appear only when Rapido supplies those details. The trip ID button copies `uniqueId`, never the private tracking token.
- **Vehicle and fare** stay visible when the mobile sheet is collapsed. The summary and moving map marker share distinct icons for Bike, E-rickshaw, Auto, Cab and Cab XL. The amount comes from Rapido’s `pricing.amount` and is labeled as an estimate until completion. The panel shows a trip ID only when Rapido returns a `uniqueId`.
- **ETA** comes directly from each Rapido tracking response. For pickup, the app prefers `eta`. During a ride, it prefers `riderLocation.eta`. If the preferred value is unavailable, it checks the other field. An unavailable or interrupted estimate is hidden. Google does not supply the ETA.
- **Estimated pickup and drop-off times** use the time of the latest live response plus Rapido’s ETA in minutes. The time is displayed in India Standard Time with the date added for arrivals after midnight. A snapshot, interrupted update or missing ETA never produces an arrival clock time. Completed trips use the actual drop time when available.
- **Distance left** is an estimate calculated on the device from Rapido’s latest route. RideTrace locates the captain on the route and adds up the remaining segments to pickup before the ride or to the destination during the ride. The route can omit small turns. The estimate disappears if updates fail, the route misses the current stop, or the captain is too far from the route. No extra network request is needed.
- **OTP** is masked and can be revealed only for known pre-start states when present. Starting a ride clears the code and locks it out for that tracking session, even if a late pre-start response arrives. Hidden tabs, interrupted updates and unknown statuses do not expose a code.
- **Snapshot** under How it works displays a single response without polling or photo resolution. The map can request tiles for the displayed area. See [privacy and terms](privacy.html).

## Components and verification

The mobile panel adapts the [21st.dev Astryx Bottom Sheet](https://21st.dev/@Astryxdesign/components/astryx-bottom-sheet) interaction pattern for a non-modal map. The Astryx Avatar component loads on demand. The Pages workflow builds `vendor/ride.js` and `vendor/ride.css` from the source and lockfile in `components/`. Unit tests use synthetic data.

Lucide, Plus Jakarta Sans and Inter licenses are bundled in `vendor/`. The scooter illustration was created for this project with OpenAI image generation.

RideTrace is independent of Rapido. Review the site's privacy and terms page before public deployment.
