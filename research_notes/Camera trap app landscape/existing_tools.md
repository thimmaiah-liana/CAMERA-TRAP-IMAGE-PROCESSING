# Existing Camera Trap Data Management Tools

## What are the major camera trap data management platforms?

### Takeaway
The landscape splits into cloud platforms (Wildlife Insights, Agouti), desktop review tools (Timelapse, AddaxAI), AI detection models (MegaDetector, SpeciesNet), data management systems (Camelot, TRAPPER, eMammal), and R/Python analysis packages (camtrapR, camtraptor). Wildlife Insights and Agouti are the leading cloud-based end-to-end platforms; MegaDetector is the dominant AI detection model; Timelapse and AddaxAI are the primary desktop review tools.

### Cited Findings

**Cloud Platforms:**

- **Wildlife Insights** -- Cloud-based, free for academics, paid for commercial users. Built by a consortium of WCS, Google, Smithsonian, WWF, and ZSL. Uses SpeciesNet AI model (trained on 65M+ images) to identify ~2,000 species. Features include AI species predictions, in-browser review, geofencing by region, multi-institution collaboration, and Camtrap DP export. WWF describes it as "the world's largest camera trap database." Active and maintained. -- [Wildlife Insights Getting Started](https://www.wildlifeinsights.org/node/3065); [WWF Wildlife Insights](https://worldwildlife.org/our-work/wildlife/wildlife-technology/wildlife-insights/); [The Field Company Comparison](https://thefieldco.com/blog/camera-trap-software-comparison/)

- **Agouti** -- Cloud-based platform run by Wageningen University & Research (Netherlands) and INBO (Belgium). Free for academic and non-profit use. Data stored in two WUR data centres in the Netherlands (no commercial cloud). Features: survey organisation, AI-assisted species recognition, blank-image filtering, archiving, Camtrap DP export. Has thousands of users and over 200 TB of images. Active with ongoing projects (Agouti FAIR for GBIF publishing, CamerAI 2025-2027 for citizen science). WildObs in Australia uses the Agouti platform. -- [Agouti Documentation](https://docs.agouti.eu/general/introduction.html); [Agouti FAQ](https://docs.agouti.eu/help/faq.html); [WUR News](https://wur.nl/en/newsarticle/deer-or-boar-agouti-helps-determine-species-in-millions-of-images.htm)

- **eMammal** -- Cloud-based, originally by Smithsonian Institution. Data input function has been transferred to Wildlife Insights. eMammal now functions mainly as a public archive/showcase for Smithsonian camera trap research. Data remains accessible under Creative Commons license. New projects should be created on Wildlife Insights. Status: transitioning to archive role. -- [eMammal FAQ](https://emammal.si.edu/faq); [eMammal About](https://emammal.si.edu/about)

**AI Detection and Classification Models:**

- **MegaDetector** -- Open source (MIT license). AI model that detects animals, people, and vehicles in camera trap images but does not identify species. Filters 70-95% of blank frames. V6 released May 2026 with YOLOv9/YOLOv10/RT-DETR architectures. Part of PyTorch-Wildlife ecosystem. Used by 80+ organizations. Can run on laptops, GPUs, or edge hardware (compact V6 variants). Two GitHub repos: microsoft/MegaDetector (62 stars) and agentmorris/MegaDetector (354 stars). -- [MegaDetector Software Comparison](https://microsoft.github.io/MegaDetector/camera-trap-software/); [The Field Company Comparison](https://thefieldco.com/blog/camera-trap-software-comparison/)

- **SpeciesNet** -- Open source (Apache 2.0). Species classifier with 2,000+ labels, paired with MegaDetector. Same classifier used by Wildlife Insights, now available as standalone. Features geofencing by country code and taxonomic rollup. Python/CLI only, no GUI. Active. -- [The Field Company Comparison](https://thefieldco.com/blog/camera-trap-software-comparison/)

**Desktop Review and Management Tools:**

- **Timelapse (Timelapse2)** -- Free, open-source desktop application. Windows only. Developed over 15+ years by Saul Greenberg at University of Calgary. Features: customizable data fields/templates, imports MegaDetector JSON output, keyboard navigation, burst grouping, bulk entry. Fully offline, single-user. No built-in AI inference. -- [Timelapse About](https://timelapse.ucalgary.ca/About); [Timelapse Reference](https://saul.cpsc.ucalgary.ca/timelapse)

- **AddaxAI (formerly EcoAssist)** -- Free, open-source desktop GUI for Windows, Mac, Linux. Wraps MegaDetector and 20+ regional species classifiers in a point-and-click workflow. No programming required. GPU support for NVIDIA and Apple Silicon. Exports to Timelapse format. 210 GitHub stars, actively maintained (updated Dec 2026). Built by Peter van Lunteren. -- [GitHub: AddaxAI](https://github.com/PetervanLunteren/AddaxAI); [The Field Company Comparison](https://thefieldco.com/blog/camera-trap-software-comparison/)

- **Camelot** -- Free, open-source (Eclipse Public License). Cross-platform desktop app running on JVM with a web-based interface accessible on a local network. Relational database for cameras, sites, surveys, sightings. Multi-user support. Metadata validation. Exports to PRESENCE and camtrapR. Recommended by WWF. 1,842 commits on GitLab. Last release 1.6.16, slow development pace, no clear public roadmap. -- [Camelot Documentation](https://camelot-project.readthedocs.io/en/stable/introduction.html); [Camelot Paper (Cambridge)](https://cambridge.org/core/services/aop-cambridge-core/content/view/FA1117F3CFAE41421812E3A81AAC0B05/S0030605317001818a.pdf/camelotintuitive-software-for-camera-trap-data-management.pdf)

- **TRAPPER** -- Open-source, web-based multi-user application. Designed to be deployed on a local network or server. Described in earlier literature as a "database-backed multi-user web application." Supports Camtrap DP export (noted in Camtrap DP adoption list). Documentation was at trapper-project.readthedocs.io but returned 404 at time of research, raising questions about current maintenance status. -- [TRAPPER overview referenced in Camelot paper](https://www.biorxiv.org/content/biorxiv/early/2017/10/18/203216.full.pdf)

**Patrol and Protected Area Management:**

- **SMART (Spatial Monitoring and Reporting Tool)** -- Conservation area management software with optional camera trap integration. SMART Connect is an optional plug-in for web-connected database storage (cloud or local server). Camera trap integration was described as "being finalized" in a 2017 source; current status of that module is unclear from available sources. Primarily focused on patrol data, not camera trap data management per se. -- [Mongabay WildTech](https://news.mongabay.com/wildtech/2017/10/smart-and-well-connected-reserve-patrol-data-system-adds-communications-capacity/)

**R/Python Analysis Packages:**

- **camtrapR** -- Open-source R package on CRAN and GitHub. Handles activity patterns, detection histories, occupancy-model inputs, and report generation. Works on annotated data, not raw images. -- [MegaDetector Software Comparison](https://microsoft.github.io/MegaDetector/camera-trap-software/)

- **camtraptor** -- Open-source R package by INBO for working with Camtrap DP data. 11 stars on GitHub, updated Nov 2026. -- [GitHub: camtraptor](https://github.com/inbo/camtraptor)

- **wildrtrax** -- Open-source R package by Alberta Biodiversity Monitoring Institute for the WildTrax platform. Updated Oct 2026. -- [GitHub: wildrtrax](https://github.com/ABbiodiversity/wildrtrax)

### Inferences
- Wildlife Insights has become the de facto cloud standard, absorbing eMammal's data entry function and partnering with most major conservation organizations.
- Agouti is the leading European alternative, with strong FAIR data principles and institutional backing.
- MegaDetector is the foundational AI layer that most other tools build upon or integrate with.
- There is no single dominant tool -- most workflows involve combining 2-3 tools (e.g., MegaDetector for detection + Timelapse for review + camtrapR for analysis).

### Gaps
- SMART camera trap module: could not confirm current feature set or whether it has been released beyond beta. Official SMART documentation was not accessible via web search.
- TRAPPER: documentation site returned 404; could not verify current maintenance status or feature set.
- Exact current version numbers for Timelapse and Camelot were not found.


## What open-source camera trap projects exist on GitHub?

### Takeaway
GitHub hosts a rich ecosystem of 100+ camera trap repositories, spanning AI detection, desktop management, web applications, edge computing, and R analysis packages. Python dominates the ML/detection space, while TypeScript/React is common for web UIs, and Rust/Tauri is emerging for lightweight desktop apps.

### Cited Findings

**Web Applications and Management Tools:**
- **ecoSecrets** (naturalsolutions) -- Web app for managing camera trap data. TypeScript, React frontend, Python backend. 31 stars, updated Nov 2026. -- [GitHub](https://github.com/naturalsolutions/ecoSecrets)
- **TrapTagger** (WildEyeConservation) -- AI-powered image processing web app. JavaScript. 46 stars, updated Nov 2026. Developed by Panthera. The Field Company notes its website was "unreachable" as of mid-2026. -- [GitHub](https://github.com/WildEyeConservation/TrapTagger)
- **antenna** (RolnickLab) -- Online toolset for managing and analysing insect camera trap data. Python. 49 stars, updated Dec 2026. -- [GitHub](https://github.com/RolnickLab/antenna)
- **speciesnet-studio** (arunrajiah) -- Self-hosted review UI for SpeciesNet predictions. Python. 4 stars, updated Nov 2026. -- [GitHub](https://github.com/arunrajiah/speciesnet-studio)

**Desktop Applications and GUIs:**
- **AddaxAI** (PetervanLunteren) -- Detection, species recognition, verification, dashboards, exports. Windows/macOS/Linux. Python. 210 stars, updated Dec 2026. -- [GitHub](https://github.com/PetervanLunteren/AddaxAI)
- **camtrap-detector** (bencevans) -- Rust/Tauri desktop app powered by MegaDetector v5. 58 stars, updated Dec 2026. -- [GitHub](https://github.com/bencevans/camtrap-detector)
- **megadetector-gui** (petargyurov) -- Electron/Svelte/Python desktop app. 45 stars, last updated Sep 2022 (likely stale). -- [GitHub](https://github.com/petargyurov/megadetector-gui)
- **BBoxEE** (persts) -- Bounding-box editor and exporter. Python. 22 stars, updated Mar 2026. -- [GitHub](https://github.com/persts/BBoxEE)
- **mbaza** (Appsilon) -- Classification tool. TypeScript. 37 stars, updated Nov 2026. -- [GitHub](https://github.com/Appsilon/mbaza)

**AI Detection and Classification:**
- **MegaDetector** (microsoft) -- V6, Python/PyTorch. 62 stars, updated Jun 2026. -- [GitHub](https://github.com/microsoft/MegaDetector)
- **MegaDetector** (agentmorris) -- Community fork/continuation. 354 stars, updated Nov 2026. -- [GitHub](https://github.com/agentmorris/MegaDetector)
- **Zamba** (drivendataorg) -- Species ID, custom model training, distance estimation. Python/PyTorch Lightning. 165 stars, updated Nov 2026. -- [GitHub](https://github.com/drivendataorg/zamba)
- **boquilahub** (boquila) -- "AIs for nature." Rust. 233 stars, updated Nov 2026. -- [GitHub](https://github.com/boquila/boquilahub)
- **declas** (stangandaho) -- Species detection and classification. Python. 13 stars, updated Nov 2026. -- [GitHub](https://github.com/stangandaho/declas)

**Edge/Embedded and Hardware:**
- **FALCON** (vinaychittora) -- Raspberry Pi camera node using MegaDetector, BioCLIP, BirdNET; exports Camtrap DP. Python. Updated Nov 2026. -- [GitHub](https://github.com/vinaychittora/FALCON)
- **FaunaPulse** (valentinitnelav) -- On-device Android detection and identification app. Dart. 4 stars, updated Dec 2026. -- [GitHub](https://github.com/valentinitnelav/fauna-pulse)
- **SPARROW** (microsoft) -- Solar-powered edge camera and acoustic device. Python. 75 stars, updated Dec 2026. -- [GitHub](https://github.com/microsoft/SPARROW)
- **meshcam-firmware** (meshcam) -- ESP32-S3 LoRa mesh trail cameras. Updated Oct 2026. -- [GitHub](https://github.com/meshcam/meshcam-firmware)
- **insect-detect** (maxsitt) -- Python on Raspberry Pi for insect detection. Updated Nov 2026. -- [GitHub](https://github.com/maxsitt/insect-detect)

**R/Python Analysis Packages:**
- **ct** (stangandaho) -- R package for random encounter models. Updated Nov 2026. -- [GitHub](https://github.com/stangandaho/ct)
- **camtraptor** (inbo) -- R package for Camtrap DP data. Updated Nov 2026. -- [GitHub](https://github.com/inbo/camtraptor)
- **camtrapml** (bencevans) -- Python library. 20 stars, last updated Jan 2023 (likely stale). -- [GitHub](https://github.com/bencevans/camtrapml)

**Other Notable Projects:**
- **Microsoft Biodiversity** -- Catalogue for MegaDetector and SPARROW. 1.1k stars, updated Nov 2026. -- [GitHub](https://github.com/microsoft/Biodiversity)
- **camera-trap-ml-survey** (agentmorris) -- Comprehensive survey of ML approaches for camera traps. 203 stars, updated Nov 2026. -- [GitHub](https://github.com/agentmorris/camera-trap-ml-survey)
- **taxonero** (adn-dan) -- Self-hosted species ID for Immich photos. Updated Dec 2026. -- [GitHub](https://github.com/adn-dan/taxonero)
- **BirdScan** (wings1023) -- BioCLIP 2.5 and MegaDetector V6. Updated Nov 2026. -- [GitHub](https://github.com/wings1023/BirdScan)

### Inferences
- The GitHub camera trap ecosystem is heavily Python-based for ML/detection work, with a growing number of Rust/Tauri apps for lightweight desktop tools.
- Most repositories are small (under 50 stars) and maintained by individuals or small teams, making long-term sustainability uncertain.
- There is a clear trend toward wrapping MegaDetector in user-friendly GUIs (AddaxAI, camtrap-detector, megadetector-gui) since MegaDetector itself has no built-in UI.
- Edge computing for camera traps (FALCON, SPARROW, insect-detect) is an emerging area.

### Gaps
- GitHub topic pages show only tagged repositories; untagged projects are missing from this survey.
- WildLabs.net returned HTTP 403 and could not be accessed for community tool recommendations.
- Star counts and "Updated" dates from GitHub topic pages reflect last push, not necessarily active maintenance.


## What lightweight or simple tools exist vs. full enterprise platforms?

### Takeaway
The spectrum ranges from single-purpose CLI scripts and lightweight desktop apps (camtrap-detector, megadetector-gui, BBoxEE) through mid-weight management tools (Camelot, Timelapse, AddaxAI) to full enterprise cloud platforms (Wildlife Insights, Agouti). Most conservation teams combine a lightweight detection tool with a review tool and an analysis package.

### Cited Findings

**Lightweight / Simple Tools:**
- **camtrap-detector** -- Rust/Tauri desktop app. Single purpose: run MegaDetector on images. Minimal footprint. -- [GitHub](https://github.com/bencevans/camtrap-detector)
- **speciesnet-studio** -- Self-hosted web UI for reviewing SpeciesNet predictions. 4 stars. Lightweight review interface. -- [GitHub](https://github.com/arunrajiah/speciesnet-studio)
- **BBoxEE** -- Bounding box editor/exporter. Single purpose. -- [GitHub](https://github.com/persts/BBoxEE)
- **insect-detect-post** -- Post-processing GUI for Insect Detect data. Very specialized. -- [GitHub](https://github.com/maxsitt/insect-detect-post)
- **camtrapR** -- R package. Script-based, no GUI. For analysts comfortable with R. -- [CRAN](https://cran.r-project.org/package=camtrapR)

**Mid-weight Desktop Tools:**
- **Timelapse** -- Full-featured desktop review tool but single-user, no cloud component. -- [Timelapse](https://timelapse.ucalgary.ca/About)
- **AddaxAI** -- Desktop GUI wrapping multiple AI models. More features than lightweight tools but no server component. -- [GitHub](https://github.com/PetervanLunteren/AddaxAI)
- **Camelot** -- Local server with web UI. Database-backed. Multi-user on local network. Mid-weight between desktop and cloud. -- [Camelot Docs](https://camelot-project.readthedocs.io/en/stable/introduction.html)
- **mbaza** -- Desktop classification tool by Appsilon. -- [GitHub](https://github.com/Appsilon/mbaza)

**Full Enterprise/Cloud Platforms:**
- **Wildlife Insights** -- Google Cloud-backed, multi-institution collaboration, 2,000+ species AI, geofencing, public data sharing. -- [Wildlife Insights](https://www.wildlifeinsights.org/node/3065)
- **Agouti** -- Wageningen University infrastructure, 200+ TB, thousands of users, GBIF integration pipeline. -- [Agouti Docs](https://docs.agouti.eu/general/introduction.html)
- **TRAPPER** -- Server-deployed, multi-user web application. Full survey management. -- Referenced in multiple papers
- **ecoSecrets** -- Full web application with React/Python stack. -- [GitHub](https://github.com/naturalsolutions/ecoSecrets)

### Inferences
- There is a clear gap in the "mid-weight, easy-to-deploy, web-based" space. Most web tools are either full enterprise platforms requiring significant infrastructure or simple single-purpose desktop apps.
- Teams with limited IT resources typically use Timelapse + MegaDetector (via AddaxAI) + camtrapR, all desktop/local.
- The cloud platforms require internet connectivity, which can be a barrier for remote field stations.
- A lightweight, self-hosted web application that combines image management, AI detection, and basic analysis would fill an underserved niche.

### Gaps
- Pricing details for Wildlife Insights commercial tiers could not be confirmed (described as "negotiated").
- Exact system requirements and deployment complexity for TRAPPER and ecoSecrets were not verified.


## Which tools are actively maintained as of 2025-2026?

### Takeaway
The most actively maintained tools as of late 2026 are Wildlife Insights, MegaDetector (V6), AddaxAI, Agouti (with ongoing FAIR and CamerAI projects), and several GitHub projects with recent commits. Camelot and TRAPPER show signs of slower development. eMammal has transitioned to archive status.

### Cited Findings

**Actively Maintained (updated in 2026):**
- Wildlife Insights -- Active consortium, ongoing development -- [Wildlife Insights](https://www.wildlifeinsights.org)
- MegaDetector V6 -- Released May 2026, modern YOLO architectures -- [MegaDetector](https://microsoft.github.io/MegaDetector/camera-trap-software/)
- AddaxAI -- Updated Dec 2026, 210 stars -- [GitHub](https://github.com/PetervanLunteren/AddaxAI)
- Agouti -- Ongoing CamerAI project 2025-2027, Agouti FAIR project -- [INBO](https://www.vlaanderen.be/inbo/en-GB/projects/van-cameraval-tot-gbif-evinbo)
- camtrap-detector -- Updated Dec 2026 -- [GitHub](https://github.com/bencevans/camtrap-detector)
- ecoSecrets -- Updated Nov 2026 -- [GitHub](https://github.com/naturalsolutions/ecoSecrets)
- Zamba -- Updated Nov 2026 -- [GitHub](https://github.com/drivendataorg/zamba)
- boquilahub -- Updated Nov 2026 -- [GitHub](https://github.com/boquila/boquilahub)
- SPARROW -- Updated Dec 2026 -- [GitHub](https://github.com/microsoft/SPARROW)
- antenna -- Updated Dec 2026 -- [GitHub](https://github.com/RolnickLab/antenna)
- SpeciesNet -- Active, standalone release of Wildlife Insights classifier -- [The Field Company](https://thefieldco.com/blog/camera-trap-software-comparison/)
- camtraptor -- Updated Nov 2026 -- [GitHub](https://github.com/inbo/camtraptor)

**Slower Development / Uncertain Status:**
- Camelot -- Last release 1.6.16, no clear public roadmap. Active GitLab with 1,842 commits but slow pace. -- [The Field Company](https://thefieldco.com/blog/camera-trap-software-comparison/)
- Timelapse -- Developed over 15+ years, current release version not confirmed. -- [Timelapse](https://timelapse.ucalgary.ca/About)
- TRAPPER -- Documentation site returned 404; maintenance status unclear. -- Research finding

**Archived / Transitioning:**
- eMammal -- Data input transferred to Wildlife Insights; now functions as archive. -- [eMammal FAQ](https://emammal.si.edu/faq)

**Stale (last updated 2023 or earlier):**
- megadetector-gui -- Last updated Sep 2022 -- [GitHub](https://github.com/petargyurov/megadetector-gui)
- camtrapml -- Last updated Jan 2023 -- [GitHub](https://github.com/bencevans/camtrapml)
- megadetector-fastapi -- Last updated May 2023 -- GitHub
- megadetector-contained -- Last updated May 2022 -- GitHub

### Inferences
- The ecosystem is consolidating around a few well-funded platforms (Wildlife Insights, Agouti) and a vibrant open-source detection layer (MegaDetector ecosystem).
- Individual-developer projects have high turnover; many become stale within 1-2 years.
- The Camtrap DP standard is providing a unifying data layer that encourages interoperability between maintained tools.

### Gaps
- Timelapse's exact current version and development activity could not be confirmed from web sources.
- SMART camera trap module status could not be determined.


## What is the typical tech stack for web-based camera trap tools?

### Takeaway
Web-based camera trap tools typically use Python backends (often Django or FastAPI) with React/TypeScript frontends. AI components use PyTorch with YOLO variants or custom CNN architectures. Cloud platforms use managed infrastructure (Google Cloud for Wildlife Insights, university data centres for Agouti). Newer desktop tools increasingly use Rust/Tauri or Electron.

### Cited Findings

- **ecoSecrets** -- TypeScript (React) frontend, Python backend. -- [GitHub](https://github.com/naturalsolutions/ecoSecrets)
- **TRAPPER** -- Described as a database-backed web application; specific framework not confirmed from available sources but Django is common for similar Python-based conservation tools. -- Referenced in papers
- **Wildlife Insights** -- Google Cloud Platform infrastructure, SpeciesNet model. -- [WWF](https://worldwildlife.org/our-work/wildlife/wildlife-technology/wildlife-insights/)
- **Agouti** -- Hosted on Wageningen University infrastructure. Specific tech stack not publicly documented. -- [Agouti Docs](https://docs.agouti.eu/general/introduction.html)
- **Camelot** -- JVM-based (Clojure), runs as local web server. -- [Camelot Docs](https://camelot-project.readthedocs.io/en/stable/introduction.html)
- **TrapTagger** -- JavaScript-based. -- [GitHub](https://github.com/WildEyeConservation/TrapTagger)
- **antenna** -- Python-based web toolset. -- [GitHub](https://github.com/RolnickLab/antenna)
- **AI layer** -- Python dominates with PyTorch. MegaDetector V6 uses YOLOv9/YOLOv10/RT-DETR. ONNX and TensorRT used for inference optimization. -- [MegaDetector](https://microsoft.github.io/MegaDetector/camera-trap-software/)
- **Desktop tools** -- Rust/Tauri (camtrap-detector), Electron/Svelte (megadetector-gui, older), Python/Tkinter or Qt (AddaxAI). -- [GitHub topics](https://github.com/topics/camera-trap)
- **R packages** -- camtrapR, camtraptor, ct, wildrtrax all use R/CRAN ecosystem. -- [GitHub](https://github.com/inbo/camtraptor)

### Inferences
- Python + React/TypeScript is the dominant stack for new web-based camera trap tools.
- The JVM (Camelot) is an outlier; newer tools avoid it.
- Rust/Tauri is emerging as a modern alternative to Electron for lightweight desktop apps, offering smaller binaries and better performance.
- Most tools rely on PostgreSQL or SQLite for data storage, though this was not always explicitly documented.

### Gaps
- Agouti's specific backend framework and database are not publicly documented.
- TRAPPER's tech stack details could not be confirmed (documentation site was down).
- Wildlife Insights' internal architecture beyond "Google Cloud" is not publicly documented.


## Data Standards: Camtrap DP

### Takeaway
Camtrap DP (Camera Trap Data Package) is emerging as the standard exchange format for camera trap data, with adoption by major platforms and endorsement by TDWG and GBIF.

### Cited Findings
- Camtrap DP is managed by the Machine Observations Interest Group of Biodiversity Information Standards (TDWG) and developed publicly. -- [Core.ac.uk](https://core.ac.uk/works/156688299)
- It structures data into three linked tables: Deployments, Media, and Observations. -- [Core.ac.uk](https://core.ac.uk/works/156688299)
- Built on Frictionless Data specifications, enabling existing open-source tools to read and validate it. -- [Core.ac.uk](https://core.ac.uk/works/156688299)
- Supported by major platforms: Agouti, TRAPPER, eMammal, and Wildlife Insights. -- [Core.ac.uk](https://core.ac.uk/works/156688299)
- GBIF supports Camtrap DP for biodiversity data publishing. -- [GBIF Best Practices](https://docs.gbif.org/camera-trap-guide/en/)
- Peer-reviewed paper published in Remote Sensing in Ecology and Conservation (2024) by Bubnicki et al. -- [DOAJ](https://doaj.org/article/6c197198f4a745c6846b1fd4684f5199)

### Inferences
- Any new camera trap tool should support Camtrap DP export to ensure interoperability with the broader ecosystem.
- The three-table structure (Deployments, Media, Observations) provides a useful reference for database schema design.

### Gaps
- Current version number of the Camtrap DP specification was not confirmed from search results.
- The live specification URL (tdwg.github.io/camtrap-dp) was not fetched to verify current content.


## Summary Table of All Tools

| Tool | Type | License | AI Features | Active | Primary Audience |
|------|------|---------|-------------|--------|-----------------|
| Wildlife Insights | Cloud | Free (academic) / Paid (commercial) | SpeciesNet, 2000+ species | Yes | Conservation orgs, researchers |
| Agouti | Cloud | Free (academic/nonprofit) | AI species recognition | Yes | European researchers, institutions |
| eMammal | Cloud (archive) | Open data (CC) | Was integrated | Transitioning | Smithsonian-affiliated projects |
| MegaDetector | Python library | Open source (MIT) | Animal/person/vehicle detection | Yes (V6) | Developers, technical researchers |
| SpeciesNet | Python CLI | Open source (Apache 2.0) | 2000+ species classification | Yes | Developers, technical researchers |
| AddaxAI | Desktop (Win/Mac/Linux) | Open source | MegaDetector + 20+ classifiers | Yes | Non-technical researchers |
| Timelapse | Desktop (Windows) | Free, open source | Imports MegaDetector results | Likely active | Researchers needing review tool |
| Camelot | Desktop + local web | Open source (EPL) | None built-in | Slow development | Small-medium research teams |
| TRAPPER | Web (self-hosted) | Open source | Unknown | Uncertain | Research institutions |
| ecoSecrets | Web (self-hosted) | Open source | Unknown | Yes | Research teams |
| camtrapR | R package | Open source | None | Active | R-using analysts |
| camtraptor | R package | Open source | None | Yes | Camtrap DP users |
| Zamba | Python library | Open source | Species ID, custom training | Yes | ML researchers |
| camtrap-detector | Desktop (Tauri) | Open source | MegaDetector v5 | Yes | Quick detection needs |
| boquilahub | Desktop (Rust) | Open source | Multiple AI models | Yes | Developers |
| TrapTagger | Web | Unknown | Individual animal ID | Uncertain (access restricted) | Panthera / wildcat researchers |
| antenna | Web | Open source | Insect detection | Yes | Insect researchers |
| SMART | Desktop + optional cloud | Proprietary | Optional camera trap module | Active (patrol focus) | Protected area managers |
| mbaza | Desktop | Open source | Classification | Yes | African conservation projects |
| FALCON | Edge (Raspberry Pi) | Open source | MegaDetector + BioCLIP | Active (prototype) | Edge computing researchers |
| SPARROW | Edge hardware | Open source | Edge detection | Yes | Microsoft Research |
