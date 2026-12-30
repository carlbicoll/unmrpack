# unmrpack

A small browser tool that turns a Modrinth `.mrpack` modpack into a normal ZIP.

Live site: <https://unmrpack.vercel.app>

An `.mrpack` file only holds a manifest and overrides. It does not hold the mods. This tool:

1. Reads `modrinth.index.json` from the pack.
2. Downloads each listed file from its download URLs.
3. Checks each file against its SHA-512 and SHA-1 hashes.
4. Copies `overrides/` and then `client-overrides/` or `server-overrides/`.
5. Adds `README-INSTALL.txt` with install steps and pack versions.
6. Saves a standard `.zip` with all real files at the root.

If a file cannot be downloaded, the ZIP is still built. The missing files are listed on the page and in `FAILED_DOWNLOADS.txt` inside the ZIP.

## Run

```bash
npm install
npm start
```

Open <http://localhost:5173>. Set `PORT` to use another port.

You can also open `index.html` directly, but `localhost` is recommended so browser downloads and hash checks work as expected.

No build step is needed. The page uses plain HTML, CSS, and JavaScript. JSZip is loaded from `vendor/jszip.min.js`.

## Deploy

The project is a static site on Vercel. The live site is <https://unmrpack.vercel.app>. No build step is needed. `vercel.json` serves the files from the project root, and `.vercelignore` keeps tests and local files out of the deployment.

This folder is linked to the Vercel project `unmrpack`. To publish an update:

```bash
npx vercel@latest deploy --prod
```

Run `npx vercel@latest login` first if the CLI is not signed in.

## Use

1. Drop a `.mrpack` file on the page, or choose one.
2. Review the pack name, game version, loader, and file counts.
3. Pick **Client** or **Server**. Leave **Include optional files** on to add optional files.
4. Click **Convert to ZIP**. Keep the tab open while files download.
5. The ZIP downloads when the build finishes. If the browser blocks it, click **Download ZIP**.

The ZIP is a regular manual-install file pack. It does not install Java, Minecraft, a mod loader, or a launcher.

## Design checks

The page follows the Impeccable rules: a light single-accent design, 4.5:1 text contrast, no
nested cards, and motion with a reduced-motion fallback.

Check the source files:

```bash
npm run check:design
```

Check the rendered page (start `npm start` first):

```bash
npx impeccable detect http://localhost:5173/
```

`npm run check:design` calls the Impeccable tool through `npx`. The first run downloads it.
`DESIGN.md` records the tokens and rules that the design-system checks compare against.
`PRODUCT.md` records what the product does and for whom.

## Limits

- Everything runs in the browser. The pack is not uploaded, and mod files download from the hosts listed in the manifest.
- Some hosts block browser requests with CORS. Those files go in `FAILED_DOWNLOADS.txt`; download them manually from the URLs in that report.
- Large packs need enough free browser memory because the ZIP is built in memory.
- Only HTTPS download URLs are used.
- Unsafe manifest paths such as `../file.jar` are rejected.
- Files marked `unsupported` for the selected side are skipped. Files marked `optional` follow the optional toggle.
- `overrides/` is applied first, then the selected side's overrides folder. Overrides replace files with the same path.

## Test

```bash
npm test
```

The tests cover manifest parsing, side and optional filtering, hash checks, mirror fallback, override order, unsafe paths, failed downloads, and cancellation.

## Files

- `index.html` holds the page markup.
- `styles.css` holds the design tokens, layout, and animations.
- `app.js` holds the UI logic and panel transitions.
- `converter.js` holds the `.mrpack` reading and ZIP building.
- `DESIGN.md` holds the design tokens and rules.
- `PRODUCT.md` holds the product facts.
