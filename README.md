# Finanzas del hogar (web)

Web version of the finanzas-hogar app, for the owner only. It uses the same
Supabase project as the phone app and signs in with the same email and
password.

## Run locally

Create `.env.local` with the Supabase project URL and anon key:

```
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

Then:

```
npm install
npm run dev
npm test
```

## Demo with sample data

```
npm run demo
```

Opens `demo.html`: the whole app with made-up data and no Supabase
(`src/demo/datos.ts`), to review a design change at any width. Nothing
is saved. Add `#salir` to the URL to see the sign-in screen. The demo is
not part of the published build.

## Install as an app

The published site can be installed (Chrome: «Instalar app»; iPhone
Safari: Compartir › «Agregar a inicio»). `public/manifest.webmanifest`
describes it and `public/sw.js` caches only the site's own files, so it
opens without network; Supabase data always comes from the network.

## Budgets per rubro

Set in the «Por rubro» card. The database has no table for them yet, so
they are kept in the browser's localStorage: another browser or the
phone app does not see them.

## Publish

Every push to `main` runs `.github/workflows/publicar.yml`, which tests,
builds and publishes to GitHub Pages. The workflow reads
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the repository
variables. The anon key is public by design; the data is protected by row
level security on the household.
