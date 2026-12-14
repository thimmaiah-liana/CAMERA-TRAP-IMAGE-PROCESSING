# Camera Trap Software Feature Comparison

## What data entry fields are standard?

### Takeaway
The camtrapDP standard defines the consensus data model for camera trap data, organized into three core tables (deployments, media, observations) with fields covering location, time, camera setup, species taxonomy, count, behavior, sex, life stage, and individual identification. Most platforms implement a subset of these fields.

### Cited Findings
- The camtrapDP specification defines three CSV tables: deployments (camera placements), media (recorded files), and observations (derived from media), plus a datapackage.json metadata file — [Camtrap DP Specification](https://camtrap-dp.tdwg.org/data/)
- **Deployment fields** (required marked with *): deploymentID*, latitude*, longitude*, deploymentStart*, deploymentEnd*, plus optional locationID, locationName, coordinateUncertainty, setupBy, cameraID, cameraModel, cameraDelay, cameraHeight, cameraDepth, cameraTilt, cameraHeading, detectionDistance, timestampIssues, baitUse, featureType, habitat, deploymentGroups, deploymentTags, deploymentComments — [Camtrap DP Data](https://camtrap-dp.tdwg.org/data/)
- **Media fields** (required marked with *): mediaID*, deploymentID*, timestamp*, filePath*, filePublic*, fileMediatype*, plus optional captureMethod (activityDetection or timeLapse), fileName, exifData, favorite, mediaComments — [Camtrap DP Data](https://camtrap-dp.tdwg.org/data/)
- **Observation fields** (required marked with *): observationID*, deploymentID*, eventStart*, eventEnd*, observationLevel* (media or event), observationType* (animal, human, vehicle, blank, unknown, unclassified), plus optional mediaID, eventID, cameraSetupType, scientificName, count, lifeStage (adult/subadult/juvenile), sex (female/male), behavior (pipe-separated), individualID, individualPositionRadius, individualPositionAngle, individualSpeed, bounding box fields (bboxX, bboxY, bboxWidth, bboxHeight), classificationMethod (human/machine), classifiedBy, classificationTimestamp, classificationProbability, observationTags, observationComments — [Camtrap DP Data](https://camtrap-dp.tdwg.org/data/)
- eMammal's data model is hierarchical with four levels: Project, Deployment, Image Sequence, and Image, following the Camera Trap Metadata Standard — [eMammal FAQ](https://emammal.si.edu/faq); [An Open Standard for Camera Trap Data](https://pmc.ncbi.nlm.nih.gov/articles/PMC5267527)
- Camelot keeps track of camera trap, camera, and species data, and assists with accurate entry of taxonomic data using the online Catalogue of Life species database — [Camelot Paper (Cambridge)](https://cambridge.org/core/services/aop-cambridge-core/content/view/FA1117F3CFAE41421812E3A81AAC0B05/S0030605317001818a.pdf/camelotintuitive-software-for-camera-trap-data-management.pdf)
- Timelapse uses a customizable template system where project managers define which data fields analysts fill in for each image, with certain mandatory fields built in — [Timelapse Template Guide](https://timelapse.ucalgary.ca/wp-content/uploads/Guides/TimelapseTemplateGuide.pdf)
- TRAPPER has a spatially enabled database backend for deployments and classifications — [Open-Source Camera Trap Software 2025](https://natural-solutions-world.squarespace.com/blog/the-best-open-source-camera-trap-software-in-2025-which-one-is-right-for-your-ecological-project)

### Inferences
- The core "essential" fields for any camera trap app are: deployment location (lat/lon), deployment period (start/end dates), camera ID, species (scientific name), count, timestamp, and observation type (animal/blank/human/vehicle). These appear across virtually all platforms.
- Secondary standard fields include: behavior, sex, life stage, individual ID, and bounding box coordinates. These are present in camtrapDP but not all platforms expose them.
- Deployment-level metadata (habitat, bait use, feature type, camera model/height/tilt) is valuable for analysis but often treated as optional by lighter-weight tools.
- A lightweight web app should implement the camtrapDP field set as its data model, since this is the emerging community standard. At minimum: deployment, media, and observation tables with the required camtrapDP fields.

### Gaps
- Timelapse's exact default/mandatory field list was not available from the About page; the Template Guide PDF would need to be consulted for specifics.
- Wildlife Insights' internal data model fields are not publicly documented in detail beyond the camtrapDP alignment.


## What species identification and AI/ML classification features exist?

### Takeaway
MegaDetector is the dominant open-source tool for animal/blank detection (not species ID), while species classification requires separate models (SpeciesNet, MLWIC2, Wildlife Insights AI). Most platforms integrate MegaDetector for filtering, with species classification remaining less accurate and typically requiring human verification.

### Cited Findings
- MegaDetector is an object detection model that identifies animals, people, and vehicles in camera trap images; it does not classify species — [Microsoft/Biodiversity GitHub](https://github.com/microsoft/CameraTraps)
- MegaDetector's main practical use is removing blank images from large camera trap surveys — [MegaDetector Documentation](https://microsoft.github.io/MegaDetector/camera-trap-software/)
- Google's SpeciesNet ensemble pairs MegaDetector with a species classifier trained using an EfficientNet V2 M architecture — [Google CameraTrapAI GitHub](https://github.com/google/cameratrapai)
- A 2024 evaluation found species classifications from Conservation AI, MLWIC2, and Wildlife Insights generally had low to moderate recall, while MegaDetector and MLWIC2 had high precision and recall for classifying images as 'blank' or 'animal' — [LJMU Evaluation](https://researchonline.ljmu.ac.uk/19506/1/An%20evaluation%20of%20platforms%20for%20processing%20camera%E2%80%90trap%20data%20using%20artificial%20intelligence.pdf)
- Wildlife Insights uses a Google-developed AI model (not MegaDetector) that can tag thousands of images within minutes — [Wildlife Insights](https://www.wildlifeinsights.org/)
- Timelapse integrates MegaDetector output natively via JSON import, with AddaxAI simplifying the integration — [Timelapse About](https://timelapse.ucalgary.ca/About); [MegaDetector Camera Trap Software](https://microsoft.github.io/MegaDetector/camera-trap-software/)
- EcoAssist/AddaxAI is a free desktop app wrapping MegaDetector for non-programmers, supporting model selection, batch processing, threshold tuning, and results export — [MegaDetector Camera Trap Software](https://microsoft.github.io/MegaDetector/camera-trap-software/)
- MegaDetector V6 includes compact variants for edge hardware using modern architectures (YOLOv9, YOLOv10, RT-DETR) — [MegaDetector Camera Trap Software](https://microsoft.github.io/MegaDetector/camera-trap-software/)
- SPARROW Engine provides MegaDetector inference via Rust with ONNX Runtime, available as a pip-installable CLI, HTTP server, and C library — [Microsoft/Biodiversity GitHub](https://github.com/microsoft/CameraTraps)
- camtrapDP includes fields for classificationMethod (human/machine), classifiedBy, classificationTimestamp, and classificationProbability, standardizing how AI results are recorded — [Camtrap DP Data](https://camtrap-dp.tdwg.org/data/)
- Most users will still need to review AI predictions according to multiple evaluation studies — [LJMU Evaluation](https://researchonline.ljmu.ac.uk/19506/1/An%20evaluation%20of%20platforms%20for%20processing%20camera%E2%80%90trap%20data%20using%20artificial%20intelligence.pdf)

### Inferences
- A lightweight web app should support importing MegaDetector JSON results (bounding boxes, confidence scores, animal/person/vehicle/blank categories) rather than running detection itself, since MegaDetector requires significant compute.
- The classification pipeline is typically: (1) MegaDetector filters blanks and detects animals, (2) a species classifier (SpeciesNet, MLWIC2, or custom) labels detected crops, (3) humans verify predictions. A web app should support this workflow.
- Storing AI classification metadata (method, classifier name, timestamp, probability) per observation is important for data quality tracking and is already standardized in camtrapDP.
- Client-side: displaying AI results and enabling human verification is feasible. Server-side: running MegaDetector or species classifiers requires GPU compute and is not practical client-side.

### Gaps
- Detailed accuracy benchmarks across different geographic regions and species assemblages were not found in search results.
- Wildlife Insights' AI model architecture and training data details are behind their /about-wildlife-insights-ai page, which was not fetched.


## What data import/export formats are supported?

### Takeaway
CSV is the universal format; camtrapDP (Frictionless Data Package) is the emerging open standard for interoperability; Darwin Core is used for GBIF publishing. Most platforms support CSV export at minimum, with growing adoption of camtrapDP.

### Cited Findings
- camtrapDP is a Frictionless Data Package consisting of datapackage.json plus three CSVs (deployments.csv, media.csv, observations.csv), with validation via the frictionless Python tool — [Camtrap DP Specification](https://camtrap-dp.tdwg.org/)
- Software that exports camtrapDP: Agouti, TRAPPER, and the R package camtrapdp — [Camtrap DP Specification](https://camtrap-dp.tdwg.org/)
- IPT v3 can publish camtrapDP data to GBIF — [Camtrap DP Specification](https://camtrap-dp.tdwg.org/)
- Wildlife Insights exports align with Darwin Core and the camtrapDP standard according to a third-party guide — [CASRAI Guide](https://casrai.org/guides/wildlife-insights)
- Timelapse v2.3.x added support for the camtrapDP open standard — [Timelapse Version History](https://timelapse.ucalgary.ca/versions/)
- Timelapse can import MegaDetector JSON output natively — [MegaDetector Camera Trap Software](https://microsoft.github.io/MegaDetector/camera-trap-software/)
- Camelot's reports are compatible with both specialized tools (camtrapR, PRESENCE) and spreadsheet applications — [Camelot Paper](https://cambridge.org/core/services/aop-cambridge-core/content/view/FA1117F3CFAE41421812E3A81AAC0B05/S0030605317001818a.pdf/camelotintuitive-software-for-camera-trap-data-management.pdf)
- Declas exports JSON and CSV — [Open-Source Camera Trap Software 2025](https://natural-solutions-world.squarespace.com/blog/the-best-open-source-camera-trap-software-in-2025-which-one-is-right-for-your-ecological-project)
- MegaDetector outputs a JSON file with bounding box coordinates and confidence scores per image — [Microsoft/Biodiversity GitHub](https://github.com/microsoft/CameraTraps)
- camtrapDP allows custom extension tables with foreign keys to core tables — [Camtrap DP Specification](https://camtrap-dp.tdwg.org/)

### Inferences
- A lightweight web app must support CSV import/export as the baseline format that all researchers can use.
- camtrapDP export should be a priority since it is the emerging interoperability standard and enables GBIF publishing via IPT.
- MegaDetector JSON import is essential for integrating AI detection results.
- Darwin Core export is primarily needed for GBIF publishing and can be derived from camtrapDP data.
- All these formats are text-based and can be generated client-side in a web app (no server processing required for format conversion).

### Gaps
- The exact CSV column format used by Wildlife Insights for bulk upload was not documented in the sources found.
- Whether Camelot's export format is a custom CSV or follows any standard schema was not clarified.


## What reporting and visualization features are common?

### Takeaway
Analytical outputs are dominated by the R ecosystem (camtrapR), which provides activity patterns, occupancy models, detection histories, species accumulation curves, and spatial maps. Web-based platforms offer simpler visualizations (maps, summary charts) while heavier analysis is typically done in R or similar tools.

### Cited Findings
- camtrapR provides: activity histograms, kernel density plots, radial plots, two-species activity overlap plots, detection history matrices, single-season and multi-season occupancy model inputs, species accumulation curves, species richness maps, and a Shiny dashboard — [camtrapR CRAN](https://cran.r-project.org/web/packages/camtrapR/refman/camtrapR.html); [camtrapR 2026 Paper](https://kar.kent.ac.uk/117147/1/Methods%20Ecol%20Evol%20-%202026%20-%20Niedballa%20-%20The%20camtrapR%20R%20package%20%20From%20data%20management%20to%20interactive%20ecological%20analysis%20of.pdf)
- CamAgent (LLM-agent framework) generates: temporal activity plots, community composition bars, spatial hotspot maps, detection-history heatmaps, occupancy forest plots, observed and Chao2 richness estimates, and interactive maps — [CamAgent Paper](https://arxiv.org/pdf/2609.39112)
- Wildlife Insights offers a "suite of tools" to make maps and graphs, plus a public Explore Data map — [Wildlife Insights](https://www.wildlifeinsights.org/)
- Camelot has built-in reporting tools but these are limited, hence the companion Camelot RReport web application for more analytical reporting — [Camelot RReport GitHub](https://github.com/Gomercic/Camelot_RReport); [Camelot RReport Paper](https://bioone.org/journals/journal-of-vertebrate-biology/volume-73/issue-24056/jvb.24056/Camelot-RReport--free-web-application-for-analysing-camera-trap/10.25225/jvb.24056.full)
- camtrapR's community occupancy models are fit in a Bayesian framework using JAGS or NIMBLE — [camtrapR 2026 Paper](https://kar.kent.ac.uk/117147/1/Methods%20Ecol%20Evol%20-%202026%20-%20Niedballa%20-%20The%20camtrapR%20R%20package%20%20From%20data%20management%20to%20interactive%20ecological%20analysis%20of.pdf)

### Inferences
- Most camera trap platforms delegate advanced analysis (occupancy modeling, statistical tests) to R packages rather than building them in. A lightweight web app should follow this pattern.
- Practical web-app visualizations that are feasible client-side: species frequency charts, temporal activity histograms (time-of-day, day-of-week), station maps with species counts, survey effort timelines, and basic species accumulation curves.
- Detection history matrices (station x occasion grids) are a key intermediate output needed for occupancy modeling and can be generated as exportable CSVs.
- Heat maps (spatial species density) and interactive maps are high-value web-native features that do not require server-side processing.

### Gaps
- Wildlife Insights' specific visualization and analytics capabilities were not detailed beyond marketing language.
- No source provided a comprehensive comparison of which visualizations each platform offers.


## What collaboration features exist?

### Takeaway
Cloud platforms (Wildlife Insights, TRAPPER) offer multi-user, role-based access with shared projects. Desktop tools (Timelapse, Camelot) have limited or no collaboration support. Data embargoes and sharing controls are common for platforms that publish data publicly.

### Cited Findings
- Wildlife Insights offers role-based team access, real-time collaboration described as "as easy as editing a Google Doc", and data embargoes of up to 48 months before data becomes public — [Wildlife Insights WildLabs Launch](https://www.wildlabs.net/resources/news/wildlife-insights-launches); [WWF Wildlife Insights](https://www.worldwildlife.org/projects/wildlife-insights)
- TRAPPER has project-level permissions and collaboration as a web-based Django application — [Open-Source Camera Trap Software 2025](https://natural-solutions-world.squarespace.com/blog/the-best-open-source-camera-trap-software-in-2025-which-one-is-right-for-your-ecological-project)
- Camelot supports multiple users — [Camelot Paper](https://cambridge.org/core/services/aop-cambridge-core/content/view/FA1117F3CFAE41421812E3A81AAC0B05/S0030605317001818a.pdf/camelotintuitive-software-for-camera-trap-data-management.pdf)
- EcoSecrets offers collaborative project delivery with multi-site, multi-season support — [Open-Source Camera Trap Software 2025](https://natural-solutions-world.squarespace.com/blog/the-best-open-source-camera-trap-software-in-2025-which-one-is-right-for-your-ecological-project)
- eMammal used a citizen science model where camera trappers review and upload data, with Smithsonian researchers providing oversight — [eMammal FAQ](https://emammal.si.edu/faq)
- Wildlife Insights requires data downloaders to agree to Terms of Use and provide contact information and intended use — [Wildlife Insights Public Downloads](https://www.wildlifeinsights.org/node/3079)

### Inferences
- Multi-user access with role-based permissions (admin, reviewer, viewer) is the standard for web platforms and should be a core feature for any new web app.
- Data sharing controls (embargo periods, public/private projects) are important for researchers who need to protect unpublished data.
- A lightweight web app should offer at minimum: project-level access control, shared annotation/review workflows, and the ability to mark projects as public or private.

### Gaps
- Specific role definitions (what each role can do) were not detailed for most platforms.
- Whether any platform supports concurrent editing or conflict resolution was not found.


## What media management features are common?

### Takeaway
Bulk upload of images from SD cards is the primary workflow. Cloud platforms handle storage and thumbnail generation server-side. Video support varies. Most platforms organize media by deployment/station and timestamp.

### Cited Findings
- Wildlife Insights stores photos in the cloud; images can be uploaded from the field or any device; ML tags thousands of images within minutes — [Wildlife Insights](https://www.wildlifeinsights.org/)
- eMammal's Leopold desktop tool lets users review photos from a memory card, identify species in each sequence, and upload them to the cloud — [eMammal FAQ](https://emammal.si.edu/faq)
- Timelapse displays images in temporal sequences for review and applies metadata — [MegaDetector Camera Trap Software](https://microsoft.github.io/MegaDetector/camera-trap-software/)
- camtrapDP media table includes filePath (URL or relative path), fileMediatype (image/jpeg, video/*), captureMethod (activityDetection or timeLapse), favorite flag, and exifData as JSON — [Camtrap DP Data](https://camtrap-dp.tdwg.org/data/)
- TRAPPER handles both photos and videos — [Open-Source Camera Trap Software 2025](https://natural-solutions-world.squarespace.com/blog/the-best-open-source-camera-trap-software-in-2025-which-one-is-right-for-your-ecological-project)
- EcoSecrets offers centralized management of images and videos — [Open-Source Camera Trap Software 2025](https://natural-solutions-world.squarespace.com/blog/the-best-open-source-camera-trap-software-in-2025-which-one-is-right-for-your-ecological-project)
- Camelot has been tested with datasets of 2 million photos — [Camelot Paper](https://cambridge.org/core/services/aop-cambridge-core/content/view/FA1117F3CFAE41421812E3A81AAC0B05/S0030605317001818a.pdf/camelotintuitive-software-for-camera-trap-data-management.pdf)
- Video processing and avoiding double-counting animals that linger are listed as evaluation criteria for camera trap software — [Sensing Clues](https://sensingclues.freshdesk.com/support/solutions/articles/48001259224-considerations-for-choosing-a-camera-trap-image-processing-solution)
- Wildlife Insights is integrating video container formats through specialized project modules — [CASRAI Guide](https://casrai.org/guides/wildlife-insights)

### Inferences
- A lightweight web app should support: bulk image upload (drag-and-drop or folder selection), thumbnail generation (can be done client-side with canvas API), image display in temporal sequences by deployment, and optional video support.
- Cloud storage integration is valuable for large datasets but adds server costs. A hybrid approach (local file references + optional cloud upload) gives flexibility.
- EXIF extraction (timestamp, GPS if available) can be done client-side in JavaScript using libraries like exif-js, reducing server load.
- The ability to mark "favorite" or exemplar images is a small but widely valued feature (included in camtrapDP).

### Gaps
- Specific cloud storage costs for Wildlife Insights were not found.
- Details on thumbnail generation approaches (resolution, caching) were not available from any platform's documentation.


## What field deployment features exist?

### Takeaway
GPS/mapping of camera stations, deployment period tracking, and survey effort calculation are standard. Station management (camera setup tracking, maintenance logs) is handled to varying degrees. Map-based interfaces for station visualization are common in web platforms.

### Cited Findings
- camtrapDP requires latitude, longitude, deploymentStart, and deploymentEnd for every deployment, plus optional coordinateUncertainty, cameraHeight, cameraTilt, cameraHeading, detectionDistance, featureType (road, trail, culvert, burrow), habitat, baitUse, and deploymentGroups — [Camtrap DP Data](https://camtrap-dp.tdwg.org/data/)
- Wildlife Insights has an Explore Data map showing public camera trap deployments globally — [Wildlife Insights](https://www.wildlifeinsights.org/)
- TRAPPER has a spatially enabled database backend supporting GIS integration — [Open-Source Camera Trap Software 2025](https://natural-solutions-world.squarespace.com/blog/the-best-open-source-camera-trap-software-in-2025-which-one-is-right-for-your-ecological-project)
- EcoSecrets tracks sites, deployments, and hardware — [Open-Source Camera Trap Software 2025](https://natural-solutions-world.squarespace.com/blog/the-best-open-source-camera-trap-software-in-2025-which-one-is-right-for-your-ecological-project)
- camtrapR generates survey effort summaries and station-operability matrices for occupancy analysis — [camtrapR CRAN](https://cran.r-project.org/web/packages/camtrapR/refman/camtrapR.html)
- camtrapDP includes cameraID, cameraModel, cameraDelay, setupBy, and timestampIssues fields for deployment management — [Camtrap DP Data](https://camtrap-dp.tdwg.org/data/)

### Inferences
- A web app should include: interactive map for placing/viewing camera stations (using Leaflet or Mapbox), deployment period tracking with timeline visualization, and survey effort calculation (trap-nights per station).
- GPS coordinate entry should support multiple formats (decimal degrees, DMS) and allow clicking on a map to set location.
- Camera hardware tracking (model, serial number, settings) is useful for troubleshooting and standardization but is a secondary feature.
- Survey effort metrics (total trap-nights, operational days per station, detection rates) are essential for any analytical workflow.

### Gaps
- No source described offline/mobile field data collection features in detail for any platform.
- Whether any platform supports importing GPS tracks or waypoints from GPS devices was not found.


## What quality control features exist?

### Takeaway
Blank image filtering (via MegaDetector or simple algorithms) is the most universal QC feature. Human verification of AI predictions, timestamp validation, and duplicate detection are other common needs. Formal validation against schema (like camtrapDP) is less common but valuable.

### Cited Findings
- MegaDetector's primary practical use is eliminating blank images from large camera trap surveys — [Microsoft/Biodiversity GitHub](https://github.com/microsoft/CameraTraps)
- Declas (powered by MegaDetector) includes empty-image filtering as a core feature — [Open-Source Camera Trap Software 2025](https://natural-solutions-world.squarespace.com/blog/the-best-open-source-camera-trap-software-in-2025-which-one-is-right-for-your-ecological-project)
- Wildlife Insights runs AI models that filter out blank images and classify animals by species, with users uploading data to the Google cloud — [eMammal Data Management](https://emammal.si.edu/node/119881)
- camtrapDP includes a timestampIssues boolean field to flag deployments where media timestamps have known, unfixable problems — [Camtrap DP Data](https://camtrap-dp.tdwg.org/data/)
- camtrapDP packages can be validated with the frictionless Python tool against versioned JSON schemas — [Camtrap DP Specification](https://camtrap-dp.tdwg.org/)
- camtrapR includes an adjustable temporal-independence criterion for records to avoid pseudo-replication — [camtrapR CRAN](https://cran.r-project.org/web/packages/camtrapR/refman/camtrapR.html)
- Human-in-the-loop validation (whether people can validate or correct AI results) is listed as a key evaluation criterion for camera trap software — [Sensing Clues](https://sensingclues.freshdesk.com/support/solutions/articles/48001259224-considerations-for-choosing-a-camera-trap-image-processing-solution)
- EcoSecrets emphasizes robust standardization of annotations as a QC feature — [Open-Source Camera Trap Software 2025](https://natural-solutions-world.squarespace.com/blog/the-best-open-source-camera-trap-software-in-2025-which-one-is-right-for-your-ecological-project)
- TRAPPER offers customizable classification workflows for quality control — [Open-Source Camera Trap Software 2025](https://natural-solutions-world.squarespace.com/blog/the-best-open-source-camera-trap-software-in-2025-which-one-is-right-for-your-ecological-project)

### Inferences
- Essential QC features for a lightweight web app: blank image flagging (via MegaDetector results import), human verification workflow for AI predictions (review queue with accept/reject/reclassify), timestamp validation (checking for out-of-range or inconsistent timestamps), and data completeness checks (required fields filled).
- Duplicate detection (same animal in consecutive frames) is handled indirectly through temporal independence filters (e.g., only count one detection per species per station within a 30-minute window). This is an analysis-time filter, not a data entry filter.
- Schema validation against camtrapDP is feasible client-side and provides automated data quality checks.
- A review/verification workflow where multiple users can confirm species IDs is a differentiator that combines QC with collaboration.

### Gaps
- No source described specific duplicate image detection algorithms (e.g., perceptual hashing) in use by any platform.
- Details on how platforms handle misidentified or contested species IDs in multi-reviewer workflows were not found.


## Summary: Feature Tiers for a Lightweight Web App

### Essential (MVP) Features
| Category | Features | Implementation |
|---|---|---|
| Data model | camtrapDP-aligned fields: deployments, media, observations | Client-side + database |
| Data entry | Species (with taxonomy lookup), count, behavior, sex, life stage, observation type | Client-side |
| Import/Export | CSV import/export, MegaDetector JSON import, camtrapDP export | Client-side |
| Media | Bulk image upload, thumbnail display, temporal sequence viewing | Client-side (canvas API) |
| Mapping | Interactive station map (Leaflet), GPS coordinate entry | Client-side |
| QC | Blank image flagging from MegaDetector, timestamp validation, required field checks | Client-side |
| Collaboration | Multi-user access, project-level permissions | Server-side |

### Standard (Expected) Features
| Category | Features | Implementation |
|---|---|---|
| AI integration | Display MegaDetector bounding boxes, confidence scores, human verification workflow | Client-side display |
| Visualization | Species frequency charts, activity histograms, survey effort timeline | Client-side (D3/Chart.js) |
| Deployment mgmt | Camera hardware tracking, deployment period timeline, trap-night calculations | Client-side |
| Data quality | Review queue for AI predictions, temporal independence filtering, data completeness reports | Mixed |
| Export | Darwin Core export, detection history matrices for occupancy modeling | Client-side |

### Differentiator (Nice-to-Have) Features
| Category | Features | Implementation |
|---|---|---|
| AI | Server-side MegaDetector/species classification, custom model support | Server-side (GPU) |
| Analytics | Species accumulation curves, occupancy model preparation, community composition | Client-side possible |
| Advanced media | Video support, EXIF extraction, favorite/exemplar flagging | Mixed |
| Sharing | Public project pages, data embargoes, DOI/citation generation | Server-side |
| Advanced QC | Multi-reviewer consensus, classification audit trail | Server-side |
| Field tools | Offline/mobile data collection, GPS track import | Client-side (PWA) |


## Platform Summary Matrix

| Feature | Wildlife Insights | Timelapse | eMammal | Camelot | TRAPPER | camtrapR |
|---|---|---|---|---|---|---|
| Type | Cloud/Web | Desktop | Cloud (legacy) | Desktop | Web (Django) | R package |
| AI Integration | Google AI (built-in) | MegaDetector (import) | AI via WI | None | Not stated | None |
| Species ID | AI + human review | Manual + AI assist | AI + human | Manual (Catalogue of Life) | Manual | N/A (analysis) |
| camtrapDP | Yes (export) | Yes (v2.3+) | Via WI | No | Yes (export) | Yes (import) |
| CSV Export | Yes | Yes | Yes | Yes | Via API | Yes |
| Collaboration | Multi-user, roles | Single-user | Citizen science model | Multi-user | Project roles | N/A |
| Visualization | Maps, charts | Image display | Via WI | Basic reports | Not stated | Full suite |
| Video | In progress | No | No | No | Yes | No |
| Blank filtering | AI-based | Via MegaDetector | AI-based | Manual | Workflow-based | Temporal filter |
| Cost | Free | Free | Deprecated → WI | Free/open-source | Free/open-source | Free/open-source |
| Scale tested | Large (global) | Large | Large | 2M photos | Large, multi-team | Varies |
| Active | Yes | Yes | No (→ WI) | Yes | Yes | Yes |
