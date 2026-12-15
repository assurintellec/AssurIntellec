ASSURINTELLEC — FINAL RESIDENT FORMULA SOFT-EDGE CONTINUOUS FOOTER ANIMATION

Merge-only update for the previously supplied animated footer package.

1. In GitHub Desktop select AssurIntellec, main. Fetch origin and Pull origin if available. Review any local changes first.
2. Extract this ZIP separately. Copy assets/, videos/ and seo-engine.mjs into the existing repository root. Merge folders and replace matching files. Do not delete existing assets or copy the ZIP itself into the repository.
3. Review changes in GitHub Desktop, commit to main, Push origin and confirm successful Cloudflare deployment.
4. Open https://www.assurintellec.in/ in an incognito window. Scroll to the associated brand footer. The video should play silently in a continuous loop, without a pause/play button or hard border. Its four edges fade to the actual footer background. Click the video or link to visit Resident Formula in a new tab. Repeat on mobile.

Playback begins automatically when the footer is rendered, rather than waiting for scrolling. The code no longer pauses video when it leaves the viewport or when the tab is hidden. Browsers may still suspend video to conserve power or enforce autoplay policies. Reduced-motion settings and failed autoplay retain the static logo. Removing the on-page pause button may affect compliance with WCAG 2.2.2 for continuously moving content; this package does not claim accessibility conformance.

The previous silent MP4 is retained unchanged. The feather effect is CSS-based, with no cropping or re-encoding. No CMS JSON, admin/config.yml, sitemap.xml or robots.txt files are replaced. Existing logo fallback, brand visibility, link and description settings remain editable. The server-rendered static footer and SEO functionality are retained. Shared asset cache version bumped to 20261215-rf-soft-loop.

Validation: JavaScript syntax checks passed, all four SEO regression tests passed, and mocked DOM tests passed for playback initialization, link, no pause control, reduced motion, and fallback. Actual browser playback and visual appearance could not be tested because local browser navigation was blocked. Verify on the deployed website. If you have edited the same code files since the previous animated footer package, merge those edits before replacing them.
