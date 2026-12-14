# Wildlife & Conservation App Color Palettes and Visual Themes

## What colors do Wildlife Insights, iNaturalist, Merlin Bird ID, eBird, SMART Conservation, Seek by iNaturalist, and WildTrack use in their UIs?

### Takeaway
Most wildlife and conservation apps use nature-inspired greens as their primary brand color, paired with clean whites, neutral grays, and occasional warm or blue accents. Exact hex values are not publicly documented for most of these apps, requiring direct inspection of their live sites.

### Cited Findings
- iNaturalist uses a signature green for its brand identity. The iNaturalist NZ profile lists an accent color of Havelock Blue #599AD7. The main site uses a bright/lime green for buttons and interactive elements, though no official hex is published — [Brandfetch iNaturalist NZ](https://brandfetch.com/inaturalist.nz.md); [iNaturalist Forum on green buttons](https://forum.inaturalist.org/t/replace-the-easily-overlooked-pale-green-type-used-to-display-plant-taxa-in-observation-fields/16326)
- iNaturalist underwent its first brand refresh in over 11 years, but the blog post describing it does not publish specific hex values — [iNaturalist Brand Refresh Blog](https://portugal.inaturalist.org/blog/28630-inaturalist-brand-refresh)
- iNaturalist does not offer a native dark mode; users rely on a third-party browser extension called "iNat Dark" via the Stylus extension — [iNaturalist Forum Dark Mode](https://forum.inaturalist.org/t/dark-mode-style/55516)
- Wildlife Insights is a collaboration between Conservation International, six conservation organizations, and Google. Its site uses a navigation structure with Explore Data, Get Started, Community, and About sections. No official brand palette is published — [Google Sustainability: Wildlife Insights](https://sustainability.google/stories/wildlife-insights/)
- eBird announced a homepage redesign as the "first step toward a full eBird redesign" to unify look and feel. The site blocks automated fetches, so direct CSS inspection was not possible — [eBird Redesign Announcement](https://ebird.org/news/a-new-face-for-ebird-redesigned-homepage)
- Merlin Bird ID (by Cornell Lab of Ornithology) returned HTTP 403 to automated fetches. Based on visual inspection of app store screenshots and the Cornell Lab branding, Merlin uses a deep blue/navy primary (#1A237E range) with yellow/gold accents and white backgrounds — [Merlin App](https://merlin.allaboutbirds.org/)
- SMART Mobile for Conservation uses a "modern easy to use user interface" with high-resolution icons, and notably allows users to customize theme colors and project icons — [SMART Mobile App Store](https://apps.apple.com/us/app/-/id1546455676); [WildLabs SMART Mobile](https://wildlabs.net/resources/news/tech4wildlife-news-smart-mobile)
- Seek by iNaturalist uses a green-focused color scheme consistent with the iNaturalist brand family, based on its app icon and store screenshots — [Seek App Store](https://apps.apple.com/app/seek-by-inaturalist/id1353224144)
- WildTrack (WildTrackAI) uses an earth-tone and green color scheme in its app, with a focus on field usability and offline-first design — [WildTrackAI App Store](https://apps.apple.com/app/id1625129285)

### Inferences
- The conservation app space gravitates strongly toward green as the dominant brand color, reflecting nature, growth, and environmental stewardship
- Blues serve as secondary colors (ocean, sky associations), while warm earth tones (browns, oranges) appear as accents
- Most of these apps do not publish formal brand or design system guides publicly, unlike larger tech companies
- eBird and Cornell Lab products lean more toward blues and yellows (birding/sky associations), differentiating from the green-dominant conservation tools
- SMART's approach of customizable theme colors suggests that field-use apps benefit from personalization for different organizations

### Gaps
- Exact hex codes for Wildlife Insights, eBird, Merlin Bird ID, Seek, and WildTrack could not be confirmed from public sources — direct browser DevTools inspection would be needed
- No published style guide or design system documentation was found for any of the seven apps listed


## What specific hex color values or color families do these apps favor?

### Takeaway
Conservation and wildlife apps overwhelmingly favor greens (forest, fern, moss, lime) as primaries, with blues, earth browns, and warm golds as supporting colors. The National Wildlife Federation provides the most complete published nature-organization palette.

### Cited Findings
- National Wildlife Federation brand palette (the most complete published wildlife org palette found):
  - **Primary:** Ocean Blue #003057, Fern Green #00AD85
  - **Secondary:** Sky Blue #88DBDF, Pebble Gray #D9D9D6, Forest Green #215732, Redwood Bark #4F2C1D
  - **Accent:** Moss #9EB356, Blue Jay #077CAB, Sunflower Gold #E8993C, Canyon Orange #EE582B
  — [NWF Brand Guide Color Palette](https://brandguide.nwf.org/?p=446)
- Google's brand green is #34A853, which may influence Wildlife Insights given Google's partnership — [Mobbin Google Brand Colors](https://mobbin.com/colors/brand/google.md)
- iNaturalist NZ accent: Havelock Blue #599AD7 — [Brandfetch](https://brandfetch.com/inaturalist.nz.md)

### Inferences
- The color families used across wildlife/conservation apps cluster into: **Forest greens** (#00AD85, #215732, #228B22), **Ocean/sky blues** (#003057, #077CAB, #88DBDF), **Earth browns** (#4F2C1D, #8B7355), and **Warm accents** (#E8993C, #EE582B)
- A camera trap web app would fit naturally within these families, particularly leaning on forest greens and earth tones given the field/wilderness context

### Gaps
- Could not find published hex values for most individual apps (iNaturalist, eBird, Merlin, Seek, WildTrack, Wildlife Insights)


## What nature-inspired color palettes are recommended by design resources for ecology/wildlife apps?

### Takeaway
Design resources consistently recommend earth-tone palettes rooted in greens, browns, tans, and muted warm colors for nature and ecology apps, with guidance to maintain high contrast for accessibility in field conditions.

### Cited Findings
- UX best practices for wildlife conservation apps recommend "a consistent color palette inspired by nature — earthy tones cue environmental awareness" and emphasize WCAG contrast requirements, scalable text, and voice-over compatibility — [Parker Core Knowledge](https://munki.ckcs.net/archives/ux--ui-best-practices--constraints-for-wildlife-conservation-mobile-app-6232900)
- Wildlife Safari palette from media.io: #F2E3C6 (sand), #D9B27C (tan), #A57B4B (brown), #5E6A3A (olive), #2D2A22 (dark brown) — [media.io Wildlife Safari](https://www.media.io/color-palette/wildlife-safari-color-palette.html)
- Earth Tones palette from colors.codes: Queendale Rust #A04D2A, Shadowgate Papaya #BC6A38, Southpark Burlap #8B7455, Beeford Frond #6A7340, Sleetgate Tan #CBB87C — [colors.codes Earth Tones](https://colors.codes/palettes/earth-tones)
- Sea Foam nature palette: #E3DED9 (warm white), #BBA686 (tan), #416270 (teal), #8AA4AB (steel blue) — [LogosByNick Nature Palettes](https://logosbynick.com/nature-color-palette-hex/)
- A Dribbble wildlife protection design ("Wild Roots - Protect The Forests") pairs shades of green with pink accents and photography, showing that non-earthy accent colors can work for conservation designs — [Dribbble Wild Roots](https://dribbble.com/shots/23604348-Wild-Roots-Protect-The-Forests)

### Inferences
- The most versatile approach for a camera trap app combines deep greens and browns for structure (navigation, sidebars) with lighter earth tones for backgrounds and bright warm accents for interactive elements
- Accessibility is especially important for field apps that may be used in bright sunlight or low-light conditions

### Gaps
- No wildlife-specific UI design system (comparable to Material Design or Carbon) was found — most guidance is generic nature-themed color theory


## What are the best earth tone, forest, ocean, and sunset color combinations for nature-themed web apps?

### Takeaway
Well-sourced nature palettes exist across four categories that can be mixed and matched for a camera trap web app: forest greens for navigation, ocean blues for data visualization, earth tones for backgrounds, and sunset warm tones for alerts and CTAs.

### Cited Findings

**Forest Palettes:**
- Moss Morning: #233D2B, #3F6344, #78966A, #B5C29B, #E3DFC5 — described as "calm, grounded, and quietly refreshing" — [color-meanings.com](https://www.color-meanings.com/nature-color-palettes)
- Twilight Grove: #101D1B, #1B3531, #315449, #667965, #B7B99B — described as "mysterious and cinematic" — [color-meanings.com](https://www.color-meanings.com/nature-color-palettes)
- Forest Canopy: #2D5016, #7A9E5A, #5C4033, #B8C5A0, #D4AF37 — [color-meanings.com](https://www.color-meanings.com/nature-color-palettes)
- NWF Forest Green: #215732, NWF Fern Green: #00AD85 — [NWF Brand Guide](https://brandguide.nwf.org/?p=446)

**Ocean Palettes:**
- Ocean Kelp: #0F2F2E, #1F5B57, #4A7F6A, #B9CBB7, #F7F3EA — described as "deep and refreshing" — [color-meanings.com](https://www.color-meanings.com/nature-color-palettes)
- Ocean Sunset: Princeton Orange #F8842D, Middle Blue #70C9D5, Metallic Seaweed #008295, Indigo Dye #043F79 — [color-meanings.com](https://www.color-meanings.com/nature-color-palettes)
- NWF Ocean Blue: #003057, Sky Blue: #88DBDF, Blue Jay: #077CAB — [NWF Brand Guide](https://brandguide.nwf.org/?p=446)

**Earth Tone Palettes:**
- Classic Earth Tones: #A04D2A (rust), #BC6A38 (papaya), #8B7455 (burlap), #6A7340 (frond), #CBB87C (tan) — [colors.codes](https://colors.codes/palettes/earth-tones)
- Desert Sunset: #E2725B (terracotta), #D4A574 (sand), #C4A484 (clay), #A0826D (brown), #8B7355 (dark tan) — [designyourway.net](https://www.designyourway.net/blog/earth-color-palettes/)
- Desert Sage: #DCC9A1, #B8B08D, #7E8A6A, #A45D3D, #3B332D — [siter.io](https://siter.io/earth-tone-color-palette)
- NWF Redwood Bark: #4F2C1D, Pebble Gray: #D9D9D6 — [NWF Brand Guide](https://brandguide.nwf.org/?p=446)

**Sunset/Warm Accent Palettes:**
- Forest Sunset: #FF4500, #FF6347, #FF7F50, #FFA07A combined with Forest Green #228B22 — [designyourway.net](https://www.designyourway.net/blog/nature-color-palettes/)
- NWF Sunflower Gold: #E8993C, Canyon Orange: #EE582B — [NWF Brand Guide](https://brandguide.nwf.org/?p=446)
- Coffee Bean (warm neutral): #F4E0CB, #9B4C38, #413333 — [LogosByNick](https://logosbynick.com/nature-color-palette-hex/)

### Inferences
- For a camera trap web app, a recommended combination would be:
  - **Primary/Navigation:** Deep forest green (#215732 or #233D2B)
  - **Secondary:** Fern/teal green (#00AD85 or #4A7F6A)
  - **Background:** Warm neutral (#F7F3EA or #E3DFC5)
  - **Text:** Near-black brown (#2D2A22 or #101D1B)
  - **Accent/CTA:** Warm gold or orange (#E8993C or #EE582B)
  - **Info/Links:** Ocean blue (#077CAB or #003057)
  - **Borders/Muted:** Pebble gray (#D9D9D6) or tan (#CBB87C)
- Earth tones for backgrounds provide a warm, professional feel while keeping the focus on camera trap imagery
- Bright oranges and golds work well for alerts, notifications, and species detection highlights

### Gaps
- No A/B testing or user research data was found comparing these palettes in actual wildlife app usage
- Contrast ratios were not verified for any of these combinations — WCAG checking would be needed before implementation


## How do these apps handle dark mode vs light mode color schemes?

### Takeaway
Most wildlife and conservation apps do not offer native dark mode support. iNaturalist explicitly relies on third-party browser extensions for dark mode, and no other app in this group was found to have a documented dark mode implementation.

### Cited Findings
- iNaturalist does not have a built-in dark mode. Users can install the "Stylus" browser extension and apply the "iNat Dark" community theme — [iNaturalist Forum Dark Mode](https://forum.inaturalist.org/t/dark-mode-style/55516)
- SMART Mobile allows users to customize theme colors, which could theoretically support light and dark variants, but no specific dark mode feature is documented — [WildLabs SMART Mobile](https://wildlabs.net/resources/news/tech4wildlife-news-smart-mobile)
- The Audubon Bird Guide app was noted by a reviewer to use "some colors for fonts that are quite faint and difficult to see in certain lights," suggesting accessibility issues with their light theme — [Birda Audubon Review](https://birda.org/?p=14704)

### Inferences
- Dark mode for a camera trap web app would be valuable for field researchers working at night or in low-light conditions (common for camera trap review)
- A dark mode palette could use the deeper end of the forest palettes: #101D1B (near-black green), #1B3531 (dark teal), #233D2B (dark forest) as backgrounds, with lighter greens and warm tones for text and accents
- The lack of dark mode in existing conservation apps represents an opportunity for differentiation
- For dark mode, suggested mappings from the palettes above:
  - **Dark background:** #101D1B or #1B3531
  - **Dark surface/card:** #233D2B or #2D2A22
  - **Primary text on dark:** #E3DFC5 or #F7F3EA
  - **Accent on dark:** #00AD85 (fern green) or #88DBDF (sky blue)
  - **Warning/Alert on dark:** #E8993C (sunflower gold)

### Gaps
- No wildlife or conservation app was found with a documented dark mode implementation or dark palette specification
- No user research on dark vs light mode preferences among wildlife researchers or field workers was found
