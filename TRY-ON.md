# Virtual fitting room

The fitting room starts with AI generation off. Anyone can browse the sample garments and preview a photograph on their device. Choosing a file only prepares it locally. The separate **Try it on** action sends a photograph after the visitor has checked the consent box and the service is enabled.

## Preview without spending credits

Use Node.js 22 or newer. Open a terminal in the unzipped project folder and run these commands.

```sh
node build.mjs
node tests/server.test.mjs
node server.mjs
```

Open [the local site](http://127.0.0.1:3000/) and choose **Try the clothes**. The test uses a simulated service. It never contacts FASHN. There is no package installation.

## Switch on cloud previews

1. Get a FASHN developer API key and add API credits. Store the key in your hosting provider’s secret settings. Keep it out of the website, source files, version control, screenshots and chat.
2. Use an HTTPS host that runs Node. Give the server the project, including `collection.json` and `dist`. Use `node build.mjs` as the build command and `node server.mjs` as the start command. Let Node serve the site and API at the same domain from the domain root. Keep the project folder private. Static hosting alone supports local previews.
3. Set the variables below in the host’s settings. Restart the service. Open `/api/try-on` on your own domain and confirm it returns `{"enabled":true}`. To turn it off, remove `TRYON_ENABLED` and restart.
4. Start with a low budget. Test one consenting adult’s photo privately on a phone and a computer. Check the neckline, stripes, sleeve width, coverage and colour against the garment photo. AI can alter texture, body shape or pattern. This preview cannot establish garment size or fit.

| Server setting | What to enter |
| --- | --- |
| `FASHN_API_KEY` | Your secret developer key |
| `TRYON_ENABLED` | The exact word `true` to permit cloud processing |
| `PUBLIC_ORIGIN` | Your exact public origin, for example `https://example.com`. Use one canonical hostname. Without this setting only localhost and loopback addresses are accepted. |
| `TRYON_DAILY_LIMIT` | Optional maximum submissions per server process per UTC day. Defaults to 30. Use 0 to disable. |
| `HOST` | Defaults to `127.0.0.1`. On a managed platform that requires an external listener, use `0.0.0.0` behind its HTTPS gateway. |
| `PORT` | Use the port assigned by the host. Defaults to 3000. |

## Add or replace a garment

Place an approved, clear, front-facing photograph of the garment in `dist/media`. A plain background and the entire garment in frame help show the cut. Use a JPEG, PNG or WebP file up to 4 MiB. Choose a simple filename using letters, digits, underscores or hyphens. Update `collection.json` and rebuild, then restart the server. Each object has a unique lowercase ID, a visible name, an image path beginning with `media/` and a category. The supported categories are `auto`, `tops`, `bottoms` and `one-pieces`. Match the actual garment. Review any concept labels, alternative text, and garment descriptions when changing to real photos.

## How a request works

1. The browser converts a selected JPG, PNG or WebP to a smaller JPEG. It sends a JSON request to `POST /api/try-on` with the JPEG data, one approved garment ID and consent.
2. The server validates the origin, consent, limits, catalog entry and photo header. It sends the two images as data to FASHN. The server holds the key, so the browser never needs it.
3. FASHN processes one image in balanced mode. The server checks the job’s status and returns a JPEG directly to the visitor’s tab for comparison or download. No chat model is involved.

The integration uses [FASHN Try-On v1.6](https://docs.fashn.ai/api-reference/tryon-v1-6), a stable legacy model with a fixed cost and two image inputs. FASHN recommends its newer Agent API for new projects. Check model availability and quality before going live. A future change to the provider is isolated in the server’s `predict` function.

[FASHN’s API price list](https://help.fashn.ai/plans-and-pricing/api-pricing) lists one credit per successful v1.6 image at $0.075 per credit, or $7.50 for 100 successful images, before any hosting costs. A job may still complete and incur a charge after the visitor leaves or a connection times out. The server never automatically resubmits a request.

## Privacy and safeguards

- The server processes images in memory. It writes no photos to files or application logs. It does not retain a gallery or provide public links. Downloads are saved by the visitor.
- [FASHN’s retention policy](https://docs.fashn.ai/api-overview/data-retention-privacy) says its temporary base64 input copy is deleted when processing finishes, with a one-day cleanup backstop. FASHN makes the base64 result available for 60 minutes after completion. It retains request records separately, with placeholders for these images. Explain this before asking visitors for consent.
- Before a public launch, publish an accurate privacy notice, review the provider terms and confirm that the host, proxy and analytics systems do not record request or response bodies. Keep the photo form out of session replays. Set an upload limit around 6 MiB for base64 JSON and allow at least 60 seconds for the server response.
- The server allows two simultaneous requests and four submissions per network address per ten minutes. It uses the immediate peer address, so visitors behind one reverse proxy can share a limit. The counters are in memory and reset on restart. Treat them as guardrails. For a public rollout use an HTTPS gateway with bot protection and durable shared spending and per-visitor limits. A browser origin check alone cannot identify a customer. Keep automatic credit top-ups off during testing.
