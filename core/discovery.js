// Discovery (co-design slice 4, spec §7.11, D93): everything that tells an AI
// or a person where Vasecreator's AI address is, built from code. The site
// serves every file in the repository, so no discovery file exists in it
// before the swap; tools/build-discovery.mjs writes them out from here, and
// only once DISCOVERY_ON is true. Pure: no DOM, no fetch, no file access.
//
// Every address below is the one after the swap (C101), when v2 is at the
// site's root. Nothing here names /v2/: a listing stays for good.

/** The one switch (C100). It stays false until the swap; test/discovery-held.test.js holds it to that. */
export const DISCOVERY_ON = false;

/** The registry listing's version, raised by hand whenever the listing changes (C103). */
export const LISTING_VERSION = '1.0.0';

export const SITE = Object.freeze({
  origin: 'https://vasecreator.com',
  app: '/',
  mcp: '/mcp',
  card: '/mcp/server-card',
  catalog: '/.well-known/ai-catalog.json',
  llms: '/llms.txt',
  help: '/with-an-ai/',
  privacy: '/privacy/',
  terms: '/terms/',
  schema: '/library/design.schema.json',
  registryName: 'com.vasecreator/vasecreator',
  repository: 'https://github.com/gewoonkees132/Vasecreator',
});

/** @param {string} path @returns {string} the full address of a path on the site */
export function siteUrl(path) {
  return SITE.origin + path;
}

// The words of the listings, a draft for the owner. The registry takes at most
// 100 characters of description; test/discovery.test.js holds it to that.
export const LISTING = Object.freeze({
  title: 'Vasecreator',
  description: 'Design clay pots for 3D printing with a person, live. Free, no account.',
});

const REGISTRY_SCHEMA = 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json';
// SEP-2127 (server cards), still a draft on 2026-11-29; its schema address answered 404 that day.
const CARD_SCHEMA = 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json';
const CARD_TYPE = 'application/mcp-server-card+json';

/** The registry's server.json (C103): a remote server, no package. */
export function registryEntry() {
  return {
    $schema: REGISTRY_SCHEMA,
    name: SITE.registryName,
    title: LISTING.title,
    description: LISTING.description,
    version: LISTING_VERSION,
    websiteUrl: siteUrl(SITE.app),
    repository: { url: SITE.repository, source: 'github' },
    remotes: [{ type: 'streamable-http', url: siteUrl(SITE.mcp) }],
  };
}

/**
 * The server card (SEP-2127), served by the Worker at SITE.card (C102).
 * @param {string[]} protocolVersions the MCP revisions the address speaks, newest first
 */
export function serverCard(protocolVersions) {
  return {
    $schema: CARD_SCHEMA,
    name: SITE.registryName,
    title: LISTING.title,
    description: LISTING.description,
    version: LISTING_VERSION,
    websiteUrl: siteUrl(SITE.app),
    repository: { url: SITE.repository, source: 'github' },
    remotes: [{ type: 'streamable-http', url: siteUrl(SITE.mcp), supportedProtocolVersions: [...protocolVersions] }],
  };
}

/** /.well-known/ai-catalog.json: where the site says its card is. */
export function aiCatalog() {
  return {
    specVersion: '1.0',
    entries: [{
      identifier: 'urn:air:vasecreator.com:mcp:vasecreator',
      type: CARD_TYPE,
      url: siteUrl(SITE.card),
    }],
  };
}

// A tool's words on one line, so a title can never start a heading of its own.
const oneLine = (text) => String(text).replace(/\s+/g, ' ').trim();

/**
 * /llms.txt (llmstxt.org, v2.1 as read on 2026-11-29): an H1, a summary in a
 * blockquote, guidance under H3 headings, then H2 sections that hold only lists
 * of links, each entry starting with its link. It is for AIs, so it may say
 * MCP, tool and JSON. The tools come from the server's own list, so a tool
 * added later is listed by itself.
 * @param {{ name: string, title: string }[]} tools
 * @returns {string}
 */
export function llmsTxt(tools) {
  const mcp = siteUrl(SITE.mcp);
  const lines = [
    '# Vasecreator',
    '',
    '> Vasecreator designs clay pots for 3D printing, in the browser. It is free, with no account. An AI can design a pot by itself or together with a person, live: the person sees every change and can undo the AI\'s work.',
    '',
    'Every pot is one design: a small JSON document described by the design schema below. The same design works at every level, with tools or without.',
    '',
    '### For AIs with tools',
    '',
    `- The AI address is ${mcp}: MCP over streamable HTTP, no login and no key. Add it as a connector or a remote MCP server.`,
    '- Call get_guide first. It has the questions to ask the person, the design schema, the presets and worked examples.',
    '- Every answer with a pot carries a link. Give it to the person: it opens the pot live in their browser.',
    '',
    'The tools:',
    '',
    ...tools.map((t) => `- ${oneLine(t.name)}: ${oneLine(t.title)}`),
    '',
    '### For AIs without tools',
    '',
    `- Write a design that follows [the design schema](${siteUrl(SITE.schema)}), then hand the person a design link: ${siteUrl(SITE.app)}#design= followed by the design as percent-encoded JSON. The link opens the pot in Vasecreator; the person can change it and print it from there.`,
    `- A link with #with= is a pot someone is designing live. Reading it needs the tools: the person adds the address above to their AI chat app once, as [the page for people](${siteUrl(SITE.help)}) shows.`,
    '',
    '## Files',
    '',
    `- [The AI address](${mcp}): MCP over streamable HTTP, no login and no key.`,
    `- [Design schema](${siteUrl(SITE.schema)}): every field of a design, as JSON Schema.`,
    `- [Vasecreator with an AI](${siteUrl(SITE.help)}): the page for people, with the set-up for each chat app.`,
    `- [Privacy](${siteUrl(SITE.privacy)}): what is kept, and for how long.`,
    `- [Terms](${siteUrl(SITE.terms)}): free, as it is.`,
    `- [Source](${SITE.repository}): GPL-3.0.`,
    '',
  ];
  return lines.join('\n');
}

/** /sitemap.xml: the pages a search engine should find, the app first. */
export function sitemapXml() {
  const urls = [SITE.app, SITE.help, SITE.privacy, SITE.terms].map((path) => `  <url><loc>${siteUrl(path)}</loc></url>`);
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', ''].join('\n');
}
