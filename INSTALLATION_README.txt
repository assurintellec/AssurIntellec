ASSURINTELLEC — RESIDENT FORMULA ANIMATED FOOTER UPDATE

Merge-only update for the previously supplied AssurIntellec SEO + Official RF Logo version.

1. In GitHub Desktop select AssurIntellec, main. Fetch origin and Pull origin if available, to retain your published Decap Turbo changes.
2. Extract this ZIP in a separate folder. Copy its assets folder, videos folder, and seo-engine.mjs into your existing repository root. Merge the folders and replace the three code files when asked. Do NOT delete any other media or settings files. Do not copy the ZIP itself into the repository.
3. Review changes in GitHub Desktop: assets/site.js, assets/site.css, seo-engine.mjs, and videos/resident-formula-footer-animation.mp4.
4. Commit to main and Push origin; confirm successful Cloudflare deployment.
5. Open https://www.assurintellec.in/ in incognito, scroll down to Our associated brand. The forest-background animation should play silently and loop when visible. Click the video or linked text to open https://www.residentformula.com/ in a new tab. Test the separate Pause/Play animation button. Repeat on a service page and mobile.
6. If playback is unavailable, the existing static logo remains visible. Reduced-motion preferences suppress autoplay and display the logo. The video pauses when the footer is outside the viewport or the tab is hidden.

No content/site.json, content/services.json, admin/config.yml, sitemap.xml or robots.txt is replaced. The Decap brand visibility, logo fallback, link, name and description remain editable as before. The new animation file is fixed in this patch; its source is not an added Decap field. Static server-rendered footer retains the original image and link for crawlers and no-JavaScript visitors. Cache version of shared site.js/site.css is updated by the SEO Worker for public routes.

Original video image stream copied without re-encoding, no crop or watermark change. Audio removed; MP4 optimized for progressive loading. Existing SEO regression tests 4/4 passed; JS syntax checks passed. Browser playback could not be verified in the test environment (browser navigation was blocked); verify live after deployment. Existing repository modifications newer than the supplied files are not available here; review changes before replacing code.
