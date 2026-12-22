# AssurIntellec animated logo

## Install

Use the small patch if the animated logo is already installed. Otherwise use the complete animation update. Both remove the visible Skip button. The introduction closes automatically and Escape remains available to keyboard users.

1. Keep a backup of your deployed repository. Extract the update and merge its contents into the existing repository root, alongside the current homepage. Keep the directory structure. Leave all other images and videos in place, including the previous footer animations.
2. The small patch keeps your current content settings. If you are installing the complete animation update and edited the site in Decap after creating the uploaded ZIP, keep your newer settings. Merge the three new objects named `logo_animation`, `preloader` and `homepage_logo` into the current `content/site.json`. Preserve newer edits to other files as well.
3. Commit to the branch connected to your deployment. After deployment, open the homepage in a new private tab. Test the automatic transition from the intro to the hero film, and the clickable top-left logo. Verify the navigation menu on your phone.

## Adjust in Decap Turbo

Open [the admin area](https://www.assurintellec.in/admin/) and choose **Site Settings → Complete Website Settings**. The three panels appear above Footer Logo Edge Softness.

| Panel | Edge Softness | Logo Zoom |
| --- | ---: | ---: |
| Animated Logo Preloader | 70 | 100% |
| Homepage Animated Logo | 65 | 110% |

- Edge Softness runs from 0 to 100. Zero gives a sharp border. A higher number blends a wider area on each edge while keeping the centre sharp.
- Logo Zoom runs from 50% to 160%. Smaller numbers show a smaller logo. Larger values crop the outer parts of the film. Check the tagline after increasing zoom.
- The introduction plays for up to 10 seconds on a visitor’s first page in a tab. Adjust **Intro Duration in Seconds** to shorten it. Set 0 to leave as soon as the website is ready. Turn off **Play Once per Browser Tab** to repeat the intro on every page load.
- **AssurIntellec Animation Media** sets the shared movie and still picture. Use a 16 by 9 video in MP4 format and choose a matching still when replacing it. The warm background matches the supplied clip.
- Use **Enable Homepage Animated Logo** to return to the previous homepage header when switched off. Other pages retain their existing header. The footer settings remain independent.

Save and publish the changes. If the admin page was already open, refresh it to see the controls. Test the introduction in a new private window after publication.

The site uses the original 240 video frames without audio. The header opens on the completed logo, then loops the animation. If reduced motion is enabled, the intro is skipped and the header displays a still. A blocked video will not prevent visitors from entering the website.

