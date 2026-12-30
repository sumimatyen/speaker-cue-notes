import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// Extract main <script> block (the last <script>...</script> without a type attribute)
const scriptMatches = [...HTML.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/g)];
const mainScriptMatch = scriptMatches.find(m => !m[0].startsWith('<script type="text/plain"'));
assert.ok(mainScriptMatch, 'Main <script> block must exist in index.html');
const MAIN_JS = mainScriptMatch[1];

// Extract PURE_START .. PURE_END block directly from production index.html
const pureMatch = MAIN_JS.match(/\/\* PURE_START \*\/([\s\S]*?)\/\* PURE_END \*\//);
assert.ok(pureMatch, '/* PURE_START */ ... /* PURE_END */ markers must exist in index.html');
const PURE_SRC = pureMatch[1];

const pureExports = vm.runInNewContext(
  PURE_SRC +
    '\n({ esc, fmt, isPlainObj, BAD_KEYS, isQuotaErr, loadRaw, saveRaw, probeStorage, sanitizeSettings, sanitizeScriptEntry, sanitizeLib, fresh, sanitizeRun, sanitizeDraft, validateImportText, TAG, head, parse, JA, cjk, inline, cutUp, calcElapsed, est, ratioFor, rawDur, uni, calcPlan, planState, nextSlide, prevSlide, finishTime, stepScroll, retimeScript, remapRunState })',
  { Math, Number, String, Array, Object, Set, Map, RegExp, Date, JSON, Error, TypeError },
  { filename: 'index.html#pure' }
);

const {
  esc, fmt, loadRaw, saveRaw, probeStorage,
  sanitizeSettings, sanitizeLib, fresh, sanitizeRun, sanitizeDraft, validateImportText,
  head, parse, cjk, inline, cutUp,
  calcElapsed, est, ratioFor, rawDur, uni, calcPlan, planState, nextSlide, prevSlide, finishTime,
  stepScroll, retimeScript, remapRunState,
} = pureExports;

// Normalize cross-realm VM objects/arrays to host realm for strict deepEqual
const plain = v => JSON.parse(JSON.stringify(v));

function extractSample(id) {
  const re = new RegExp(`<script type="text/plain" id="${id}">([\\s\\S]*?)<\\/script>`);
  const m = HTML.match(re);
  assert.ok(m, `<script type="text/plain" id="${id}"> must exist`);
  return m[1].trim();
}

function makeMockStorage(initial = {}, opts = {}) {
  const map = new Map(Object.entries(initial));
  return {
    _map: map,
    getItem(k) {
      if (opts.throwOnGet) throw opts.throwOnGet;
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (opts.throwOnSet) throw opts.throwOnSet;
      map.set(k, String(v));
    },
    removeItem(k) {
      if (opts.throwOnRemove) throw opts.throwOnRemove;
      map.delete(k);
    },
  };
}

/* ============================================================================
 * 1. Syntax & Structural Integrity
 * ========================================================================== */
describe('1. Script syntax & HTML structural integrity', () => {
  it('main <script> block parses with zero JavaScript syntax errors', () => {
    assert.doesNotThrow(() => new vm.Script(MAIN_JS, { filename: 'index.html#script' }));
  });

  it('has zero duplicate id attributes in index.html', () => {
    const htmlNoScripts = HTML.replace(/<script[\s\S]*?<\/script>/g, '');
    const ids = [...htmlNoScripts.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
    const seen = new Set();
    const dups = [];
    for (const id of ids) {
      if (seen.has(id)) dups.push(id);
      seen.add(id);
    }
    assert.deepEqual(dups, [], `Duplicate DOM ids found: ${dups.join(', ')}`);
  });

  it('uses only the 4 canonical localStorage keys (cue.set, cue.lib, cue.run, cue.draft)', () => {
    const keys = new Set([...MAIN_JS.matchAll(/['"](cue\.[a-z]+)['"]/g)].map(m => m[1]));
    assert.deepEqual([...keys].sort(), ['cue.draft', 'cue.lib', 'cue.run', 'cue.set']);
  });

  it('contains key a11y, iOS Safari, and PWA hardening hooks', () => {
    assert.match(HTML, /<meta name="apple-mobile-web-app-capable" content="yes">/);
    assert.match(HTML, /html,body\{[^}]*overscroll-behavior:none/);
    assert.match(HTML, /18dvh/);
    assert.match(HTML, /46dvh/);
    assert.match(HTML, /100dvh/);
    assert.match(HTML, /-webkit-touch-callout:none/);
    assert.match(HTML, /button:disabled\{opacity:\.4;cursor:default\}/);
    assert.match(HTML, /id="live" class="sr-only" aria-live="polite"/);
    assert.match(HTML, /id="alert" class="sr-only" aria-live="assertive"/);
    assert.match(HTML, /<div id="flash" aria-hidden="true"><\/div>/);
    assert.match(HTML, /<span id="segs" aria-hidden="true"><\/span>/);
    assert.match(HTML, /<span id="mark" aria-hidden="true"><\/span>/);
    assert.match(HTML, /@media \(prefers-reduced-motion:reduce\)\{.*#flash\.on\{opacity:1\}\}/);
    assert.match(MAIN_JS, /function enter\([^)]*\)\{[\s\S]*?if\(R\.on\)keepRun\(\);slide\(\);/);
    assert.doesNotMatch(MAIN_JS, /\$\('bSave'\)\.onclick=\(\)=>\{\s*clearTimeout\(chkT\);clearTimeout\(draftT\);draftDirty=false;/);
    assert.doesNotMatch(MAIN_JS, /\$\('bNew'\)\.onclick=\(\)=>\{\s*clearTimeout\(chkT\);clearTimeout\(draftT\);draftDirty=false;/);
  });
});

/* ============================================================================
 * 2. Formatting, Escaping, Parsing & Inline Rendering
 * ========================================================================== */
describe('2. Formatting, escaping, parsing & inline rendering', () => {
  it('esc escapes all HTML-sensitive characters against XSS', () => {
    assert.equal(esc('<script>"\'&>'), '&#60;script&#62;&#34;&#39;&#38;&#62;');
    assert.equal(esc('<img src=x onerror=alert(1)>'), '&#60;img src=x onerror=alert(1)&#62;');
  });

  it('fmt formats zero, positive, negative, >=60m, negative-zero, and non-finite safely', () => {
    assert.equal(fmt(0), '0:00');
    assert.equal(fmt(59.4), '0:59');
    assert.equal(fmt(59.5), '1:00');
    assert.equal(fmt(3661), '61:01');
    assert.equal(fmt(-65), '−1:05');
    assert.equal(fmt(-0.4), '0:00');
    assert.equal(fmt(-0.49), '0:00');
    assert.equal(fmt(-0.6), '−0:01');
    assert.equal(fmt(NaN), '0:00');
    assert.equal(fmt(Infinity), '0:00');
    assert.equal(fmt(-Infinity), '0:00');
  });

  it('head parses strict/loose headers, ranges, tags, trailing directions, and rejects asides', () => {
    const h1 = head('**[1:45] p.3–4 Extra data** **[CUT 1 — hide slide]** — stay up');
    assert.equal(h1.at, 105);
    assert.equal(h1.pg, '3–4');
    assert.equal(h1.title, 'Extra data');
    assert.equal(h1.after, 'stay up');
    assert.deepEqual(plain(h1.tags), [{ k: 'CUT', n: 1, why: 'hide slide' }]);

    // Aside with timestamp inside brackets (no closing ] right after timestamp) must NOT split a slide
    assert.equal(head('[2:00 check with audience]'), null);
    assert.equal(head('[0:30 only if asked]'), null);

    // Bracketed timestamp with closing ] DOES match
    const h2 = head('[2:00] p.4 Check');
    assert.equal(h2.at, 120);
    assert.equal(h2.pg, '4');
    assert.equal(h2.title, 'Check');

    // Slide with no timestamp and m:ss in title
    const h3 = head('**p.3 John 3:16**');
    assert.equal(h3.at, null);
    assert.equal(h3.pg, '3');
    assert.equal(h3.title, 'John 3:16');

    // Omitted title returns '' (localized dynamically at render time, not hardcoded 'Untitled')
    const h4 = head('**[0:30] p.2**');
    assert.equal(h4.title, '');

    // Loose heading mode
    assert.equal(head('## Intro', false), null);
    const h5 = head('## Intro', true);
    assert.equal(h5.title, 'Intro');
    assert.equal(h5.at, null);
  });

  it('parse handles UTF-8 BOM, CRLF, CJK/EN/digit counting, duplicates, and by deltas', () => {
    const src =
      '\uFEFF# My Talk\r\n\r\nNotes ignored.\r\n\r\n---\r\n\r\n' +
      '**[0:00] p.1 Intro**\r\n' +
      'Hello 2026 世界 *[point]* [aside ignored]\r\n' +
      '[2:00 check with audience]\r\n\r\n' +
      '**[0:45] p.1 Duplicate**\r\n' +
      'Second slide.\r\n\r\n' +
      '**[0:30] p.3 Out of order** **[TRIM 2 — keep one]**\r\n' +
      'Short.\r\n';
    const doc = parse(src);
    assert.equal(doc.title, 'My Talk');
    assert.equal(doc.s.length, 3);
    assert.deepEqual(plain(doc.dups), ['p.1']);
    // p.1: "Hello" (1) + "2026" (4 digits = 4 words) = 5 words; "世界" = 2 CJK chars; stage dir = true; aside excluded
    assert.equal(doc.s[0].words, 5);
    assert.equal(doc.s[0].cjk, 2);
    assert.equal(doc.s[0].dir, true);
    assert.equal(doc.s[0].body.length, 2); // [2:00 check with audience] stayed in body!
    assert.equal(doc.s[0].by, 45);
    assert.equal(doc.s[1].by, 0); // out-of-order clamped to 0
    assert.equal(doc.s[2].by, null); // last slide has null by
    assert.equal(doc.s[2].kind, 'trim');
    assert.equal(doc.s[2].rank, 2);
  });

  it('cjk, inline, and cutUp escape HTML, tag ja vs zh-Hant, and split sentences cleanly', () => {
    assert.match(cjk('日本語テスト'), /lang="ja"/);
    assert.match(cjk('繁體中文測試'), /lang="zh-Hant"/);
    assert.equal(
      inline('**Bold** *em* *[dir]* [ask] \\_lit\\_ <x>'),
      '<b>Bold</b> <em>em</em> <span class="dir">dir</span> <span class="ask">ask</span> _lit_ &#60;x&#62;'
    );
    assert.deepEqual(
      plain(cutUp('First sentence. Second (with a. B. inside) sentence! 「引文。」第一句。第二句。')),
      ['First sentence.', 'Second (with a. B. inside) sentence!', '「引文。」第一句。', '第二句。']
    );
  });
});

/* ============================================================================
 * 3. Data Safety, Schema Sanitizers & Storage Wrappers
 * ========================================================================== */
describe('3. Data safety, schema sanitizers & storage wrappers', () => {
  const DEF = {
    theme: 'auto', slot: 1200, basis: 'len', wpm: 125, ping: 'soft',
    size: 30, fit: '1', lines: '1', auto: '1', lang: 'en',
  };

  it('sanitizeSettings clamps numbers, rejects NaN/strings, and allow-lists enums', () => {
    const clean = sanitizeSettings({
      theme: 'bogus', basis: 'invalid', ping: 'ultra', lang: 'fr',
      fit: 'yes', lines: 1, auto: null, slot: 'abc', wpm: 0, size: 99999,
    }, DEF);
    assert.equal(clean.theme, 'auto');
    assert.equal(clean.basis, 'len');
    assert.equal(clean.ping, 'soft');
    assert.equal(clean.lang, 'en');
    assert.equal(clean.fit, '1');
    assert.equal(clean.lines, '1');
    assert.equal(clean.auto, '1');
    assert.equal(clean.slot, 1200);
    assert.equal(clean.wpm, 70);
    assert.equal(clean.size, 56);

    assert.deepEqual(plain(sanitizeSettings(null, DEF)), DEF);
    assert.deepEqual(plain(sanitizeSettings([], DEF)), DEF);
  });

  it('sanitizeLib rejects Array scripts, filters prototype pollution, and recovers valid entries', () => {
    // Array scripts must not survive
    const fromArr = sanitizeLib({ cur: 'sample', scripts: [] }, 'sample');
    assert.equal(Array.isArray(fromArr.scripts), false);
    assert.ok(Object.hasOwn(fromArr.scripts, 'sample'));

    // Prototype pollution and corrupt entries alongside valid ones
    const polluted = JSON.parse(
      '{"cur":"toString","scripts":{"__proto__":{"id":"__proto__","text":"bad"},"constructor":{"id":"constructor","text":"bad"},"bad1":null,"bad2":{"id":"bad2","text":123},"good":{"id":"good","text":"# Ok\\n**[0:00] p.1 A**\\nHi","updated":42,"st":{"p.1":"skip","__proto__":"skip","p.2":"bogus"},"last":{"p.1":20,"p.2":"abc","p.3":-5}},"la-final":{"id":"la-final"}}}'
    );
    const clean = sanitizeLib(polluted, 'sample');
    assert.equal(clean.cur, 'sample'); // toString rejected
    assert.equal(Object.hasOwn(clean.scripts, '__proto__'), false);
    assert.equal(Object.hasOwn(clean.scripts, 'constructor'), false);
    assert.equal(Object.hasOwn(clean.scripts, 'bad1'), false);
    assert.equal(Object.hasOwn(clean.scripts, 'bad2'), false);
    assert.equal(Object.hasOwn(clean.scripts, 'la-final'), false);
    assert.ok(Object.hasOwn(clean.scripts, 'good'));
    assert.deepEqual(plain(clean.scripts.good.st), { 'p.1': 'skip' });
    assert.deepEqual(plain(clean.scripts.good.last), { 'p.1': 20 });
  });

  it('sanitizeRun rejects OOB i, future t0, expired t0, and sanitizes maps/arrays', () => {
    const now = 1_700_000_000_000;
    assert.equal(sanitizeRun({ on: true, id: 'sample', i: -1, paused: true }, 'sample', 5, now), null);
    assert.equal(sanitizeRun({ on: true, id: 'sample', i: 5, paused: true }, 'sample', 5, now), null);
    assert.equal(sanitizeRun({ on: true, id: 'sample', i: null, paused: true }, 'sample', 5, now), null);
    // Future t0 (> now + 60s) rejected
    assert.equal(sanitizeRun({ on: true, id: 'sample', i: 0, paused: false, t0: now + 120_000 }, 'sample', 5, now), null);
    // Expired t0 (>= 3h old) rejected
    assert.equal(sanitizeRun({ on: true, id: 'sample', i: 0, paused: false, t0: now - 3 * 36e5 }, 'sample', 5, now), null);

    // Valid run with dirty maps/arrays cleaned up
    const ok = sanitizeRun({
      on: true, id: 'sample', i: 2, paused: false, t0: now - 10_000, speed: 1,
      acc: 5, enter: 5, tgt: 30,
      spent: { 0: 12, 99: 50, 1: 'bad' },
      tgts: { 2: 30, '-1': 10 },
      passed: [1, 1, 99, 'x'],
      auto: null,
      trim: [3, -2],
      rung: 1,
    }, 'sample', 5, now);
    assert.ok(ok);
    assert.equal(ok.i, 2);
    assert.deepEqual(plain(ok.spent), { 0: 12 });
    assert.deepEqual(plain(ok.tgts), { 2: 30 });
    assert.deepEqual(plain(ok.passed), [1]);
    assert.deepEqual(plain(ok.auto), []);
    assert.deepEqual(plain(ok.trim), [3]);
  });

  it('sanitizeDraft and validateImportText handle non-strings, BOM, 2MB cap, and NUL bytes', () => {
    assert.equal(sanitizeDraft('hello'), 'hello');
    assert.equal(sanitizeDraft({}), null);
    assert.equal(sanitizeDraft(123), null);

    assert.deepEqual(plain(validateImportText('a.md', 10, '\uFEFF# Hi')), { ok: true, text: '# Hi' });
    assert.deepEqual(plain(validateImportText('big.md', 3 * 1024 * 1024, 'x')), { ok: false, reason: 'too_large' });
    assert.deepEqual(plain(validateImportText('bin.pdf', 100, 'PDF\0data')), { ok: false, reason: 'binary' });
  });

  it('loadRaw, saveRaw, and probeStorage handle missing, corrupt, SecurityError, QuotaExceededError, and removeItem', () => {
    const store = makeMockStorage({ 'cue.lib': '{broken json' });
    assert.equal(loadRaw(store, 'cue.lib', null).status, 'corrupt');
    assert.equal(loadRaw(store, 'cue.lib', null).raw, '{broken json');
    assert.equal(loadRaw(store, 'cue.missing', 42).status, 'missing');
    assert.equal(loadRaw(store, 'cue.missing', 42).value, 42);

    // saveRaw null calls removeItem
    assert.equal(saveRaw(store, 'cue.draft', 'abc').ok, true);
    assert.equal(store._map.has('cue.draft'), true);
    assert.equal(saveRaw(store, 'cue.draft', null).ok, true);
    assert.equal(store._map.has('cue.draft'), false);

    // QuotaExceededError
    const qErr = Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
    const qStore = makeMockStorage({}, { throwOnSet: qErr });
    const qRes = saveRaw(qStore, 'cue.lib', {});
    assert.equal(qRes.ok, false);
    assert.equal(qRes.quota, true);
    assert.equal(qRes.blocked, false);
    assert.equal(probeStorage(qStore), true); // quota != blocked

    // SecurityError
    const sErr = Object.assign(new Error('denied'), { name: 'SecurityError' });
    const sStore = makeMockStorage({}, { throwOnGet: sErr, throwOnSet: sErr });
    assert.equal(loadRaw(sStore, 'cue.lib', null).status, 'blocked');
    const sRes = saveRaw(sStore, 'cue.lib', {});
    assert.equal(sRes.ok, false);
    assert.equal(sRes.blocked, true);
    assert.equal(probeStorage(sStore), false);
  });
});

/* ============================================================================
 * 4. Retiming, Run Remapping, Auto-Scroll & Pacing Math
 * ========================================================================== */
describe('4. Retiming, run remapping, auto-scroll & pacing math', () => {
  it('retimeScript rewrites header timestamps while preserving m:ss in titles like John 3:16', () => {
    const input = [
      '# Talk',
      '**[0:00] p.1 Intro**',
      'Hello.',
      '**p.2 John 3:16**',
      'No header time here.',
      '**[1:00] p.3 John 3:16**',
      'Header time AND scripture reference.',
    ].join('\n');
    const out = retimeScript(input, [25, 40, 30]);
    const lines = out.split('\n');
    assert.equal(lines[1], '**[0:00] p.1 Intro**');
    assert.equal(lines[3], '**p.2 John 3:16**');
    assert.equal(lines[5], '**[1:05] p.3 John 3:16**');
  });

  it('remapRunState guards OOB keys and does not carry deleted-slide time onto replacement slide', () => {
    const oldSlides = [{ key: 'p.1' }, { key: 'p.2' }, { key: 'p.3' }];
    const run = {
      ...fresh(),
      on: true, i: 1, spent: { 0: 10, 1: 15, 99: 40 }, tgts: { 0: 20, 1: 30, 50: 10 }, passed: [0, 99],
    };

    // Case A: p.2 survives at new index 0 (p.1 removed)
    const kept = remapRunState(oldSlides, [{ key: 'p.2' }, { key: 'p.3' }], run, 18, 28);
    assert.equal(kept.i, 0);
    assert.equal(kept.spent[0], 18);
    assert.equal(kept.enter, 28);

    // Case B: p.2 is deleted -> p.3 shifts to index 1, must NOT inherit p.2's 18s
    const deleted = remapRunState(oldSlides, [{ key: 'p.1' }, { key: 'p.3' }], run, 18, 28);
    assert.equal(deleted.i, 1);
    assert.equal(deleted.spent[1], undefined);
    assert.equal(deleted.spent[0], 10);
  });

  it('stepScroll enforces lead-in hold, dt clamp, speed bounds, exact stop, zero guard, and 120Hz accumulation', () => {
    // Zero/invalid geometry guard
    assert.deepEqual(plain(stepScroll({ ry: 0, H: 0, V: 0, h: 10, tgt: 60, dt: 0.016 })), { ry: 0, done: true });
    assert.deepEqual(plain(stepScroll({ ry: 0, H: 400, V: 500, h: 10, tgt: 60, dt: 0.016 })), { ry: 0, done: true });

    // Lead-in hold: H=1000, V=400, tgt=60 -> hold until h = 60 * 0.35 * 400/1000 = 8.4s
    const hold = stepScroll({ ry: 0, H: 1000, V: 400, h: 5, tgt: 60, dt: 0.1 });
    assert.equal(hold.ry, 0);
    assert.equal(hold.done, false);

    // Huge dt spike (20s background tab) clamped to 0.25 * speed
    const spike = stepScroll({ ry: 0, H: 1000, V: 400, h: 20, tgt: 60, dt: 20, speed: 1 });
    assert.ok(spike.ry > 0 && spike.ry < 20, `Expected clamped small step, got ${spike.ry}`);
    assert.equal(spike.done, false);

    // 120Hz sub-pixel accumulation advances monotonically and stops cleanly at to = H - V
    let ry = 0, done = false;
    for (let step = 0; step < 8000 && !done; step++) {
      const h = 10 + step / 120;
      ({ ry, done } = stepScroll({ ry, H: 1000, V: 400, h, tgt: 60, dt: 1 / 120, speed: 1 }));
    }
    assert.equal(done, true);
    assert.equal(ry, 600);
  });

  it('calcElapsed handles pause/resume, 10x speed, and backward clock jumps', () => {
    const r = { ...fresh(1), on: true, acc: 10, t0: 10_000 };
    assert.equal(calcElapsed(r, 15_000), 15);
    assert.equal(calcElapsed(r, 5_000), 10); // backward clock clamped to >= 0 delta
    assert.equal(calcElapsed({ ...r, paused: true }, 99_000), 10);
    assert.equal(calcElapsed({ ...r, speed: 10 }, 15_000), 60);
  });

  it('pacing & cut scheduler (est, calcPlan, planState, nextSlide, prevSlide, finishTime) works accurately', () => {
    const doc = parse(extractSample('sample'));
    assert.equal(doc.s.length, 8);
    // p.3 has stage direction and s.by=30 -> est >= 30
    assert.ok(est(doc.s[2], 125) >= 30);

    const run = fresh();
    const stFn = j => doc.s[j].kind ? 'long' : 'keep';
    const rawFn = j => rawDur(doc.s, j, 'len', 125, null, 1);

    // Tight 90s slot forces CUT 1 (p.3, index 2), CUT 2 (p.5, index 4), TRIM 3 (p.2, index 1) in rank order
    const planned = planState(doc.s, run, stFn, rawFn, 0, 0, 90, true);
    assert.ok(planned.auto.includes(2), 'CUT 1 (p.3) should be auto-skipped');
    assert.ok(planned.auto.includes(4), 'CUT 2 (p.5) should be auto-skipped');

    const outFn = j => planned.auto.includes(j);
    assert.equal(nextSlide(doc.s, 1, outFn), 3); // skips index 2
    assert.equal(prevSlide(doc.s, 3, {}, outFn, []), 1); // skips back over index 2
    const durFn = j => rawFn(j) * (planned.trim.includes(j) ? 2 / 3 : 1);
    assert.ok(finishTime(doc.s, { ...run, ...planned }, outFn, durFn, 0, 0) < doc.s.reduce((a, _, j) => a + rawFn(j), 0));
  });
});

/* ============================================================================
 * 5. Bilingual Parity (EN <-> Taiwan Traditional Chinese 繁體中文)
 * ========================================================================== */
describe('5. Bilingual parity (EN <-> Taiwan Traditional Chinese)', () => {
  // Extract raw ZH object literal source
  const zhMatch = MAIN_JS.match(/const ZH=\{([\s\S]*?)\};/);
  assert.ok(zhMatch, 'const ZH={...}; must exist');
  const ZH_SRC = '{' + zhMatch[1] + '}';
  const ZH = vm.runInNewContext('(' + ZH_SRC + ')');

  // Extract raw key literals to detect duplicates
  const rawKeys = [...zhMatch[1].matchAll(/'((?:\\'|[^'])*)'\s*:/g)].map(m => m[1].replace(/\\'/g, "'"));

  it('ZH has zero duplicate keys, zero empty values, and zero identity (EN === ZH) entries', () => {
    const seen = new Set();
    const dups = [];
    for (const k of rawKeys) {
      if (seen.has(k)) dups.push(k);
      seen.add(k);
    }
    assert.deepEqual(dups, [], `Duplicate ZH keys: ${dups.join(', ')}`);

    for (const [k, v] of Object.entries(ZH)) {
      assert.ok(typeof v === 'string' && v.trim().length > 0, `Empty ZH value for key: ${k}`);
      assert.notEqual(k, v, `Identity ZH entry (EN === ZH): ${k}`);
    }
  });

  it('every ZH entry has exact {0}/{1} placeholder parity', () => {
    const ph = s => [...s.matchAll(/\{\d+\}/g)].map(m => m[0]).sort().join(',');
    for (const [k, v] of Object.entries(ZH)) {
      assert.equal(ph(v), ph(k), `Placeholder mismatch for "${k}" -> "${v}"`);
    }
  });

  it('every T(...) literal, [aria-label], [data-t], and <title> is covered in ZH, and ZH has zero dead keys', () => {
    const referenced = new Set();

    // <title>
    const titleMatch = HTML.match(/<title>([^<]+)<\/title>/);
    assert.ok(titleMatch);
    assert.ok(Object.hasOwn(ZH, titleMatch[1]), `Missing <title> in ZH: ${titleMatch[1]}`);
    referenced.add(titleMatch[1]);

    // [aria-label] and [data-t] in static HTML (outside scripts/styles)
    const htmlBody = HTML.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
    for (const m of htmlBody.matchAll(/\baria-label="([^"]+)"/g)) {
      assert.ok(Object.hasOwn(ZH, m[1]), `Missing [aria-label] in ZH: ${m[1]}`);
      referenced.add(m[1]);
    }
    for (const m of htmlBody.matchAll(/\bdata-t="([^"]+)"/g)) {
      assert.ok(Object.hasOwn(ZH, m[1]), `Missing [data-t] in ZH: ${m[1]}`);
      referenced.add(m[1]);
    }

    // Static text nodes outside [data-l] blocks (mirroring FIX walker)
    const noDataL = htmlBody
      .replace(/<title>[^<]*<\/title>/g, '')
      .replace(/<div data-l="en"[\s\S]*?<\/div><p class="help" id="exMsg"/g, '<p class="help" id="exMsg"')
      .replace(/<[^>]+data-t="[^"]+"[^>]*>[^<]*<\/[^>]+>/g, '');
    const SKIP_TEXT = new Set(['Language', '語言', 'English', '中文', '−', '+']);
    for (const m of noDataL.matchAll(/>([^<>]+)</g)) {
      const txt = m[1].trim();
      if (!txt || SKIP_TEXT.has(txt)) continue;
      assert.ok(Object.hasOwn(ZH, txt), `Missing static HTML text node in ZH: "${txt}"`);
      referenced.add(txt);
    }

    // JS string literals after ZH declaration
    const jsAfterZh = MAIN_JS.slice(MAIN_JS.indexOf('const ZH={') + zhMatch[0].length);
    for (const m of jsAfterZh.matchAll(/'((?:\\'|[^'])*)'/g)) {
      const s = m[1].replace(/\\'/g, "'");
      if (Object.hasOwn(ZH, s)) referenced.add(s);
    }

    // Every direct T('...') call must exist in ZH
    for (const m of jsAfterZh.matchAll(/\bT\('((?:\\'|[^'])*)'/g)) {
      const s = m[1].replace(/\\'/g, "'");
      assert.ok(Object.hasOwn(ZH, s), `Missing T('${s}') key in ZH`);
      referenced.add(s);
    }

    // Zero dead keys
    const dead = Object.keys(ZH).filter(k => !referenced.has(k));
    assert.deepEqual(dead, [], `Dead / unused ZH keys: ${dead.join(', ')}`);
  });

  it('contains zero Simplified Chinese characters in ZH, #dHelp [data-l="zh"], and #sample-zh', () => {
    const zhHelp = HTML.match(/<div data-l="zh" lang="zh-Hant">([\s\S]*?)<\/div><p class="help" id="exMsg"/)?.[1] || '';
    const sampleZh = extractSample('sample-zh');
    const corpus = Object.values(ZH).join('\n') + '\n' + zhHelp + '\n' + sampleZh;

    // Strictly Simplified-only Hanzi (never valid in Taiwan 繁體中文) + PRC-only UI terms
    const SIMPLIFIED_ONLY = /[简说话时间页码设关闭开启预览储记录过删还复编纯档钮滚钟声颜数长计语实际显隐标题备释补参资问谢欢体国这来为从让请点会当进样给对无发经该读选错满旧换个动连响试么仅称与统]/;
    const hit = corpus.match(SIMPLIFIED_ONLY);
    assert.equal(hit, null, `Found Simplified Chinese character: ${hit?.[0]}`);
    assert.equal(/屏幕|软件|默认|设置/.test(corpus), false, 'Found PRC Simplified terminology');
  });

  it('#dHelp EN and ZH have identical structure and parse() parity on <pre class="ex">', () => {
    const enHelp = HTML.match(/<div data-l="en" lang="en">([\s\S]*?)<\/div><div data-l="zh"/)?.[1];
    const zhHelp = HTML.match(/<div data-l="zh" lang="zh-Hant">([\s\S]*?)<\/div><p class="help" id="exMsg"/)?.[1];
    assert.ok(enHelp && zhHelp);

    const count = (s, re) => (s.match(re) || []).length;
    assert.equal(count(enHelp, /<h3>/g), count(zhHelp, /<h3>/g));
    assert.equal(count(enHelp, /class="fm"/g), count(zhHelp, /class="fm"/g));
    assert.equal(count(enHelp, /<pre class="ex">/g), count(zhHelp, /<pre class="ex">/g));
    assert.equal(count(enHelp, /data-ex/g), count(zhHelp, /data-ex/g));

    const enEx = enHelp.match(/<pre class="ex">([\s\S]*?)<\/pre>/)[1];
    const zhEx = zhHelp.match(/<pre class="ex">([\s\S]*?)<\/pre>/)[1];
    const pe = parse(enEx), pz = parse(zhEx);
    assert.equal(pe.s.length, pz.s.length);
    assert.deepEqual(pe.s.map(s => [s.key, s.at, s.kind, s.rank]), pz.s.map(s => [s.key, s.at, s.kind, s.rank]));
  });

  it('#sample and #sample-zh have identical parse() slide structure, keys, timestamps, cuts & trims', () => {
    const pe = parse(extractSample('sample'));
    const pz = parse(extractSample('sample-zh'));
    assert.equal(pe.s.length, 8);
    assert.equal(pz.s.length, 8);
    assert.deepEqual(
      pe.s.map(s => [s.key, s.at, s.kind, s.rank, s.dir, Boolean(s.after)]),
      pz.s.map(s => [s.key, s.at, s.kind, s.rank, s.dir, Boolean(s.after)])
    );
  });
});

/* ============================================================================
 * 6. WCAG 2.1 Color Contrast Verification (Parsed Directly from index.html CSS)
 * ========================================================================== */
describe('6. WCAG 2.1 contrast ratios across all 5 themes', () => {
  function hexToRgb(hex) {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function blend(fg, bg, alpha) {
    return fg.map((c, i) => c * alpha + bg[i] * (1 - alpha));
  }
  function lum([r, g, b]) {
    const lin = v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }
  function contrast(c1, c2) {
    const l1 = lum(c1), l2 = lum(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function parseVars(block) {
    const vars = {};
    for (const m of block.matchAll(/--([a-z]+):(#[0-9a-fA-F]{3,6})/g)) vars[m[1]] = hexToRgb(m[2]);
    return vars;
  }

  const autoLight = parseVars(HTML.match(/:root\{color-scheme:light dark;([^}]+)\}/)[1]);
  const autoDark = parseVars(HTML.match(/@media \(prefers-color-scheme:dark\)\{:root\{([^}]+)\}\}/)[1]);
  const paper = parseVars(HTML.match(/:root\[data-theme=paper\]\{([^}]+)\}/)[1]);
  const stage = parseVars(HTML.match(/:root\[data-theme=stage\]\{([^}]+)\}/)[1]);
  const contrastTheme = parseVars(HTML.match(/:root\[data-theme=contrast\]\{([^}]+)\}/)[1]);

  const THEMES = { 'auto-light': autoLight, 'auto-dark': autoDark, paper, stage, contrast: contrastTheme };

  it('all active text pairs pass WCAG 2.1 AA (>= 4.5:1) across all 5 themes', () => {
    for (const [name, t] of Object.entries(THEMES)) {
      const nkAlpha = name === 'contrast' ? 1 : 0.72;
      const checks = [
        ['ink on bg', t.ink, t.bg],
        ['dim on bg', t.dim, t.bg],
        ['hit on bg', t.hit, t.bg],
        ['onhit on hit', t.onhit, t.hit],
        ['bg on ink (#next.skip)', t.bg, t.ink],
        ['ink on rest', t.ink, t.rest],
        ['dim on rest', t.dim, t.rest],
        ['ink on fill', t.ink, t.fill],
        ['#nk on rest', blend(t.ink, t.rest, nkAlpha), t.rest],
        ['#nk on fill', blend(t.ink, t.fill, nkAlpha), t.fill],
      ];
      for (const [label, fg, bg] of checks) {
        const cr = contrast(fg, bg);
        assert.ok(cr >= 4.5, `${name} ${label}: ${cr.toFixed(2)} < 4.5`);
      }
    }
  });

  it('all focus rings and upgraded non-text UI indicators pass WCAG 1.4.11 (>= 3.0:1) across all 5 themes', () => {
    for (const [name, t] of Object.entries(THEMES)) {
      const checks = [
        ['default :focus-visible (--hit on --bg)', t.hit, t.bg],
        ['#next:focus-visible (--ink on --bg)', t.ink, t.bg],
        ['#next:focus-visible (--ink on --rest)', t.ink, t.rest],
        ['#next:focus-visible (--ink on --fill)', t.ink, t.fill],
        ['#next.go:focus-visible (--onhit on --hit)', t.onhit, t.hit],
        ['#next.skip:focus-visible (--bg on --ink)', t.bg, t.ink],
        ['#ed border (--dim on --bg)', t.dim, t.bg],
        ['#next>#bar hairline (--dim on --rest)', t.dim, t.rest],
      ];
      for (const [label, fg, bg] of checks) {
        const cr = contrast(fg, bg);
        assert.ok(cr >= 3.0, `${name} ${label}: ${cr.toFixed(2)} < 3.0`);
      }
    }
    // Contrast theme --fill vs --rest and --bg must also be >= 3.0
    assert.ok(contrast(contrastTheme.fill, contrastTheme.rest) >= 3.0, 'contrast --fill vs --rest >= 3.0');
    assert.ok(contrast(contrastTheme.fill, contrastTheme.bg) >= 3.0, 'contrast --fill vs --bg >= 3.0');
  });
});
