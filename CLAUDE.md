# Notes for Claude

- Goal: an understated professional site that's a jumping-off point to the resume, for IC
  software engineer roles. Shows AI leverage by example, never by claim. Must stay very fast.
- No frameworks or runtime dependencies. Keep the landing page a single inlined HTML request;
  `npm run build` prints sizes, so watch them.
- The resume's source of truth is `content/resume.json`; `shared/resume.js` renders it for both the build
  and the MCP Worker (`worker/index.js`). Never put the phone number on the site.
- The landing art lives in `src/art.js`. Scene timings are fractions of a 12s loop; every motion
  must be periodic in the loop (or driven by the continuously drifting noise) so it never seams.
- Prototypes live in a separate folder outside this repo. Never copy reference images from
  there into this repo.
- Indeed logo: brand-guidelines question is unresolved; the scene shows the plain word.
