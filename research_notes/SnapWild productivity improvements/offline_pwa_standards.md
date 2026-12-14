# Offline-First PWA Features and Camera Trap Data Standards for SnapWild

## What PWA features matter most for field researchers?

### Takeaway
Install-to-home-screen, offline caching of the app shell, and background sync are the three highest-impact PWA features for field use; they transform a web app into something that feels native and works without connectivity.

### Cited Findings
- Chrome requires a web app manifest with `short_name` or `name`, icons (192px and 512px), `start_url`, and `display` set to `fullscreen`, `standalone`, `minimal-ui`, or `window-controls-overlay` to trigger the install prompt — [web.dev install criteria](https://web.dev/articles/install-criteria)
- The user must have clicked/tapped at least once and spent at least 30 seconds on the page before Chrome fires `beforeinstallprompt` — [web.dev install criteria](https://web.dev/articles/install-criteria)
- Users can manually install any HTTPS site even without meeting all criteria (Chrome) — [web.dev install criteria](https://web.dev/articles/install-criteria)
- Service workers intercept fetch events and can serve cached responses when the network is unavailable, enabling full offline operation for the app shell — [MDN PWA Caching Guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching)
- The Cache API stores Request/Response pairs and is usable from both the main thread and the service worker — [MDN PWA Caching Guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching)

### Inferences
- For SnapWild on GitHub Pages (already HTTPS), adding a manifest.json and service worker is sufficient to make the app installable on Android and desktop Chrome — no app store needed.
- An installed PWA gets its own window, home screen icon, and task-bar presence, which matters for field researchers who need quick access.
- The 30-second engagement heuristic means first-time users need a brief onboarding period before the install prompt appears; a manual "Install App" button using `beforeinstallprompt` can improve discoverability.

### Gaps
- Firefox and Safari PWA installability criteria were not fetched; Safari on iOS has historically had limited PWA support (no Background Sync, limited cache storage).

---

## How can a web app work offline and sync data when connectivity returns?

### Takeaway
The core stack is Service Workers for request interception, the Cache API for static assets, IndexedDB for structured data, and the Background Sync API for deferred writes — together they enable full offline data entry with automatic sync on reconnect.

### Cited Findings
- **Cache-first strategy**: Precache static resources in the service worker's `install` event using `cache.addAll()` inside `event.waitUntil()`. On fetch, return the cached version and fall back to network — [MDN PWA Caching Guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching)
- **Stale-while-revalidate**: Return the cache hit immediately but also fetch from the network and update the cache, ensuring fresh data on the next request — [MDN PWA Caching Guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching)
- **Network-first strategy**: Try the network, update cache on success, fall back to cache on failure; suited to frequently changing data like a message inbox — [MDN PWA Caching Guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching)
- Responses must be cloned before caching because a Response can be read only once — [MDN PWA Caching Guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching)
- Old caches should be cleaned up in the service worker's `activate` event; browsers rarely evict cache data automatically — [MDN PWA Caching Guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching)
- **Background Sync API**: Lets a web app register a sync request; the service worker receives a `sync` event when connectivity returns. Registration: `registration.sync.register("sync-tag")`. Handler: `self.addEventListener('sync', event => { event.waitUntil(doSync()) })` — [MDN Background Synchronization API](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API)
- Background Sync is marked "Limited availability" by MDN — it does not work in all major browsers (notably absent in Firefox and Safari as of the page's April 2024 update) — [MDN Background Synchronization API](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API)
- The Background Sync API is available only in secure contexts (HTTPS) and in Web Workers — [MDN Background Synchronization API](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API)
- MDN's offline/background operation guide lists these technologies: Service Worker API, Background Synchronization API, Background Fetch API, Periodic Background Synchronization API, Push API, Notifications API — [MDN Offline and background operation](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation)

### Inferences
- **Recommended architecture for SnapWild**:
  1. **App shell caching** (cache-first): Cache HTML, CSS, JS on install. The app loads instantly even offline.
  2. **IndexedDB for data**: Store observation records, deployment metadata, and pending uploads in IndexedDB. This is the offline "source of truth."
  3. **Background Sync for writes**: When a user saves an observation offline, queue it in IndexedDB and register a sync. When connectivity returns, the service worker pushes data to Google Apps Script.
  4. **Fallback for Safari/Firefox**: Since Background Sync is Chromium-only, implement a manual "Sync Now" button and an `online` event listener as fallback: `window.addEventListener('online', () => syncPendingData())`.
- IndexedDB has no practical size limit for structured data (browsers typically allow hundreds of MB), making it suitable for storing thousands of observation records offline.
- Google Apps Script backend works well here: the sync handler POSTs JSON to the Apps Script web app endpoint, which writes to Google Sheets.

### Gaps
- Exact IndexedDB storage quotas per browser were not researched.
- Periodic Background Sync API details were not fetched (it allows periodic sync even when the app is closed, but browser support is very limited).

---

## What strategies work for low-bandwidth sync of large media files?

### Takeaway
For 2G/3G environments, media files should be synced separately from metadata using chunked/resumable uploads, with metadata syncing first to ensure data integrity even if media upload is interrupted.

### Cited Findings
- The Background Fetch API is listed by MDN as a technology for offline/background operation — it handles large downloads/uploads that may take longer than a service worker's lifetime — [MDN Offline and background operation](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation)
- Caching is never appropriate for POST requests (Cache API limitation) — [MDN PWA Caching Guide](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Caching)

### Inferences
- **Metadata-first sync**: Sync observation records (small JSON) first over any connection. Queue media files for upload separately. This ensures the data layer is always current even if images haven't uploaded yet.
- **Resumable uploads to Google Drive**: Google Drive's resumable upload API supports chunked uploads that can resume after interruption — ideal for large camera trap images/videos over flaky connections. The Apps Script backend can initiate a resumable upload session and return the URI to the client.
- **Compression**: Resize images client-side before upload (e.g., generate a thumbnail for immediate sync, upload full-resolution when on WiFi). The `<canvas>` API can compress JPEG quality.
- **Upload queue with priority**: Implement a queue in IndexedDB that tracks upload state (pending, uploading, complete, failed). Process one file at a time on 2G; increase parallelism on faster connections. Use `navigator.connection.effectiveType` (Network Information API) to adapt.
- **Background Fetch API**: For very large files (video), Background Fetch keeps the download/upload alive even after the service worker terminates. Browser support is Chromium-only.
- **Practical strategy for GitHub Pages + Apps Script**:
  1. Store files in IndexedDB or as references to the device's file system
  2. Sync metadata via POST to Apps Script
  3. Upload media to Google Drive via the Drive API (using OAuth tokens) with resumable upload
  4. Record the Drive file ID back in the sheet

### Gaps
- Background Fetch API browser support details and exact API were not fetched.
- Google Drive resumable upload API specifics were not researched in this session.
- No published case studies on camera trap apps using PWA media sync were found.

---

## How should the app handle conflicts when offline edits sync with the server?

### Takeaway
For a small-team camera trap app, a "last-write-wins with conflict detection" strategy is practical; true multi-user real-time collaboration is unnecessary, but the app must detect and surface conflicts rather than silently overwriting data.

### Cited Findings
- No specific source was fetched on conflict resolution strategies for PWAs.

### Inferences
- **Last-write-wins with timestamps**: Each record carries a `lastModified` timestamp. On sync, compare the local timestamp with the server timestamp. If the server version is newer (edited by another team member), flag a conflict for user review rather than overwriting.
- **Record-level locking**: Since SnapWild uses Google Sheets as a backend, each row is a record. Conflicts are unlikely for camera trap data because observations are typically created once and rarely edited by multiple people simultaneously.
- **Conflict queue**: Store detected conflicts in a separate IndexedDB store. Show a "Conflicts" badge in the UI. Let users review side-by-side and choose which version to keep.
- **Append-only pattern**: For new observations, use append-only writes (never overwrite existing rows). This eliminates most conflicts. Edits to existing records are the only conflict source.
- **Google Sheets–specific approach**: Use the Sheets API's conditional update (check a version cell before writing) or use Apps Script locking (`LockService`) to prevent concurrent writes to the same row.

### Gaps
- No primary sources on PWA conflict resolution patterns were fetched. The inferences above are based on established patterns (CRDTs, optimistic concurrency) applied to this specific architecture.

---

## What is Camtrap DP and what does its schema cover?

### Takeaway
Camtrap DP (Camera Trap Data Package) is a community-developed, Frictionless Data Package–based exchange format consisting of a metadata file (datapackage.json) and three CSV tables (deployments, media, observations) that cover the full lifecycle of camera trap data from deployment through species identification.

### Cited Findings
- Camtrap DP is described as "a community-developed data exchange format for camera trap data," managed under TDWG MOBS, MIT licensed, DOI 10.5281/zenodo.10068759 — [GitHub tdwg/camtrap-dp](https://github.com/tdwg/camtrap-dp)
- The package is a Frictionless Data Package: `datapackage.json` plus three tabular data resources — [GitHub tdwg/camtrap-dp](https://github.com/tdwg/camtrap-dp)
- **deployments.csv** (primaryKey `deploymentID`): Required fields: `deploymentID`, `latitude`, `longitude`, `deploymentStart`, `deploymentEnd`. Optional: `locationID`, `locationName`, `coordinateUncertainty`, `cameraID`, `cameraModel`, `cameraDelay`, `cameraHeight`, `cameraDepth`, `cameraTilt`, `cameraHeading`, `detectionDistance`, `timestampIssues`, `baitUse`, `featureType` (enum: roadPaved, trailGame, culvert, burrow, carcass, waterSource), `habitat`, `deploymentGroups`, `deploymentTags`, `deploymentComments` — [GitHub tdwg/camtrap-dp](https://github.com/tdwg/camtrap-dp)
- **media.csv** (primaryKey `mediaID`, FK to deployments): Required: `mediaID`, `deploymentID`, `timestamp`, `filePath`, `filePublic`, `fileMediatype` (image|video|audio). Optional: `captureMethod` (activityDetection|timeLapse), `fileName`, `exifData` (JSON), `favorite`, `mediaComments` — [GitHub tdwg/camtrap-dp](https://github.com/tdwg/camtrap-dp)
- **observations.csv** (primaryKey `observationID`, FKs to deployments and media): Required: `observationID`, `deploymentID`, `eventStart`, `eventEnd`, `observationLevel` (media|event), `observationType` (animal, human, vehicle, blank, unknown, unclassified). Optional: `mediaID`, `eventID`, `scientificName`, `count`, `lifeStage`, `sex`, `behavior`, `individualID`, bounding-box fields (`bboxX`, `bboxY`, `bboxWidth`, `bboxHeight` as 0-1 fractions), `classificationMethod` (human|machine), `classifiedBy`, `classificationProbability` (0-1), `observationTags`, `observationComments` — [GitHub tdwg/camtrap-dp](https://github.com/tdwg/camtrap-dp)
- Required metadata in `datapackage.json`: `resources`, `profile`, `created`, `contributors`, `project`, `spatial` (GeoJSON), `temporal` (start/end dates), `taxonomic` (array of scientificName objects) — [GitHub tdwg/camtrap-dp](https://github.com/tdwg/camtrap-dp)
- `project` metadata: `title`, `samplingDesign` (simpleRandom, systematicRandom, clusteredRandom, experimental, targeted, opportunistic), `captureMethod` (activityDetection, timeLapse), `individualAnimals` (boolean), `observationLevel` (media, event) — [GitHub tdwg/camtrap-dp](https://github.com/tdwg/camtrap-dp)
- Licenses require two scopes: `data` and `media` — [GitHub tdwg/camtrap-dp](https://github.com/tdwg/camtrap-dp)
- Large tables support gzipped CSV; Apache Parquet supported in v1.0.2 via frictionless-py — [Camtrap DP FAQ](https://camtrap-dp.tdwg.org/faq/)
- Validation: `pip install frictionless; frictionless validate path/to/datapackage.json` — [Camtrap DP docs](https://camtrap-dp.tdwg.org)

### Inferences
- SnapWild's Google Sheets structure maps naturally to the three Camtrap DP tables. An export function could generate the three CSVs + datapackage.json from sheet data.
- The bounding-box fields suggest Camtrap DP is designed to integrate with AI/ML species detection outputs.
- The `observationType` enum (animal, human, vehicle, blank, unknown, unclassified) aligns well with common camera trap classification workflows.

### Gaps
- The exact version number of the current Camtrap DP spec was not confirmed (examples reference 1.0 and 1.0.2).

---

## What is Darwin Core and how does it apply to camera trap data?

### Takeaway
Darwin Core (DwC) is the biodiversity data standard that provides the vocabulary for describing species occurrences; camera trap data maps to its Event, Occurrence, Location, and Taxon classes, with each deployment as an Event and each detection as an Occurrence.

### Cited Findings
- The Event class is defined as "an action, process, or set of circumstances occurring at a dcterms:Location during a period of time" with explicit examples including "a camera trap image capture" — [DwC Quick Reference](https://dwc.tdwg.org/terms/)
- `eventType` examples include "cameraTrapDeployment" — [DwC Quick Reference](https://dwc.tdwg.org/terms/)
- `occurrenceStatus` uses "detected" or "notDetected" as recommended values — useful for recording blank trap images — [DwC Quick Reference](https://dwc.tdwg.org/terms/)
- `associatedMedia` links occurrence records to media resource URLs, separated by " | " — [DwC Quick Reference](https://dwc.tdwg.org/terms/)
- `basisOfRecord` examples include "MachineObservation" and "HumanObservation" — camera trap AI detections would use "MachineObservation" — [DwC Quick Reference](https://dwc.tdwg.org/terms/)
- `agentType` examples include "camera" — the camera itself can be recorded as an Agent — [DwC Quick Reference](https://dwc.tdwg.org/terms/)
- `samplingEffort` can record "trap-nights" — [DwC Quick Reference](https://dwc.tdwg.org/terms/)
- Camtrap DP fields carry Darwin Core mappings: `deploymentID` narrower than `dwc:eventID`; `scientificName` same as `dwc:scientificName`; `count` same as `dwc:individualCount`; `lifeStage`, `sex`, `behavior` same as matching DwC terms; `individualID` same as `dwc:organismID`; `latitude`/`longitude` narrower than `dwc:decimalLatitude`/`dwc:decimalLongitude` — [Camtrap DP data docs](https://camtrap-dp.tdwg.org/data/)

### Inferences
- **Mapping for SnapWild export**: Each camera deployment = one DwC Event (eventType: cameraTrapDeployment). Each species observation = one DwC Occurrence linked to its Event via eventID. Blank images = Occurrence with occurrenceStatus "notDetected". Coordinates go on the Location.
- Darwin Core Archive (DwC-A) is a zip file containing a `meta.xml` descriptor and one or more CSV files following DwC terms. This is the standard GBIF ingestion format.

### Gaps
- The Location class terms (decimalLatitude, decimalLongitude, coordinateUncertaintyInMeters, geodeticDatum) fell in an unread portion of the DwC reference page; exact definitions were not verified.

---

## What is the GBIF camera trap data publishing workflow?

### Takeaway
GBIF accepts camera trap data via the Integrated Publishing Toolkit (IPT) v3, which can ingest Camtrap DP packages and convert them to Darwin Core Archive for GBIF indexing.

### Cited Findings
- The Camtrap DP homepage states that IPT v3 publishes biodiversity datasets to GBIF — [Camtrap DP docs](https://camtrap-dp.tdwg.org)
- GBIF publication guidelines for camera trap data are by Reyserhove et al. (2023), DOI 10.35035/doc-0qzp-2x37 — [Camtrap DP docs](https://camtrap-dp.tdwg.org)
- A 2022 GBIF webinar "Exploring camera trap data" is referenced — [Camtrap DP docs](https://camtrap-dp.tdwg.org)
- The GBIF camera trap data page at gbif.org returned HTTP 403 and could not be fetched — attempted fetch failed

### Inferences
- **Publishing workflow**: (1) Prepare data as a Camtrap DP package (datapackage.json + 3 CSVs). (2) Validate with the frictionless tool. (3) Upload to an IPT v3 instance (GBIF provides hosted IPT for some nodes). (4) IPT converts the Camtrap DP to Darwin Core Archive and registers it with GBIF. (5) GBIF indexes the data and makes it discoverable.
- For SnapWild, the most practical path is to export Camtrap DP, then let the team upload to their national GBIF node's IPT instance. The app doesn't need to publish directly to GBIF.
- Darwin Core Archive can also be generated directly (zip with meta.xml + CSVs), but Camtrap DP is the preferred intermediate format because IPT v3 handles the conversion.

### Gaps
- The GBIF camera trap page (403) could not be read; the exact GBIF-side workflow details are inferred from Camtrap DP documentation references.
- IPT v3's specific Camtrap DP import capabilities were not verified from primary GBIF documentation.

---

## How do these standards help with data sharing between organizations?

### Takeaway
Camtrap DP and Darwin Core provide a common vocabulary and structure that lets camera trap datasets from different platforms (Agouti, TRAPPER, Wildlife Insights, or a custom app like SnapWild) be combined, compared, and published to global repositories without manual reformatting.

### Cited Findings
- Camtrap DP's `sources` metadata field lists supported platforms: Agouti, Trapper, Wildlife Insights — [GitHub tdwg/camtrap-dp](https://github.com/tdwg/camtrap-dp)
- Tools that export Camtrap DP: the R package `camtrapdp` (includes a merge function), Agouti, and TRAPPER — [Camtrap DP docs](https://camtrap-dp.tdwg.org)
- The `camtrapdp` R package has a merge function for combining multiple Camtrap DP datasets — [Camtrap DP docs](https://camtrap-dp.tdwg.org)
- Each Camtrap DP field carries a semantic mapping (same as, narrower than, broader than) to Darwin Core terms — [Camtrap DP data docs](https://camtrap-dp.tdwg.org/data/)
- `relatedIdentifiers` and `bibliographicCitation` metadata fields support academic citation and linking — [GitHub tdwg/camtrap-dp](https://github.com/tdwg/camtrap-dp)

### Inferences
- By exporting Camtrap DP, SnapWild datasets become mergeable with data from Agouti, TRAPPER, or any other Camtrap DP–compliant source using the R package's merge function.
- The DwC mappings mean that even without formal Camtrap DP export, mapping SnapWild's columns to DwC terms enables interoperability.
- For multi-organization camera trap surveys (e.g., corridor monitoring across reserves), Camtrap DP is the natural exchange format.

### Gaps
- No statistics on how many organizations currently use Camtrap DP were found.

---

## What export formats should a camera trap app support?

### Takeaway
SnapWild should support three export tiers: CSV (immediate, universal), Camtrap DP (standards-compliant package for interoperability), and Darwin Core Archive (for direct GBIF publishing); Camtrap DP is the highest-priority addition.

### Cited Findings
- Camtrap DP consists of datapackage.json + three CSVs (deployments, media, observations) in a folder or zip — [Camtrap DP docs](https://camtrap-dp.tdwg.org)
- Validation is available via the `frictionless` Python library — [Camtrap DP docs](https://camtrap-dp.tdwg.org)
- Darwin Core Archive is a zip containing meta.xml + CSV files following DwC terms — standard GBIF ingestion format
- Camtrap DP large tables can be gzip-compressed; Parquet is supported in v1.0.2 — [Camtrap DP FAQ](https://camtrap-dp.tdwg.org/faq/)
- Custom data can be added as extra tables with foreign keys or as pipe-separated key:value tags — [Camtrap DP FAQ](https://camtrap-dp.tdwg.org/faq/)

### Inferences
- **Implementation priority**:
  1. **CSV export** (already likely possible from Google Sheets): export each sheet tab as a CSV file.
  2. **Camtrap DP export**: Generate `datapackage.json` from project metadata + the three CSVs. This can be done client-side in JavaScript (build JSON, zip with JSZip, download). This is the highest-value new feature.
  3. **DwC Archive export**: Transform the data to DwC terms, generate `meta.xml`, and zip. Lower priority since IPT v3 can do this from Camtrap DP.
- Client-side export is feasible for a GitHub Pages app: use JSZip to create the package in the browser and trigger a download. No server-side processing needed.

### Gaps
- Whether Wildlife Insights accepts Camtrap DP imports was not confirmed.

---

## What mobile-specific UX considerations matter for field use?

### Takeaway
Field-ready mobile UX requires large touch targets (minimum 48px), high-contrast design for sunlight readability, minimal network requests, battery-conscious design (avoid GPS polling and animations), and support for one-handed operation with gloves.

### Cited Findings
- No specific sources were fetched on mobile UX for field biodiversity apps.

### Inferences
- **Touch targets**: Minimum 48x48px (Google Material Design guideline) for all interactive elements. Field researchers often wear gloves or have wet/dirty hands. Buttons should be even larger (56-64px) for primary actions like "Save" and "Next."
- **Sunlight readability**: Use high-contrast color schemes. Offer a "field mode" with black text on white background, no subtle grays. Avoid light gray text on white. Consider a forced high-contrast toggle.
- **Battery efficiency**: 
  - Avoid continuous GPS polling; get location once per deployment, not per observation.
  - Minimize JavaScript animations and transitions.
  - Use `requestIdleCallback` for non-urgent sync operations.
  - Dark mode can save battery on OLED screens (common on modern phones).
- **One-handed operation**: Place primary actions in the bottom half of the screen (thumb zone). Use bottom navigation rather than top hamburger menus.
- **Offline indicator**: Always show a clear online/offline status indicator. Show the number of pending syncs. This reduces anxiety about data loss.
- **Data entry optimization**:
  - Pre-populate species lists from the project's taxonomic scope.
  - Use large radio buttons or card-style selectors instead of dropdowns for common fields (sex, life stage, observation type).
  - Support camera access via `<input type="file" accept="image/*" capture="environment">` for direct photo capture.
  - Auto-save every field change to IndexedDB — never require an explicit "save" that could be lost.
- **Low-bandwidth considerations**:
  - Show image thumbnails (generated client-side) in lists rather than loading full images.
  - Lazy-load images on scroll.
  - Use skeleton screens rather than spinners to reduce perceived load time.
  - Compress uploaded images client-side before sync.

### Gaps
- No published usability studies specific to camera trap mobile apps were found in this research session.
- Specific battery consumption measurements for PWAs vs. native apps were not researched.

---

## Practical Implementation Recommendations for SnapWild

### PWA Setup (GitHub Pages compatible)
1. **manifest.json**: Add to repo root with `name`, `short_name`, `icons` (192px, 512px), `start_url: "."`, `display: "standalone"`, `theme_color`, `background_color`.
2. **Service Worker**: Register in main HTML. Cache app shell on install. Use network-first for API calls, cache-first for static assets.
3. **IndexedDB layer**: Use a library like `idb` (Jake Archibald's wrapper) for cleaner async IndexedDB access. Store observations, deployments, and upload queue.
4. **Sync strategy**: On save, write to IndexedDB + register Background Sync (Chromium). Fallback: sync on `online` event + manual "Sync Now" button.

### Data Standards Integration
1. **Internal schema alignment**: Ensure SnapWild's Google Sheets columns map to Camtrap DP fields. This is a one-time schema alignment.
2. **Camtrap DP export**: Client-side JavaScript generates `datapackage.json` + 3 CSVs, zipped with JSZip. The metadata form collects required fields (project title, sampling design, spatial extent, temporal extent, taxonomic scope, contributors).
3. **Validation**: Optionally validate the generated package client-side by checking required fields and enum values against the Camtrap DP schema.
4. **Future**: DwC Archive export and direct IPT integration can follow.

### Low-Bandwidth Architecture
1. Metadata syncs first (small JSON payloads to Apps Script).
2. Media files upload to Google Drive via resumable upload API.
3. Upload queue with retry logic and progress tracking.
4. `navigator.connection.effectiveType` to adapt upload behavior (e.g., defer video uploads on 2G).
