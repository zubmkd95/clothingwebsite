# Shikor · শিকড়

A Bengali clothing concept by Shafi Taqi. Follow a red stripe from the loom in Bangladesh to a sketchbook and out onto a rooftop.

![A weaver guiding cloth at a loom, rendered for the Shikor concept](dist/media/start.webp)

The photographs, garments and films are AI-generated illustrations. The people and rooftop story are fictional. The films use short sequences of still poses at 24 fps.

## Open the website

Download the repository ZIP from **Code → Download ZIP**, extract it and open [dist/index.html](dist/index.html) in a browser. Keep the media folder next to it.

Scroll down to guide the shears through the cloth. The page respects reduced motion and offers play and pause controls. Choose **Try the clothes** to browse the two concept tunics and preview a photo on your own device. AI garment generation is off by default.

## Develop locally

Use Node.js 22 or newer. No dependency installation is required.

```sh
node build.mjs
node --test tests/server.test.mjs
node server.mjs
```

Open [the local site](http://127.0.0.1:3000/). The tests use a simulated try-on service.

## Make changes

| File | Purpose |
| --- | --- |
| [brand.json](brand.json) | Name, Bengali spelling, meaning, designer, credits, contact link and sharing metadata |
| [page.html](page.html), [style.css](style.css), [story.js](story.js) | Story, chapter navigation, media and sketchbook |
| [weave.js](weave.js) | Interactive woven background with a static fallback |
| [cut.js](cut.js), [cut.css](cut.css), [shears.svg](shears.svg) | Upward scissor cut, fabric edges and scroll animation |
| [collection.json](collection.json), [room.html](room.html), [room.js](room.js), [room.css](room.css), [router.js](router.js) | Garment choices, photo preview and fitting-room navigation |
| [dist/media](dist/media) | Optimized artwork, posters and silent H.264 films |
| [TRY-ON.md](TRY-ON.md) | Optional server-side virtual try-on and consent flow |

Run `node build.mjs` after editing. The build updates the page title, link previews and website in `dist/`. Keep the media directory when rebuilding.

## Hosting

For static hosting, serve only `dist/`. Set `siteUrl` to the confirmed HTTPS address and rebuild before publishing. The included example address is a placeholder. Supply approved images, captions for any speech, maker credits and a follow link. Keep the AI disclosures while concept imagery is in use.

Static hosting supports local photo previews. To enable image generation, review the server and privacy requirements in the [try-on guide](TRY-ON.md). Keep keys in the hosting provider’s secret store.

