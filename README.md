# OptiCrowd website

This branch contains the public project homepage, not the attendee or organiser apps.

```sh
npm ci
npm run dev
npm run build
```

The production build is committed in `docs/` for GitHub Pages. After a source edit, regenerate it with `npm run build` and commit the updated output. GitHub Pages source: **website /docs**. The relative Vite base works at the repository subpath.

The landing page uses the free React Bits **Spotlight Card** and **Gradient Text** components, installed from [the React Bits registry](https://reactbits.dev/). See the upstream notice in `THIRD-PARTY-NOTICE.txt`.

Requires Node 22.18+ (Node 24 recommended). A clean checkout fetches the pinned React Bits components from their original registry before dev/build. The homepage build includes them as part of the app; their standalone source is not checked in.
