// Builds the static site into dist/. No dependencies: Node built-ins only.
//   - index.html: inlines src/styles.css and src/art.js (one request for the whole landing page)
//   - resume/index.html, resume.md, resume.json, llms.txt: generated from content/resume.json
//   - copies fonts, favicon, robots.txt
// Prints each page's raw and gzipped size so the performance budget stays visible.
import { readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const dist = join(root, 'dist');
const SITE = 'https://stewartschrieffer.com';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const minifyCss = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{}:;,>])\s*/g, '$1').replace(/;}/g, '}').trim();

async function write(rel, content) {
  const file = join(dist, rel);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
  return { rel, bytes: Buffer.byteLength(content), gz: gzipSync(content).length };
}

function resumeHtml(r) {
  const contact = [esc(r.location), `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>`, ...r.links.map((l) => `<a href="${esc(l.url)}">${esc(l.label)}</a>`)];
  const jobs = r.experience.map((job) => `
    <article class="job">
      <header><h3>${esc(job.title)} <span>· ${esc(job.company)}</span></h3><p class="meta">${esc(job.dates)} · ${esc(job.location)}</p></header>
      ${job.teams.map((team) => `${team.name ? `<h4>${esc(team.name)}</h4>` : ''}
      <ul>${team.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`).join('')}
    </article>`).join('');
  const edu = r.education.map((e) => `
    <article class="job"><header><h3>${esc(e.degree)}</h3><p class="meta">${esc(e.dates)}</p></header><p>${esc(e.school)}. ${esc(e.notes)}</p></article>`).join('');
  const skills = r.skills.map((s) => `<p><span class="label">${esc(s.label)}</span> ${s.items.map(esc).join(', ')}</p>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Resume · ${esc(r.name)}</title>
<meta name="description" content="${esc(r.summary)}">
<meta name="theme-color" content="#050505">
<link rel="canonical" href="${SITE}/resume/">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="text/markdown" href="/resume.md" title="Resume (Markdown)">
<link rel="alternate" type="application/json" href="/resume.json" title="Resume (JSON)">
<link rel="preload" href="/fonts/doto-name.woff2" as="font" type="font/woff2" crossorigin>
<style>${minifyCss(RESUME_CSS)}</style>
</head>
<body>
<main>
  <p class="back"><a href="/">← stewartschrieffer.com</a></p>
  <header class="top">
    <h1>${esc(r.name)}</h1>
    <p class="contact">${contact.join(' · ')}</p>
    <p class="summary">${esc(r.summary)}</p>
  </header>
  <section><h2>Experience</h2>${jobs}</section>
  <section><h2>Education</h2>${edu}</section>
  <section class="skills"><h2>Skills</h2>${skills}</section>
  <footer><a href="/resume.md">resume.md</a> · <a href="/resume.json">resume.json</a> · <button type="button" onclick="print()">print / save as PDF</button></footer>
</main>
</body>
</html>
`;
}

const RESUME_CSS = `
@font-face { font-family: "Doto Name"; src: url(/fonts/doto-name.woff2) format("woff2"); font-weight: 800; font-display: swap; }
:root { --paper: #050505; --ink: #f1eee7; --muted: #8a857c; --core: #7fd3ff; --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace; color-scheme: dark; }
* { box-sizing: border-box; margin: 0; }
body { background: var(--paper); color: var(--ink); font: 15px/1.6 ui-sans-serif, -apple-system, "Segoe UI", system-ui, sans-serif; -webkit-font-smoothing: antialiased; }
main { max-width: 760px; margin: 0 auto; padding: clamp(24px, 6vw, 64px) clamp(20px, 5vw, 40px) 80px; }
a { color: var(--ink); text-decoration: none; border-bottom: 1px solid color-mix(in srgb, var(--ink) 28%, transparent); }
a:hover, a:focus-visible { color: var(--core); border-color: var(--core); outline: none; }
.back { font: 12px var(--mono); margin-bottom: 40px; }
.back a { border: 0; color: var(--muted); }
h1 { font-family: "Doto Name", var(--mono); font-weight: 800; font-size: clamp(30px, 5vw, 44px); line-height: 1.1; }
.contact { font: 12.5px/1.8 var(--mono); color: var(--muted); margin-top: 12px; }
.summary { margin-top: 20px; max-width: 62ch; }
h2 { font: 12px var(--mono); text-transform: lowercase; letter-spacing: 0.08em; color: var(--core); margin: 48px 0 8px; }
h3 { font-size: 16px; font-weight: 600; }
h3 span { font-weight: 400; color: var(--muted); }
h4 { font: 12.5px var(--mono); color: var(--muted); margin: 16px 0 6px; }
.job { margin-top: 20px; }
.job header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; align-items: baseline; }
.meta { font: 12.5px var(--mono); color: var(--muted); }
ul { padding-left: 1.1em; }
li { margin: 5px 0; }
li::marker { color: var(--muted); }
.skills p { margin: 6px 0; }
.label { font: 12.5px var(--mono); color: var(--muted); display: inline-block; min-width: 9em; }
footer { font: 12px var(--mono); color: var(--muted); margin-top: 56px; }
footer a { color: var(--muted); }
footer button { font: inherit; color: inherit; background: none; border: 0; border-bottom: 1px solid currentColor; padding: 0; cursor: pointer; }
@media print {
  :root { --paper: #fff; --ink: #111; --muted: #555; --core: #111; color-scheme: light; }
  body { font-size: 10.5pt; }
  main { padding: 0; max-width: none; }
  .back, footer { display: none; }
  h2 { margin-top: 18pt; }
  a { border: 0; }
  .job { break-inside: avoid; }
}
`;

function resumeMd(r) {
  const lines = [`# ${r.name}`, '', `${r.location} · ${r.email} · ${r.links.map((l) => l.url).join(' · ')}`, '', r.summary, '', '## Experience', ''];
  for (const job of r.experience) {
    lines.push(`### ${job.title}, ${job.company}`, `${job.dates} · ${job.location}`, '');
    for (const team of job.teams) {
      if (team.name) lines.push(`**${team.name}**`, '');
      for (const b of team.bullets) lines.push(`- ${b}`);
      lines.push('');
    }
  }
  lines.push('## Education', '');
  for (const e of r.education) lines.push(`### ${e.degree}`, `${e.school}, ${e.dates}. ${e.notes}`, '');
  lines.push('## Skills', '');
  for (const s of r.skills) lines.push(`- **${s.label}:** ${s.items.join(', ')}`);
  return lines.join('\n') + '\n';
}

function llmsTxt(r) {
  return `# ${r.name}

> ${r.summary}

Personal site of ${r.name}, a software engineer in ${r.location}.

## Resume

- [Resume (Markdown)](${SITE}/resume.md): full resume as Markdown
- [Resume (JSON)](${SITE}/resume.json): structured resume data
- [Resume (HTML)](${SITE}/resume/): human-readable resume

## Contact

- Email: ${r.email}
${r.links.map((l) => `- ${l.url}`).join('\n')}
`;
}

async function build() {
  const t0 = performance.now();
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  const resume = JSON.parse(await readFile(join(root, 'content/resume.json'), 'utf8'));
  const css = minifyCss(await readFile(join(src, 'styles.css'), 'utf8'));
  const js = await readFile(join(src, 'art.js'), 'utf8');
  let html = await readFile(join(src, 'index.html'), 'utf8');
  html = html.replace('/*@inline styles.css*/', () => css).replace('/*@inline art.js*/', () => js);

  const pages = [
    await write('index.html', html),
    await write('resume/index.html', resumeHtml(resume)),
    await write('resume.md', resumeMd(resume)),
    await write('resume.json', JSON.stringify(resume, null, 2) + '\n'),
    await write('llms.txt', llmsTxt(resume)),
    await write('robots.txt', `User-agent: *\nAllow: /\n`),
    await write('404.html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#050505;color:#f1eee7;font:13px/1.6 ui-monospace,"SF Mono",Menlo,monospace}a{color:#7fd3ff}</style></head><body><p>beep boop? nothing here. <a href="/">go home</a></p></body></html>\n`),
  ];
  await cp(join(src, 'fonts'), join(dist, 'fonts'), { recursive: true });
  await cp(join(src, 'favicon.svg'), join(dist, 'favicon.svg'));

  const kb = (n) => (n / 1024).toFixed(1).padStart(6) + ' KB';
  for (const p of pages) console.log(`${p.rel.padEnd(20)}${kb(p.bytes)}  ${kb(p.gz)} gz`);
  console.log(`built in ${Math.round(performance.now() - t0)} ms`);
}

await build();
