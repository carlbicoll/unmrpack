# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Minecraft players and server owners who have a Modrinth `.mrpack` file and need a normal ZIP
they can install by hand. They often use a desktop browser, may be on a phone, and want a clear
answer about what was downloaded and what was skipped.

## Product Purpose

unmrpack turns a `.mrpack` modpack into a standard ZIP in the browser. It reads the manifest,
downloads each listed mod, checks the SHA-512 and SHA-1 hashes, copies the overrides, writes
install notes, and builds the ZIP on the device. No pack is uploaded.

## Capabilities and Constraints

- Client and server layouts, with an option to include or skip optional files.
- Downloads must be HTTPS and are checked against both hashes before they enter the ZIP.
- Failed downloads do not stop the build. They are listed on the page and in
  `FAILED_DOWNLOADS.txt` inside the ZIP.
- Some hosts block browser requests with CORS. Those files go in the failed list.
- Large packs need enough free browser memory because the ZIP is built in memory.
- The app is plain HTML, CSS, and JavaScript with no build step. JSZip is bundled locally.
- The live site is <https://unmrpack.vercel.app>.

## Brand Commitments

Quiet, practical, and plain-spoken. Copy explains what the tool does and what it cannot do. It
does not promise that every download will work, and it does not pretend to install Java,
Minecraft, a loader, or a launcher.

## Evidence on Hand

- `README.md` covers use, limits, tests, and deployment.
- `test/converter.test.js` covers manifest parsing, filtering, hashes, overrides, failures, and
  cancellation.
- `DESIGN.md` records the visual system that the code uses.
