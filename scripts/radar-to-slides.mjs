#!/usr/bin/env node
// Turns an ai-news-radar dossier (markdown, the STORY 1 to STORY 10 format in ~/.claude/skills/ai-news-radar/SKILL.md)
// into a first-draft slides file for /studio/ai-news/. It does NOT make the deck ready for air:
//   - every slide comes out status UNCHECKED, so the page shows a red NOT CHECKED tag until a fact check marks it OK
//   - headlines, facts and meanings are copied as written, so any over the limits are listed for a person to trim
//   - "meaning" is seeded from THE HUMAN STAKE, which is written for homeowners; rewrite it for an agent
// Usage: node scripts/radar-to-slides.mjs dossier.md > studio/ai-news/slides-NAME.json
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const D = require('../studio/ai-news/deck-logic.js');

const clean = (s) => String(s || '').replace(/^["“]|["”]$/g, '').replace(/\s+/g, ' ').trim();

function field(block, label) {
  const m = block.match(new RegExp('^' + label + ':\\s*(.+)$', 'm'));
  return m ? m[1].trim() : '';
}

// Text on the lines after a heading line such as "THE HUMAN STAKE (why ...):" up to the next blank line.
function after(block, headingRe) {
  const lines = block.split('\n');
  const at = lines.findIndex((l) => headingRe.test(l));
  if (at < 0) return '';
  const out = [];
  for (let k = at + 1; k < lines.length && lines[k].trim(); k++) out.push(lines[k].trim());
  return out.join(' ');
}

export function parseDossier(text, { date = '' } = {}) {
  const blocks = String(text).split(/^─{2,}\s*STORY\s+\d+\s*─*\s*$/m).slice(1);
  const slides = blocks.map((block) => {
    const srcLine = field(block, 'SOURCE');
    const [pubPart, droppedPart = ''] = srcLine.split(/\s*\|\s*DROPPED:\s*/i);
    const source = pubPart.replace(/https?:\/\/\S+/g, '').replace(/\s*\+\s*$/, '').trim();
    return {
      headline: clean(field(block, 'HEADLINE')),
      fact: clean(field(block, 'FACTUAL CORE')),
      source,
      date: droppedPart.trim(),
      meaning: clean(after(block, /THE HUMAN STAKE/i)),
      status: 'UNCHECKED'
    };
  }).filter((s) => s.headline);
  return { deck: { title: 'AI News', date, sample: false }, slides };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) { console.error('usage: node scripts/radar-to-slides.mjs dossier.md [deck date label]'); process.exit(2); }
  const out = parseDossier(readFileSync(file, 'utf8'), { date: process.argv[3] || '' });
  out.slides.forEach((s, n) => {
    const bad = D.validateSlide(s);
    if (bad.length) console.error('slide ' + (n + 1) + ' needs work: ' + bad.join('; '));
  });
  console.log(JSON.stringify(out, null, 2));
}
