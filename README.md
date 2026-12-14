# stewartschrieffer.com

Personal site: a generative dot-art landing page and a resume. Plain HTML/CSS/JS with a
dependency-free Node build; hosted on Cloudflare (Workers static assets).

## Commands

```sh
npm run dev      # build + serve on http://localhost:8787, rebuilds on change (refresh to see)
npm run build    # build into dist/ and print page sizes
npm run deploy   # build + `wrangler deploy` (needs Cloudflare login)
```

Open `http://localhost:8787/?dev` for the art's developer controls: scene picker,
`← →` scene, `space` pause, `f` jump to the formed moment, `o` cycle the Defect's orb.

## Layout

- `src/index.html`: landing page; the build inlines `styles.css` and `art.js` into it
- `src/art.js`: the landing art (ring field, scenes/cast, orbs, live speed gauge)
- `content/resume.json`: single source of truth for the resume; generates `/resume/`,
  `/resume.md`, `/resume.json`, `/llms.txt`
- `scripts/build.mjs`, `scripts/dev.mjs`: build and local server
- `src/fonts/`: Doto (SIL OFL 1.1), subset to the letters of the name

## Hosting

- Cloudflare Worker `stewartschrieffer-site`: static assets from `dist/`, plus `worker/index.js`,
  which serves `/mcp`; everything else is static assets, served without running the Worker.
  `www` redirects to the bare domain via a Redirect Rule in the Cloudflare dashboard. Free plan.
- `/mcp`: stateless, read-only MCP server (Streamable HTTP) over `content/resume.json`, with tools
  `get_resume`, `search_experience` and `get_contact`.
  `claude mcp add --transport http stewart https://stewartschrieffer.com/mcp`
  Each call logs its method, tool, search terms and client app (no IPs): Cloudflare dashboard, the
  Worker's Observability tab.
- `npm run dev:worker` runs the Worker locally (port 8788) to test `/mcp`.
- DNS on Cloudflare (domain registered at AWS Route 53). Email Routing forwards `hi@` and a catch-all.

## To do

- Social share image (`og:image`)
- Resume PDF generated at build time
