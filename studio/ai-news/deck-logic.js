/* Slide logic for the on-air AI news deck at /studio/ai-news/.
   Plain script: works in the browser (window.AINewsDeck) and in node (module.exports) so the tests
   in scripts/test-ai-news-deck.mjs run the same code that runs on air. No network, no DOM. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AINewsDeck = api;
})(typeof self !== 'undefined' ? self : this, function () {
  var LIMITS = { headlineWords: 8, headlineChars: 60, factChars: 150, meaningChars: 130, statChars: 14 };
  var BANNED = /—|\bhonest(ly)?\b|\bfrankly\b|\bcandidly\b/i;

  function words(s) {
    return String(s || '').trim().split(/\s+/).filter(Boolean);
  }

  // Problems that should stop a slide before it goes on air. Empty list = clean.
  function validateSlide(s) {
    var p = [];
    if (!s || typeof s !== 'object') return ['not a slide'];
    ['headline', 'fact', 'source', 'date', 'meaning'].forEach(function (k) {
      if (!String(s[k] || '').trim()) p.push('missing ' + k);
    });
    if (words(s.headline).length > LIMITS.headlineWords) p.push('headline is ' + words(s.headline).length + ' words, limit ' + LIMITS.headlineWords);
    if (String(s.headline || '').length > LIMITS.headlineChars) p.push('headline is over ' + LIMITS.headlineChars + ' characters (4 lines on screen)');
    if (String(s.fact || '').length > LIMITS.factChars) p.push('fact is over ' + LIMITS.factChars + ' characters');
    if (String(s.meaning || '').length > LIMITS.meaningChars) p.push('meaning is over ' + LIMITS.meaningChars + ' characters');
    if (String(s.stat || '').length > LIMITS.statChars) p.push('stat is over ' + LIMITS.statChars + ' characters');
    ['headline', 'stat', 'fact', 'source', 'meaning'].forEach(function (k) {
      if (s[k] && BANNED.test(String(s[k]))) p.push(k + ' has an em dash or a banned word');
    });
    return p;
  }

  // Only a fact check can make a slide OK. Anything else shows a red NOT CHECKED tag; PULL never shows.
  function statusOf(s) {
    var v = String((s && s.status) || '').toUpperCase();
    if (v === 'OK') return 'OK';
    if (v === 'PULL') return 'PULL';
    return 'UNCHECKED';
  }

  // Takes the parsed slides file and returns what the page may show.
  function normalizeDeck(json) {
    var meta = (json && json.deck) || {};
    var list = Array.isArray(json && json.slides) ? json.slides : [];
    var slides = [];
    var problems = [];
    var pulled = 0;
    list.forEach(function (s, n) {
      if (statusOf(s) === 'PULL') { pulled++; return; }
      var bad = validateSlide(s);
      if (bad.length) problems.push('slide ' + (n + 1) + ': ' + bad.join('; '));
      slides.push(Object.assign({}, s, { status: statusOf(s) }));
    });
    return {
      title: String(meta.title || 'AI News'),
      date: String(meta.date || ''),
      sample: meta.sample === true,
      slides: slides,
      pulled: pulled,
      problems: problems,
      unchecked: slides.filter(function (s) { return s.status !== 'OK'; }).length
    };
  }

  // ?rotate=N seconds per slide. Absent or 0 = off (the default for this show, talk time varies).
  // 8 to 180 is used as given; any other value means 20. Same rule as /studio/live/ on santaclaritaopenhouses.com.
  function parseRotate(raw) {
    if (raw === null || raw === undefined || raw === '' || raw === '0') return 0;
    var n = Number(raw);
    return Number.isFinite(n) && n >= 8 ? Math.min(180, Math.round(n)) : 20;
  }

  // ?slide=3 is 1-based because that is what the counter shows. Anything unusable starts at the first slide.
  function parseStart(raw, count) {
    var n = Math.round(Number(raw));
    if (!count || !Number.isFinite(n) || n < 1) return 0;
    return Math.min(count - 1, n - 1);
  }

  // Stops at both ends. A stray extra press on the last story must not jump back to story 1 on air.
  function move(i, d, count) {
    if (!count) return 0;
    return Math.max(0, Math.min(count - 1, i + d));
  }

  function counterLabel(i, count) {
    return (i + 1) + ' of ' + count;
  }

  function nextUp(slides, i) {
    if (i >= slides.length - 1) return 'That is the last story';
    return 'Next up: ' + slides[i + 1].headline;
  }

  // Space, Enter, Right arrow, Page Down = next. Left arrow, Page Up = previous. Anything with a shortcut modifier = ignore.
  function keyAction(e) {
    if (!e || e.metaKey || e.ctrlKey || e.altKey) return 0;
    var k = e.key;
    if (k === ' ' || k === 'Spacebar' || k === 'Enter' || k === 'ArrowRight' || k === 'PageDown') return 1;
    if (k === 'ArrowLeft' || k === 'PageUp') return -1;
    return 0;
  }

  // The deck file name comes from the address bar, so only a safe slug is allowed.
  function deckFile(raw) {
    var slug = String(raw || '').toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(slug) || slug === 'slides') return 'slides.json';
    return 'slides-' + slug + '.json';
  }

  return {
    LIMITS: LIMITS, words: words, validateSlide: validateSlide, statusOf: statusOf, normalizeDeck: normalizeDeck,
    parseRotate: parseRotate, parseStart: parseStart, move: move, counterLabel: counterLabel,
    nextUp: nextUp, keyAction: keyAction, deckFile: deckFile
  };
});
