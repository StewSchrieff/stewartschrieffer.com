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

## To do

- Cloudflare: move DNS for the domain from Route 53 to Cloudflare, `wrangler deploy`
- Email: `hi@stewartschrieffer.com` via Cloudflare Email Routing (forward to personal inbox)
- `/mcp`: read-only MCP server (Worker) serving the resume; the MCP scene already shows its command
- Resume PDF generated at build time
