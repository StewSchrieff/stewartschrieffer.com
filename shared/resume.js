// Resume renderers shared by the static build (scripts/build.mjs) and the MCP Worker (worker/index.js),
// so the site and the MCP server always say the same thing.

export function resumeMd(r) {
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

// Every bullet with its context, for keyword search.
export function resumeEntries(r) {
  const out = [];
  for (const job of r.experience) {
    for (const team of job.teams) {
      for (const text of team.bullets) out.push({ company: job.company, title: job.title, dates: job.dates, team: team.name, text });
    }
  }
  return out;
}
