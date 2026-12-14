// Cloudflare Worker: serves /mcp, a read-only MCP server over the resume; everything else is the static site.
// Implements MCP's Streamable HTTP transport statelessly: each POST carries one JSON-RPC message (or a
// batch) and gets a plain JSON response, no sessions or SSE needed. No auth: it only exposes public data.
import resume from '../content/resume.json';
import { resumeMd, resumeEntries } from '../shared/resume.js';

const SITE = 'https://stewartschrieffer.com';
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];   // newest first
const SERVER = { name: 'stewartschrieffer', title: 'Stewart Schrieffer', version: '1.0.0', websiteUrl: SITE };
const INSTRUCTIONS = `Read-only information about ${resume.name}, a software engineer in ${resume.location}. ` +
  'Use get_resume for the full resume, search_experience to find specific work, and get_contact to get in touch.';

const MARKDOWN = resumeMd(resume);
const ENTRIES = resumeEntries(resume);
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const TOOLS = [
  {
    name: 'get_resume',
    title: 'Get resume',
    description: `${resume.name}'s full resume as Markdown: experience, education and skills.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ_ONLY,
    run: () => text(MARKDOWN),
  },
  {
    name: 'search_experience',
    title: 'Search experience',
    description: `Search ${resume.name}'s work history for a topic, technology or skill (e.g. "kafka", "mentoring", "MCP"). ` +
      'Returns the matching resume bullets with company, team and dates.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Words to look for; results match any of them, best matches first.' } },
      required: ['query'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
    run: ({ query }) => {
      // crude stemming so "mentoring" finds "Mentored" and "pipelines" finds "pipeline"
      const stem = (w) => (w.length > 5 ? w.replace(/(ing|ed|es|er|s)$/, '') : w);
      const words = String(query || '').toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 1).map(stem);
      if (!words.length) return text('Give one or more words to search for.', true);
      const scored = ENTRIES.map((e) => {
        const hay = `${e.text} ${e.team || ''} ${e.company} ${e.title}`.toLowerCase();
        return { e, score: words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0) };
      }).filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
      const skills = resume.skills.flatMap((s) => s.items).filter((i) => words.some((w) => i.toLowerCase().includes(w)));
      if (!scored.length && !skills.length) return text(`No experience matching "${query}". Try get_resume for everything.`);
      const lines = scored.map(({ e }) => `- ${e.text}\n  (${e.title}, ${e.company}${e.team ? `, ${e.team}` : ''}, ${e.dates})`);
      if (skills.length) lines.push(`\nListed skills matching: ${skills.join(', ')}`);
      return text(lines.join('\n'));
    },
  },
  {
    name: 'get_contact',
    title: 'Get contact info',
    description: `How to contact ${resume.name}: email and public profiles.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ_ONLY,
    run: () => text([`Email: ${resume.email}`, `Location: ${resume.location}`, ...resume.links.map((l) => l.url), `Website: ${SITE}`].join('\n')),
  },
];

const RESOURCES = [
  { uri: `${SITE}/resume.md`, name: 'resume', title: 'Resume (Markdown)', mimeType: 'text/markdown', body: () => MARKDOWN },
  { uri: `${SITE}/resume.json`, name: 'resume-json', title: 'Resume (JSON)', mimeType: 'application/json', body: () => JSON.stringify(resume, null, 2) },
];

function text(s, isError = false) {
  return { content: [{ type: 'text', text: s }], ...(isError ? { isError: true } : {}) };
}

class RpcError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function handle(msg) {
  const { method, params = {} } = msg;
  switch (method) {
    case 'initialize': {
      const asked = params.protocolVersion;
      return {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
        serverInfo: SERVER,
        instructions: INSTRUCTIONS,
      };
    }
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS.map(({ run, ...t }) => t) };
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) throw new RpcError(-32602, `Unknown tool: ${params.name}`);
      return tool.run(params.arguments || {});
    }
    case 'resources/list':
      return { resources: RESOURCES.map(({ body, ...r }) => r) };
    case 'resources/read': {
      const r = RESOURCES.find((x) => x.uri === params.uri);
      if (!r) throw new RpcError(-32002, `Resource not found: ${params.uri}`);
      return { contents: [{ uri: r.uri, mimeType: r.mimeType, text: r.body() }] };
    }
    case 'prompts/list':
      return { prompts: [] };
    default:
      throw new RpcError(-32601, `Method not found: ${method}`);
  }
}

function respond(msg) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    // a response or malformed message; responses from the client need no reply
    return msg && typeof msg === 'object' && ('result' in msg || 'error' in msg) ? null : { jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid Request' } };
  }
  if (msg.id === undefined) return null;               // notification: acknowledge with 202, no body
  try {
    return { jsonrpc: '2.0', id: msg.id, result: handle(msg) };
  } catch (e) {
    return { jsonrpc: '2.0', id: msg.id, error: { code: e.code || -32603, message: e.message || 'Internal error' } };
  }
}

// One log line per MCP call (Workers Logs): what was asked for and by which app. No IP addresses.
const clip = (v, n = 200) => (typeof v === 'string' ? v.slice(0, n) : undefined);
function logCall(msg, request) {
  if (!msg || typeof msg.method !== 'string' || msg.id === undefined) return;   // skip notifications and malformed messages
  const p = msg.params || {};
  const isCall = msg.method === 'tools/call';
  const tool = isCall ? clip(p.name) : undefined;
  const query = isCall ? clip(p.arguments?.query) : undefined;
  console.log({
    message: [clip(msg.method), tool, query && JSON.stringify(query)].filter(Boolean).join(' '),   // shown in the dashboard's list
    event: 'mcp',
    method: clip(msg.method),
    tool,
    query,
    resource: clip(p.uri),
    client: clip(p.clientInfo?.name),                 // only sent with initialize; later calls have just the user agent
    clientVersion: clip(p.clientInfo?.version),
    userAgent: clip(request.headers.get('user-agent')),
  });
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, GET, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, authorization, mcp-protocol-version, mcp-session-id, last-event-id',
  'access-control-expose-headers': 'mcp-session-id, mcp-protocol-version',
  'access-control-max-age': '86400',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS } });

async function mcp(request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  // No server-initiated stream (GET) and no sessions to end (DELETE) in this stateless server.
  if (request.method !== 'POST') {
    return new Response(`This is an MCP server (Streamable HTTP). Connect with:\n  claude mcp add --transport http stewart ${SITE}/mcp\n`,
      { status: 405, headers: { allow: 'POST, OPTIONS', 'content-type': 'text/plain; charset=utf-8', ...CORS } });
  }
  let body;
  try { body = await request.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
  const msgs = Array.isArray(body) ? body : [body];
  for (const m of msgs.slice(0, 20)) logCall(m, request);   // capped so one huge batch can't flood the logs
  const replies = msgs.map(respond).filter(Boolean);
  if (!replies.length) return new Response(null, { status: 202, headers: CORS });
  return json(Array.isArray(body) ? replies : replies[0]);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname.startsWith('www.')) {          // www/mcp only; other www requests hit the dashboard Redirect Rule
      url.hostname = url.hostname.slice(4);
      return Response.redirect(url.toString(), 301);
    }
    const { pathname } = url;
    if (pathname === '/mcp' || pathname === '/mcp/') return mcp(request);
    return env.ASSETS.fetch(request);
  },
};
