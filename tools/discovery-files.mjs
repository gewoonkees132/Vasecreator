// What the discovery files are and where each goes in the site's root (slice 4,
// C99). Pure: no file is read or written here; build-discovery.mjs does that,
// and only at the swap.

import { SITE, aiCatalog, llmsTxt, registryEntry, siteUrl, sitemapXml } from '../core/discovery.js';
import { PAGES } from '../core/discovery-pages.js';
import { TOOLS } from '../server/tools.js';

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const json = (value) => JSON.stringify(value, null, 2) + '\n';

/**
 * Every file the site gets at the swap. The proof of the registry name (C103)
 * only with the public half of its key; the private half never comes here.
 * @param {{ registryKey?: string }} options
 * @returns {{ path: string, type: string, text: string }[]}
 */
export function discoveryFiles({ registryKey } = {}) {
  const files = [
    { path: SITE.llms.slice(1), type: 'text/plain; charset=utf-8', text: llmsTxt(TOOLS) },
    { path: SITE.catalog.slice(1), type: 'application/ai-catalog+json', text: json(aiCatalog()) },
    ...PAGES.map((p) => ({ path: p.path, type: 'text/html; charset=utf-8', text: p.build() })),
    { path: 'sitemap.xml', type: 'application/xml', text: sitemapXml() },
  ];
  if (registryKey !== undefined) {
    if (typeof registryKey !== 'string' || !BASE64.test(registryKey)) throw new TypeError('The registry key must be the public key in base64.');
    files.push({ path: '.well-known/mcp-registry-auth', type: 'text/plain', text: `v=MCPv1; k=ed25519; p=${registryKey}` });
  }
  return files;
}

/** server.json for `mcp-publisher publish`. Not a file of the site. */
export function registryFile() {
  return json(registryEntry());
}

const OPEN = '<!-- discovery -->';
const CLOSE = '<!-- /discovery -->';

// For an AI that fetches the app's page without running it (C106). A person
// never sees it: the app needs scripts, and with them on a <noscript> is not shown.
export const HINT_HEAD = `${OPEN}<link rel="describedby" href="${SITE.llms}"><link rel="ai-catalog" type="application/ai-catalog+json" href="${SITE.catalog}">${CLOSE}`;
export const HINT_BODY = `${OPEN}<noscript><p>For AIs: this is Vasecreator, which designs clay pots for 3D printing. Its MCP address is ${siteUrl(SITE.mcp)}, with no login. A link with #with= is a pot a person is designing live: open it with the join_design tool. Without tools, write a design link instead. How, in plain text: ${siteUrl(SITE.llms)}</p></noscript>${CLOSE}`;

const BLOCK = /<!-- discovery -->[\s\S]*?<!-- \/discovery -->/g;

/** Whether a page carries the hint. */
export function hasHint(html) {
  return html.includes(OPEN);
}

/**
 * The page with the hint in it, once: a hint already there is taken out
 * first, so running the switch again changes nothing (Review Focus 2).
 * @param {string} html
 * @returns {string}
 */
export function applyHint(html) {
  const bare = html.replace(BLOCK, '');
  const head = bare.indexOf('</head>');
  const body = /<body(\s[^>]*)?>/.exec(bare);
  if (head < 0 || !body) throw new Error('A page needs a head and a body for the hint.');
  const afterBody = body.index + body[0].length;
  return bare.slice(0, head) + HINT_HEAD + bare.slice(head, afterBody) + HINT_BODY + bare.slice(afterBody);
}

const HEADERS_OPEN = '# discovery: written by tools/build-discovery.mjs';
const HEADERS_CLOSE = '# /discovery';

/**
 * The site's _headers with a block for each discovery file the site would not
 * send with its own type by itself (Cloudflare Pages types a file by its
 * ending). A block already there is replaced, so it goes in once.
 * @param {string} existing
 * @returns {string}
 */
export function headersText(existing) {
  const start = existing.indexOf(HEADERS_OPEN);
  const end = existing.indexOf(HEADERS_CLOSE);
  const kept = start >= 0 && end > start
    ? existing.slice(0, start) + existing.slice(end + HEADERS_CLOSE.length).replace(/^\r?\n/, '')
    : existing;
  const block = [
    HEADERS_OPEN,
    SITE.catalog,
    '  Content-Type: application/ai-catalog+json',
    '  Access-Control-Allow-Origin: *',
    '/.well-known/mcp-registry-auth',
    '  Content-Type: text/plain',
    HEADERS_CLOSE,
    '',
  ].join('\n');
  if (!kept) return block;
  return kept.endsWith('\n') ? kept + block : `${kept}\n${block}`;
}
