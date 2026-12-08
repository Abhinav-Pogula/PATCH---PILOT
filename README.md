# PatchPilot
PatchPilot lets contributors inspect a public GitHub repository, explore its files, and read issue discussions. Five bundled practice repositories include a bug report, source, and tests.

## Deploy the repository explorer

Check out the whole repository so the build can read both `frontend/` and `toy-repos/`. From the repository root, use Node 22.12 or later and run

```sh
npm --prefix frontend ci
npm --prefix frontend run build
```

Publish the contents of `frontend/dist/` to a static web host. Serve the four HTML files directly so workspace and architecture links can be bookmarked. Fonts, illustrations, and practice files ship in the build. Live repositories use GitHub's public API and share its anonymous request limit.

To preview the build locally, run `npm --prefix frontend run preview`. The separate experimental Python agent backend requires additional services and credentials. The static explorer runs independently.
