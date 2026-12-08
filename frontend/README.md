# PatchPilot frontend

Run these commands from this directory.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Submit a public GitHub repository URL or an owner/repository pair. The overview, developer workspace, chat review, and architecture pages share the selected repository through the URL, so each page supports bookmarks and refresh.

The landing page lives in `index.html`. Its crowd and paper-plane animation live in `src/hero.js` and `src/App.css`. The four repository views use `src/App.jsx`. GitHub requests live in `src/api.js`. This directory contains the build inputs, illustrations, and fonts and can be handed off on its own.

Chat review opens at `review.html?repo=OWNER/REPO&issue=NUMBER`. It displays the GitHub discussion and keeps a review draft in the current tab. The remaining integration work is listed in [the backend handoff](MD/lacking%20back.md).

Run `npm run lint` and `npm run build` to check the frontend. Run `npm run preview` to serve the production files from `dist`.

The browser reads public GitHub data directly. Repository views require network access and are subject to GitHub's anonymous request limit. Successful responses are reused within the current tab for one minute. Workspace discussions, workflow runs, and pull requests link to GitHub for external actions.
