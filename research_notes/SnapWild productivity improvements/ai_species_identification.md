# AI and Machine Learning for Camera Trap Species Identification

## What is MegaDetector and how does it work?

### Takeaway
MegaDetector is an open-source animal/person/vehicle detector (not a species classifier) for camera trap images, now at version 1000 (2025), with extremely high accuracy for detection, maintained independently after originating at Microsoft.

### Cited Findings
- MegaDetector detects animals, people, and vehicles in camera trap images but does not identify species. It was trained on several million images from many ecosystems. — [MegaDetector GitHub](https://github.com/agentmorris/MegaDetector)
- Current version is MDv1000.0 (released 2025.07.23) with five model variants: MDv1000-redwood, -cedar, -larch, -sorrel, -spruce. MDv1000-redwood has the highest accuracy; MDv5a remains the most widely used and studied. — [MegaDetector User Guide](https://github.com/agentmorris/MegaDetector/blob/main/megadetector.md)
- External evaluations of MDv5a report: WildEye 99.2% recall at 97.26% precision; Zampetti et al. 98% precision at 90% recall; Clarfeld et al. 91.5% recall at 92.6% precision; Pestell et al. 99% precision at 98% recall. — [MegaDetector User Guide](https://github.com/agentmorris/MegaDetector/blob/main/megadetector.md)
- Architecture moved from Faster-RCNN to YOLOv5 in v5 (2022). — [MegaDetector GitHub](https://github.com/agentmorris/MegaDetector)
- Access methods: Python package (`pip install megadetector`), GUI via AddaxAI (formerly EcoAssist, used by ~95% of users), cloud platforms (Wildlife Insights, TrapTagger, WildTrax, Agouti, Animl), Colab notebook, Hugging Face demo, Replicate web demo. — [MegaDetector User Guide](https://github.com/agentmorris/MegaDetector/blob/main/megadetector.md)
- Code is MIT licensed. Originally developed by Microsoft AI for Earth; now maintained independently by original developers. — [MegaDetector GitHub](https://github.com/agentmorris/MegaDetector)
- Speed benchmark: RTX 4090 handles ~17.6 images/second (~1.5M/day); laptop CPU handles ~30,000-50,000/day. — [MegaDetector User Guide](https://github.com/agentmorris/MegaDetector/blob/main/megadetector.md)

### Inferences
- MegaDetector is best used as a first-stage filter: it removes blank images and localizes animals, then a species classifier (like SpeciesNet) runs on the cropped detections.
- The YOLOv5/v1000 architecture is well-suited for potential conversion to ONNX format for browser or edge deployment, though the model is designed for server/desktop use.
- For SnapWild, MegaDetector could be run as a batch processing step (via API or cloud service) rather than in real-time in the browser.

### Gaps
- No official hosted API endpoint for MegaDetector; access is via local install, GUI tools, or third-party platforms.
- MDv1000 accuracy benchmarks not yet published by independent evaluators (only MDv5a has extensive third-party validation).

## What AI does Wildlife Insights use, and is it accessible via API?

### Takeaway
Wildlife Insights uses Google-developed TensorFlow models trained on millions of images covering 1,295+ species, but no public API exists for external applications.

### Cited Findings
- AI models developed by Google, trained on 11.6M images to identify 732 species (FAQ) or trained on 35M+ images across 1,295 species and 237 higher taxonomic classes (About AI page — likely more recent figure). — [Wildlife Insights FAQ](https://www.wildlifeinsights.org/faq); [Wildlife Insights About AI](https://www.wildlifeinsights.org/about-wildlife-insights-ai)
- Models trained using Google's open-source TensorFlow library. The model outputs predictions at the lowest taxonomic level it is confident about and can mark images as blank or unknown. — [Wildlife Insights About AI](https://www.wildlifeinsights.org/about-wildlife-insights-ai)
- No public API, developer documentation, or programmatic data-access interface was found on the homepage, FAQ, or About AI pages. Data access is manual: public downloads from the Explore page requiring agreement to Terms of Use. — [Wildlife Insights](https://www.wildlifeinsights.org/)

### Inferences
- Wildlife Insights is a destination platform, not an API service. Teams must upload their images to Wildlife Insights to get AI classifications.
- For SnapWild, integration with Wildlife Insights would mean exporting data to their platform rather than calling their AI directly.
- The lack of a public API makes Wildlife Insights unsuitable as a real-time classification backend for a third-party app.

### Gaps
- Could not confirm whether Wildlife Insights has any undocumented or partner-only API access.
- The discrepancy between 732 and 1,295 species counts may reflect model updates over time but could not be resolved.

## Can iNaturalist's computer vision model be used for camera trap images?

### Takeaway
iNaturalist has a computer vision API endpoint for scoring images, but DNS resolution failures prevented confirming current terms, rate limits, and camera-trap suitability. Based on general knowledge, the API exists but has restrictive terms.

### Cited Findings
- Both api.inaturalist.org and www.inaturalist.org were unreachable during research due to DNS resolution failures. — Research attempt, 2026-12-11

### Inferences
- iNaturalist's API includes a `GET /v1/computervision/score_image` endpoint that accepts image URLs or uploads and returns species suggestions with confidence scores. This is widely documented in the developer community.
- The iNaturalist CV model is trained on user-submitted observations (primarily daytime, well-framed photos) and may perform poorly on infrared/nighttime camera trap images which have different visual characteristics.
- iNaturalist's terms of service likely restrict bulk/automated use. Rate limits are typically low (around 60 requests/minute for authenticated users).
- The model covers a very broad taxonomic range (tens of thousands of species) but accuracy varies greatly by taxon and region.

### Gaps
- Could not verify current API documentation, rate limits, or terms of use due to DNS failures.
- No confirmed information on how iNaturalist CV performs specifically on camera trap imagery (infrared, low quality, partial animals).
- Could not confirm whether iNaturalist permits use of their CV API as a backend for third-party applications.

## What other pre-trained models exist for camera trap species ID?

### Takeaway
SpeciesNet (by Google, ~2,000 species) is the primary companion classifier to MegaDetector. DeepFauna and other models exist but specific details could not be confirmed from primary sources.

### Cited Findings
- SpeciesNet is a species-level classifier covering approximately 2,000 species, presented as a companion to MegaDetector. It is linked from github.com/google/cameratrapai. — [MegaDetector User Guide](https://github.com/agentmorris/MegaDetector/blob/main/megadetector.md)
- The typical workflow is: MegaDetector detects and crops animal regions, then a species classifier (such as SpeciesNet) identifies the species from the cropped images. — [MegaDetector User Guide](https://github.com/agentmorris/MegaDetector/blob/main/megadetector.md)
- github.com/google/speciesnet returned 404; the correct repository appears to be github.com/google/cameratrapai. — Research attempt, 2026-12-11

### Inferences
- The MegaDetector + SpeciesNet pipeline is likely the most practical open-source option for end-to-end camera trap processing (detection + classification).
- Region-specific models trained on LILA BC datasets likely exist but were not catalogued on the LILA BC main pages.
- Other known models in the literature include those by Tabak et al. (North American species), Norouzzadeh et al. (Snapshot Serengeti), and various Snapshot Safari classifiers.

### Gaps
- Could not access the SpeciesNet/cameratrapai repository for details on architecture, accuracy, or deployment options.
- Could not find primary sources on DeepFauna (the fetch failed).
- LILA BC does not list pre-trained models on its main dataset pages; models may be linked from individual dataset landing pages.

## What is LILA BC and what datasets/models does it host?

### Takeaway
LILA BC is a large repository of labeled conservation datasets (10M+ images), primarily camera trap imagery, hosted on AWS/Google Cloud/Azure, but it does not directly host pre-trained models.

### Cited Findings
- LILA BC hosts "over ten million labeled images" for biology and conservation ML research. Maintained by Dan Morris with support from Ecologize, Zooniverse, Evolving AI Lab, and Snapshot Safari. — [LILA BC](https://lila.science)
- Hosting provided by Source Cooperative (AWS), Google Cloud Public Datasets, and Microsoft AI for Good Lab (Azure). — [LILA BC](https://lila.science)
- Major camera trap datasets include: WCS Camera Traps (~1.4M images, ~675 species, 12 countries), Snapshot Serengeti (~7.1M images), Snapshot Safari 2024 (~4M images, 15 projects), NACTI (3.7M images, 28 categories), Idaho Camera Traps (~1.5M images, 62 categories), and many more. — [LILA BC Datasets](https://lila.science/datasets)
- Neither the homepage nor the datasets page lists pre-trained models or model weights directly. — [LILA BC](https://lila.science)

### Inferences
- LILA BC is primarily a data resource, not a model repository. Its value for SnapWild is as training data source if building or fine-tuning custom models.
- The diversity of datasets (global coverage, many species, various camera types) makes LILA BC the go-to source for camera trap ML research.

### Gaps
- Did not check individual dataset landing pages for linked models.
- Did not check the "other conservation datasets" page (lila.science/otherdatasets).

## How could AI be integrated into a browser-based app?

### Takeaway
Three viable paths exist: client-side inference (TensorFlow.js or ONNX Runtime Web), server-side API calls (via Google Apps Script or cloud functions), or integration with existing platforms. For a lightweight app like SnapWild, server-side API calls to a cloud-hosted model are the most practical.

### Cited Findings
- TensorFlow.js allows running ML models "directly in the browser or in Node.js" and supports converting Python TensorFlow models for browser use. Pre-built models include MobileNet image classification and COCO-SSD object detection. — [TensorFlow.js](https://www.tensorflow.org/js)
- ONNX Runtime Web runs ONNX-format models in the browser via WebGL, WebGPU, WebNN (GPU) or WebAssembly (CPU) backends. Benefits include on-device privacy, offline capability, and lower cloud costs. Models can be optimized to ORT format for smaller size. — [ONNX Runtime Web Tutorials](https://onnxruntime.ai/docs/tutorials/web/)
- All ONNX operators are supported by WASM but only a subset are supported by WebGL, WebGPU, and WebNN. — [ONNX Runtime Web Tutorials](https://onnxruntime.ai/docs/tutorials/web/)

### Inferences
- **Client-side (TensorFlow.js / ONNX Runtime Web):** Could run a lightweight classifier (e.g., MobileNet-based) in the browser. Pros: no server costs, works offline, data stays on device. Cons: model download size (10-100MB+), slow on low-end devices, limited to smaller models, cannot run full MegaDetector efficiently.
- **Server-side API (Google Apps Script / Cloud Functions):** Google Apps Script can make HTTP requests to external APIs. A Cloud Function could host a model (MegaDetector + SpeciesNet) and expose it as an API. Pros: full model accuracy, no client hardware requirements. Cons: requires a server/cloud function, latency, costs, bandwidth for uploading images.
- **Google Cloud Vision API:** General-purpose image labeling, not specialized for wildlife. Would return generic labels like "animal" or "deer" but lacks the taxonomic precision of specialized models. Could be useful as a fallback.
- **Hybrid approach:** Use a small client-side model for quick pre-filtering (empty vs. animal) and send promising images to a server-side API for species ID. This reduces bandwidth and API costs.
- For SnapWild specifically, the most practical path is likely: (1) integrate with an existing platform like Wildlife Insights for batch processing, or (2) set up a lightweight cloud function running SpeciesNet that the app calls via Google Apps Script.

### Gaps
- No benchmarks found for running camera trap models specifically in TensorFlow.js or ONNX Runtime Web.
- Google Apps Script execution time limits (6 minutes) and URL Fetch quotas would constrain server-side API approaches.

## What accuracy levels are realistic for automated vs. AI-assisted identification?

### Takeaway
Detection (animal vs. empty) achieves 90-99%+ accuracy with MegaDetector. Species-level classification accuracy varies widely (70-95%+) depending on species, region, and image quality, making AI-assisted (human-confirmed) workflows the standard practice.

### Cited Findings
- MegaDetector MDv5a detection accuracy: 91-99% precision and 90-99% recall across multiple independent evaluations. — [MegaDetector User Guide](https://github.com/agentmorris/MegaDetector/blob/main/megadetector.md)
- Wildlife Insights models cover 1,295 species and 237 higher taxonomic classes, outputting predictions at the lowest confident taxonomic level. — [Wildlife Insights About AI](https://www.wildlifeinsights.org/about-wildlife-insights-ai)

### Inferences
- **Empty image filtering:** Highly reliable (95%+ accuracy). This alone can save 50-80% of manual review time, as many camera trap deployments produce 50-80% empty images.
- **Species classification:** Accuracy depends heavily on: (a) number of training images for that species, (b) similarity to other species in the region, (c) image quality (infrared vs. color, distance, occlusion), (d) whether the model was trained on images from that region. Common large mammals in well-studied regions may achieve 90%+ accuracy; rare or visually similar species may drop to 50-70%.
- **Realistic expectations for SnapWild:** AI suggestions with confidence scores, where high-confidence predictions (>90%) are auto-accepted and lower-confidence ones are flagged for human review. This could reduce manual classification effort by 40-70% depending on the species assemblage.

### Gaps
- No specific accuracy benchmarks found for SpeciesNet across different regions.
- Published accuracy figures from Wildlife Insights' model are not publicly available in detail.

## How do teams typically use AI -- fully automated or as a pre-filter?

### Takeaway
The standard practice is AI-assisted identification where AI provides suggestions that humans confirm, not fully automated classification. The typical pipeline is: detect animals (MegaDetector) -> filter blanks -> classify species (AI suggestion) -> human review of low-confidence predictions.

### Cited Findings
- MegaDetector is described as a tool to help "accelerate image review" rather than replace it. The guide recommends a test batch before trusting results on new data. — [MegaDetector User Guide](https://github.com/agentmorris/MegaDetector/blob/main/megadetector.md)
- Wildlife Insights outputs predictions at the lowest taxonomic level it is confident about and can mark images as unknown, implying a human review step for uncertain images. — [Wildlife Insights About AI](https://www.wildlifeinsights.org/about-wildlife-insights-ai)
- Platforms like TrapTagger, WildTrax, and Animl all integrate MegaDetector as part of human-in-the-loop workflows. — [MegaDetector User Guide](https://github.com/agentmorris/MegaDetector/blob/main/megadetector.md)

### Inferences
- **Typical workflow:** (1) Run MegaDetector to detect animals and filter blanks, (2) Run species classifier on detections, (3) Auto-accept high-confidence predictions, (4) Queue medium/low-confidence predictions for human review, (5) Flag completely unknown images for expert review.
- **Confidence thresholds** are project-specific. Teams typically set thresholds based on acceptable error rates for their research questions.
- **For SnapWild:** Implementing a confidence-based triage system would be the most practical approach. Show AI suggestions with confidence bars, let users accept/reject/modify, and track which suggestions were accepted to measure real-world accuracy.

### Gaps
- No quantitative data found on what percentage of images typically require human review in production workflows.

## Computational and bandwidth requirements

### Takeaway
Server-side processing requires a GPU for reasonable throughput; client-side browser inference is feasible only for small, lightweight models. Bandwidth is the main constraint for remote field teams uploading images for cloud-based AI processing.

### Cited Findings
- MegaDetector on RTX 4090: ~17.6 images/second; laptop CPU: ~30,000-50,000 images/day. — [MegaDetector User Guide](https://github.com/agentmorris/MegaDetector/blob/main/megadetector.md)
- ONNX Runtime Web supports WebAssembly backend for CPU inference in browsers, with optimization options including ORT format conversion for smaller model size. — [ONNX Runtime Web Tutorials](https://onnxruntime.ai/docs/tutorials/web/)

### Inferences
- **Camera trap image sizes:** Typically 2-5 MB per JPEG. A deployment of 10,000 images = 20-50 GB of data to upload for cloud processing.
- **Client-side model sizes:** A MobileNet-based classifier is ~15-25 MB. A full MegaDetector (YOLOv5) would be 50-200 MB — too large for practical browser download on slow connections.
- **For remote teams with limited bandwidth:** Pre-processing locally (on a laptop with MegaDetector via AddaxAI) before uploading only animal-containing images would dramatically reduce data transfer. Alternatively, a very lightweight browser model for blank detection only (~5-15 MB) could work.
- **Google Apps Script constraints:** 6-minute execution limit, URL Fetch payload limit of 50 MB per call, 100 MB total per execution. This limits batch processing via Apps Script; a Cloud Function or Cloud Run service would be more suitable for AI inference.
- **Recommended architecture for SnapWild:** Images uploaded to Google Drive -> Cloud Function triggered -> runs MegaDetector + species classifier -> writes results back to Google Sheets. Cost: ~$0.01-0.05 per image on a GPU Cloud Function, or free tier for small volumes on CPU (slower).

### Gaps
- No benchmarks found for running any camera trap model in TensorFlow.js or ONNX Runtime Web specifically.
- Google Cloud Function cold start times and GPU availability for inference not confirmed.
