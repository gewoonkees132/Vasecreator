import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAGES, PAGE_WORDS, helpPage, page, privacyPage, termsPage } from '../core/discovery-pages.js';
import { SETUP_APPS, SETUP_PAID } from '../core/discovery-words.js';
import { WORDS } from '../ui/codesign-words.js';

const BUILT = [['help', helpPage()], ['privacy', privacyPage()], ['terms', termsPage()]];
const ALLOWED_HOSTS = ['vasecreator.com', 'github.com', 'www.gnu.org'];

// What a person reads: the tags gone, the entities read back.
const textOf = (html) => html
  .replace(/<style[\s\S]*?<\/style>/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ');

test('the pages are the three, each at its folder', () => {
  assert.deepEqual(PAGES.map((p) => p.path), ['with-an-ai/index.html', 'privacy/index.html', 'terms/index.html']);
  assert.deepEqual(PAGES.map((p) => p.build), [helpPage, privacyPage, termsPage]);
  assert.ok(Object.isFrozen(PAGE_WORDS));
});

test('each page is a whole document with one h1 and a way back to the app', () => {
  for (const [name, html] of BUILT) {
    assert.ok(html.startsWith('<!DOCTYPE html>'), name);
    assert.match(html, /<html lang="en">/, name);
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/, name);
    assert.equal(html.match(/<h1[\s>]/g)?.length, 1, name);
    assert.match(html, /href="\/"/, name);
    assert.doesNotMatch(html, /<script/i, name);
    assert.doesNotMatch(html, /noindex/i, name);
    for (const [, host] of html.matchAll(/https?:\/\/([^/"'\s<)]+)/g)) {
      assert.ok(ALLOWED_HOSTS.includes(host), `${name}: ${host}`);
    }
    for (const [, path] of html.matchAll(/github\.com(\/[^"'\s<)]*)/g)) {
      assert.ok(path.startsWith('/gewoonkees132/Vasecreator'), `${name}: ${path}`);
    }
  }
});

test('the help page gives the address and the three ways in', () => {
  const html = helpPage();
  const text = textOf(html);
  assert.ok(text.includes('https://vasecreator.com/mcp'));
  for (const id of ['from-vasecreator', 'from-your-chat', 'set-up', 'without-a-connector']) {
    assert.match(html, new RegExp(`<h2 id="${id}">`), id);
  }
  assert.ok(text.includes(WORDS.button), 'names the Co-design button');
  assert.ok(text.includes(SETUP_PAID));
  assert.match(SETUP_PAID, /paid plan/);
  assert.match(SETUP_PAID, /Vasecreator is free/);
  for (const line of SETUP_APPS) assert.ok(text.includes(line), line);
  assert.match(text, /#design=|pot link/i);
});

test('the card\'s set-up and the help page say the same', () => {
  assert.equal(WORDS.setupApps, SETUP_APPS);
  assert.equal(WORDS.setupPaid, SETUP_PAID);
});

test('the privacy page says what is kept', () => {
  const text = textOf(privacyPage());
  assert.match(text, /30 days/);
  assert.match(text, /[Aa]nyone with the link can (see and )?change/);
  assert.match(text, /no account/i);
  assert.match(text, /\bname\b/);
  assert.match(text, /address/);
  assert.match(text, /photo/);
  assert.match(text, /Cloudflare/);
  assert.match(text, /nothing from any other site/);
});

test('the terms page says free, as it is, and the licence', () => {
  const text = textOf(termsPage());
  assert.match(text, /GPL-3\.0/);
  assert.match(text, /\bfree\b/);
  assert.match(text, /as it is/);
});

test('no page says room, tool, MCP, JSON or session', () => {
  // The address is what a person copies, not a word they read: it may end in /mcp.
  for (const [name, html] of BUILT) {
    assert.doesNotMatch(textOf(html).replaceAll('https://vasecreator.com/mcp', ''), /\b(room|tool|MCP|JSON|session)s?\b/i, name);
  }
});

test('the pages pass between them: privacy and terms from the help page, and back', () => {
  const help = helpPage();
  assert.match(help, /href="\/privacy\/"/);
  assert.match(help, /href="\/terms\/"/);
  for (const [, html] of BUILT) assert.match(html, /href="\/with-an-ai\/"/);
});

test('a word with a < in it is shown as text', () => {
  const html = page({ title: 'a<b', description: 'c&d', body: '<p>x</p>' });
  assert.ok(html.includes('<title>a&lt;b</title>'));
  assert.ok(html.includes('content="c&amp;d"'));
  assert.ok(!html.includes('a<b'));
});

test('the app loads nothing from another site, as the privacy page says', () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const html = read('index.html');
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/g)) {
    if (/rel="canonical"/.test(tag)) continue;
    assert.doesNotMatch(tag, /(?:src|href)="(?:https?:)?\/\//, tag);
  }
  const map = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]);
  for (const target of Object.values(map.imports)) assert.match(target, /^\.\/vendor\//, target);
  for (const file of ['styles/app.css', 'styles/panels.css', 'styles/editor.css', 'styles/codesign.css']) {
    assert.doesNotMatch(read(file), /url\(\s*['"]?(?:https?:)?\/\//, file);
    assert.doesNotMatch(read(file), /@import/, file);
  }
});

test('each page names its own address and whose page it is', () => {
  for (const [name, html, path] of [['help', helpPage(), '/with-an-ai/'], ['privacy', privacyPage(), '/privacy/'], ['terms', termsPage(), '/terms/']]) {
    assert.ok(html.includes(`<link rel="canonical" href="https://vasecreator.com${path}">`), name);
    assert.match(/<title>([^<]*)<\/title>/.exec(html)[1], /Vasecreator/, name);
  }
});
