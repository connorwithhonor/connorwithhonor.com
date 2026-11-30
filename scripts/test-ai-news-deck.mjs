// Run: node --test scripts/test-ai-news-deck.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseDossier } from './radar-to-slides.mjs';

const require = createRequire(import.meta.url);
const D = require('../studio/ai-news/deck-logic.js');
const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

const good = { headline: 'Four words in one headline', fact: 'One fact.', source: 'Src', date: 'Nov 1, 2026', meaning: 'Do the thing.', status: 'OK' };

test('keys: next, previous, ignored', () => {
  for (const key of [' ', 'Spacebar', 'Enter', 'ArrowRight', 'PageDown']) assert.equal(D.keyAction({ key }), 1, key);
  for (const key of ['ArrowLeft', 'PageUp']) assert.equal(D.keyAction({ key }), -1, key);
  for (const key of ['a', 'Escape', 'ArrowUp', 'Tab']) assert.equal(D.keyAction({ key }), 0, key);
  assert.equal(D.keyAction({ key: ' ', metaKey: true }), 0);
  assert.equal(D.keyAction({ key: 'ArrowRight', ctrlKey: true }), 0);
  assert.equal(D.keyAction(null), 0);
});

test('move stops at both ends and never wraps', () => {
  assert.equal(D.move(0, 1, 10), 1);
  assert.equal(D.move(9, 1, 10), 9);
  assert.equal(D.move(0, -1, 10), 0);
  assert.equal(D.move(4, -1, 10), 3);
  assert.equal(D.move(0, 5, 0), 0);
});

test('counter and next-up line', () => {
  const s = [{ headline: 'A one' }, { headline: 'B two' }, { headline: 'C three' }];
  assert.equal(D.counterLabel(2, 10), '3 of 10');
  assert.equal(D.nextUp(s, 0), 'Next up: B two');
  assert.equal(D.nextUp(s, 1), 'Next up: C three');
  assert.equal(D.nextUp(s, 2), 'That is the last story');
});

test('rotate is off by default and follows the studio page rule', () => {
  for (const raw of [null, undefined, '', '0']) assert.equal(D.parseRotate(raw), 0, String(raw));
  assert.equal(D.parseRotate('20'), 20);
  assert.equal(D.parseRotate('8'), 8);
  assert.equal(D.parseRotate('45'), 45);
  assert.equal(D.parseRotate('1'), 20);
  assert.equal(D.parseRotate('7'), 20);
  assert.equal(D.parseRotate('abc'), 20);
  assert.equal(D.parseRotate('999'), 180);
  assert.equal(D.parseRotate('12.6'), 13);
});

test('start slide is 1-based and clamped', () => {
  assert.equal(D.parseStart(null, 10), 0);
  assert.equal(D.parseStart('1', 10), 0);
  assert.equal(D.parseStart('3', 10), 2);
  assert.equal(D.parseStart('99', 10), 9);
  assert.equal(D.parseStart('0', 10), 0);
  assert.equal(D.parseStart('-4', 10), 0);
  assert.equal(D.parseStart('x', 10), 0);
  assert.equal(D.parseStart('2', 0), 0);
});

test('validateSlide: clean slide passes, each rule is caught', () => {
  assert.deepEqual(D.validateSlide(good), []);
  assert.match(D.validateSlide({ ...good, headline: 'one two three four five six seven eight nine' }).join(), /9 words/);
  assert.deepEqual(D.validateSlide({ ...good, headline: 'one two three four five six seven eight' }), []);
  assert.match(D.validateSlide({ ...good, headline: 'Congress considers regulating autonomous artificial intelligence advertising' }).join(), /over 60 characters/);
  assert.match(D.validateSlide({ ...good, source: '' }).join(), /missing source/);
  assert.match(D.validateSlide({ ...good, fact: 'x'.repeat(151) }).join(), /fact is over/);
  assert.match(D.validateSlide({ ...good, meaning: 'x'.repeat(131) }).join(), /meaning is over/);
  assert.match(D.validateSlide({ ...good, fact: 'A — B' }).join(), /em dash/);
  assert.match(D.validateSlide({ ...good, meaning: 'Frankly, do this.' }).join(), /banned/);
  assert.match(D.validateSlide({ ...good, meaning: 'To be honest, wait.' }).join(), /banned/);
  assert.deepEqual(D.validateSlide({ ...good, meaning: 'Dishonest actors exist.' }), []);
});

test('status: only OK is OK, PULL slides never reach the page', () => {
  assert.equal(D.statusOf({ status: 'ok' }), 'OK');
  assert.equal(D.statusOf({ status: 'OK' }), 'OK');
  assert.equal(D.statusOf({ status: 'checked' }), 'UNCHECKED');
  assert.equal(D.statusOf({}), 'UNCHECKED');
  assert.equal(D.statusOf({ status: 'pull' }), 'PULL');
  const deck = D.normalizeDeck({ deck: { date: 'Dec 1' }, slides: [good, { ...good, headline: 'Pulled story here', status: 'PULL' }, { ...good, status: undefined }] });
  assert.equal(deck.slides.length, 2);
  assert.equal(deck.pulled, 1);
  assert.equal(deck.unchecked, 1);
  assert.equal(deck.sample, false);
  assert.equal(deck.date, 'Dec 1');
});

test('normalizeDeck survives junk and reports problems', () => {
  assert.equal(D.normalizeDeck(null).slides.length, 0);
  assert.equal(D.normalizeDeck({ slides: 'no' }).slides.length, 0);
  const deck = D.normalizeDeck({ slides: [{ ...good, headline: 'one two three four five six seven eight nine ten' }] });
  assert.equal(deck.slides.length, 1);
  assert.match(deck.problems[0], /^slide 1: headline is 10 words/);
});

test('deck file name comes only from a safe slug', () => {
  assert.equal(D.deckFile(null), 'slides.json');
  assert.equal(D.deckFile('ep1'), 'slides-ep1.json');
  assert.equal(D.deckFile('Dec-01'), 'slides-dec-01.json');
  assert.equal(D.deckFile('../../etc/passwd'), 'slides.json');
  assert.equal(D.deckFile('a/b'), 'slides.json');
  assert.equal(D.deckFile('x.json'), 'slides.json');
  assert.equal(D.deckFile(''), 'slides.json');
});

test('shipped sample deck is flagged as sample, valid, and every slide is unchecked', () => {
  const deck = D.normalizeDeck(JSON.parse(read('studio/ai-news/slides.json')));
  assert.equal(deck.sample, true);
  assert.ok(deck.slides.length >= 5);
  assert.deepEqual(deck.problems, []);
  assert.equal(deck.unchecked, deck.slides.length);
});

const DOSSIER = `AI NEWS RADAR, Dec 1, 2026
──── STORY 1 ──────────
HEADLINE: Made-up lab ships made-up model
SOURCE: Made-Up Wire + https://example.com/a | DROPPED: Nov 30, 2026
FACTUAL CORE: A made-up lab released a made-up model on a made-up date.

\u{1F3AF} THE HUMAN STAKE (why his audience cares):
Made-up consequence for a made-up reader.

REACTION BIN: AWE

──── STORY 2 ──────────
HEADLINE: Second made-up story
SOURCE: Other Daily | DROPPED: Dec 1, 2026
FACTUAL CORE: Another made-up thing happened.
`;

test('radar dossier converts to unchecked slides', () => {
  const out = parseDossier(DOSSIER, { date: 'Dec 1' });
  assert.equal(out.deck.sample, false);
  assert.equal(out.deck.date, 'Dec 1');
  assert.equal(out.slides.length, 2);
  assert.equal(out.slides[0].headline, 'Made-up lab ships made-up model');
  assert.equal(out.slides[0].source, 'Made-Up Wire');
  assert.equal(out.slides[0].date, 'Nov 30, 2026');
  assert.equal(out.slides[0].fact, 'A made-up lab released a made-up model on a made-up date.');
  assert.equal(out.slides[0].meaning, 'Made-up consequence for a made-up reader.');
  assert.equal(out.slides[1].source, 'Other Daily');
  assert.equal(out.slides[1].meaning, '');
  for (const s of out.slides) assert.equal(s.status, 'UNCHECKED');
  assert.equal(parseDossier('nothing here').slides.length, 0);
});

test('page stays off search, off the sitemap, off analytics, and never rewrites the address', () => {
  const html = read('studio/ai-news/index.html');
  assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
  assert.doesNotMatch(html, /history\.(replace|push)State|location\.(href|hash)\s*=/);
  assert.doesNotMatch(html, /googletagmanager|gtag\(|google-analytics|plausible|fbq\(/i);
  assert.doesNotMatch(html, /—/);
  assert.match(read('_headers'), /\/studio\/ai-news\/\*\s+X-Robots-Tag: noindex/);
  assert.doesNotMatch(read('sitemap.xml'), /ai-news/);
  assert.doesNotMatch(read('robots.txt'), /ai-news/, 'robots.txt must not block the page, or the noindex tag is never read');
  for (const f of ['index.html', 'studio/index.html', 'office/index.html']) {
    assert.doesNotMatch(read(f), /studio\/ai-news/, f + ' must not link to the page');
  }
});
