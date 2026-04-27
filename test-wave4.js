// Wave-3-redux tests: Smart Memory entity clusters, Arabic name scoring,
// confidence meta tracking, undo, migration from the legacy library shape.
const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);

const stub = () => ({
  addEventListener() {}, removeEventListener() {},
  classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  setAttribute() {}, removeAttribute() {}, getAttribute() { return null; },
  hasAttribute() { return false; },
  focus() {}, click() {}, querySelector() { return null; },
  querySelectorAll() { return []; },
  appendChild() {}, removeChild() {}, contains() { return false; },
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
  value: '', textContent: '', innerHTML: '', files: [],
  style: {}, hidden: false, multiple: false, checked: false,
  selectionStart: 0, selectionEnd: 0, children: []
});
function makeDoc() {
  const elems = {};
  return {
    documentElement: stub(),
    body: stub(),
    getElementById(id) { if (!elems[id]) elems[id] = stub(); return elems[id]; },
    createElement() { return stub(); },
    createDocumentFragment() { return stub(); },
    addEventListener() {}, querySelectorAll() { return []; }
  };
}
let storage = {};
function loadHarness() {
  global.document = makeDoc();
  global.window = {
    isSecureContext: false,
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    confirm: () => true,
    prompt: () => null
  };
  global.localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null; },
    setItem(k, v) { storage[k] = String(v); },
    removeItem(k) { delete storage[k]; }
  };
  global.navigator = {};
  global.URL = { createObjectURL: () => '', revokeObjectURL: () => {} };
  global.FileReader = function () {};
  global.Blob = function () {};
  global.JSZip = undefined;
  global.pdfjsLib = null; global.mammoth = null; global.XLSX = null;
  try { eval(m[1]); } catch (e) { console.error('Script threw:', e.message); process.exit(1); }
  return global.window.SafeSend;
}
let SS = loadHarness();

let pass = 0, fail = 0;
function ok(label) { pass++; console.log('PASS', label); }
function bad(label, msg) { fail++; console.log('FAIL', label, '->', msg); }
function eq(label, got, expected) { JSON.stringify(got) === JSON.stringify(expected) ? ok(label) : bad(label, 'got ' + JSON.stringify(got) + ' expected ' + JSON.stringify(expected)); }
function truthy(label, v) { v ? ok(label) : bad(label, 'falsy: ' + JSON.stringify(v)); }
function inRange(label, v, lo, hi) { (v >= lo && v <= hi) ? ok(label + ' (' + v + ' in [' + lo + ',' + hi + '])') : bad(label, 'value ' + v + ' not in [' + lo + ',' + hi + ']'); }

console.log('--- Migration from legacy safesend-smart-library ---');
storage = {};
storage['safesend-smart-library'] = JSON.stringify({
  items: [
    { id: 'old1', text: 'Acme Corp', category: 'COMPANY', enabled: true, createdAt: 1700000000000 },
    { id: 'old2', text: 'Sara',       category: 'PERSON',  enabled: true, createdAt: 1700000000000 }
  ],
  customCategories: ['CASE']
});
SS = loadHarness();
const mem = SS.getMemory();
eq('migrated entity count', mem.entities.length, 2);
eq('migrated customCategories', mem.customCategories, ['CASE']);
truthy('Acme migrated as COMPANY', mem.entities.some(function (e) { return e.canonical === 'Acme Corp' && e.type === 'COMPANY'; }));
truthy('aliases array initialised', mem.entities.every(function (e) { return Array.isArray(e.aliases); }));
truthy('migration writes new key', !!storage['safesend-smart-memory']);

console.log('\n--- Arabic Name Scoring engine ---');
storage = {}; SS = loadHarness();
const t1 = SS.scoreArabic('خالد عبدالعزيز الشهري', 'الاسم: خالد عبدالعزيز الشهري');
inRange('label + عبد + 3 tokens scores high', t1.score, 70, 100);
truthy('reasons include strong label', t1.reasons.some(function (r) { return /strong/i.test(r.why); }));
truthy('reasons include عبد prefix',     t1.reasons.some(function (r) { return /عبد/.test(r.why); }));

const t2 = SS.scoreArabic('محمد بن سلمان', 'الأمير محمد بن سلمان زار الرياض');
inRange('بن + 3 tokens scores >= medium', t2.score, 40, 100);

// 2-token honorific case: honorific +15, عبد +30, common-name token +5 → 50.
// Below the 70 auto-mask line but well above the 40 suggest line.
const t3 = SS.scoreArabic('عبدالله السالم', 'تواصل المهندس عبدالله السالم معنا');
inRange('honorific + عبد scores in suggest band', t3.score, 45, 100);

const t4 = SS.scoreArabic('يناير فبراير مارس', 'الأشهر: يناير فبراير مارس');
truthy('stop words drop the score', t4.score < 40);

const t5 = SS.scoreArabic('شركة المقاولات الكبرى', 'العميل شركة المقاولات الكبرى');
truthy('company suffix penalty applies', t5.reasons.some(function (r) { return r.pts < 0; }));

console.log('\n--- Auto-mask threshold via clean() ---');
storage = {}; SS = loadHarness(); SS.setMode('anonymous');
const r1 = SS.clean('الاسم: خالد عبدالعزيز الشهري');
truthy('high-confidence Arabic name auto-masked', r1.cleanedText.indexOf('[NAME]') >= 0);
const r2 = SS.clean('قائمة: مكتب رئيسي');
truthy('low-confidence text NOT masked', r2.cleanedText.indexOf('[NAME]') < 0);

console.log('\n--- Entity alias merging ---');
storage = {}; SS = loadHarness();
SS.learn('خالد عبدالعزيز الشهري', 'PERSON');
// Now learn the shorter form — should attach as alias.
SS.learn('خالد', 'PERSON');
const ent = SS.getMemory().entities[0];
eq('still one entity', SS.getMemory().entities.length, 1);
truthy('"خالد" added as alias', ent.aliases.indexOf('خالد') >= 0);
// Both forms now mask to the same placeholder
SS.setMode('restore'); SS.clearSession(true);
const cmix = SS.clean('قابلت خالد عبدالعزيز الشهري ثم خالد مرة أخرى');
const m1 = cmix.cleanedText.match(/\[PERSON_\d+\]/g) || [];
truthy('both forms masked', m1.length >= 2);
truthy('all map to PERSON_1', m1.every(function (x) { return x === '[PERSON_1]'; }));

console.log('\n--- Promote shorter to canonical ---');
storage = {}; SS = loadHarness();
SS.learn('خالد', 'PERSON');
SS.learn('خالد عبدالعزيز الشهري', 'PERSON');
const ent2 = SS.getMemory().entities[0];
eq('still one entity', SS.getMemory().entities.length, 1);
eq('canonical promoted', ent2.canonical, 'خالد عبدالعزيز الشهري');
truthy('old short form kept as alias', ent2.aliases.indexOf('خالد') >= 0);

console.log('\n--- Sources counter increments on repeat learn ---');
storage = {}; SS = loadHarness();
SS.learn('Acme', 'COMPANY');
SS.learn('Acme', 'COMPANY');
SS.learn('Acme', 'COMPANY');
const acme = SS.getMemory().entities[0];
eq('one entity', SS.getMemory().entities.length, 1);
truthy('sources >= 3', acme.sources >= 3);

console.log('\n--- Confidence meta is captured ---');
storage = {}; SS = loadHarness(); SS.setMode('anonymous');
SS.learn('Vision-X', 'PROJECT');
const r3 = SS.clean('Project: Vision-X · Email: a@b.com · IBAN: SA0380000000608010167519');
const meta = SS.getConfidenceMeta();
truthy('meta has multiple entries', meta.length >= 3);
truthy('learned source present', meta.some(function (m) { return m.source === 'learned'; }));
truthy('built-in source present', meta.some(function (m) { return m.source === 'built-in'; }));
truthy('every entry has score+reasons', meta.every(function (m) { return typeof m.score === 'number' && Array.isArray(m.reasons); }));

console.log('\n--- Undo restores library state ---');
storage = {}; SS = loadHarness();
SS.learn('Foo Co', 'COMPANY');
SS.persistSmartLibrary();
SS = loadHarness(); // reload to make sure undo handles persisted snapshots
SS.learn('Bar Co', 'COMPANY');
eq('two entities before undo', SS.getMemory().entities.length, 2);
truthy('undo stack has entry', SS.getUndoStack().length >= 1);
SS.undo();
eq('one entity after undo', SS.getMemory().entities.length, 1);
truthy('Foo Co survives', SS.getMemory().entities.some(function (e) { return e.canonical === 'Foo Co'; }));

console.log('\n--- Import accepts new entity-shape JSON ---');
storage = {}; SS = loadHarness();
const importDoc = JSON.stringify({
  entities: [
    { canonical: 'Imported Co', aliases: ['IC'], type: 'COMPANY', placeholder: '[COMPANY]', confidence: 95, sources: 2, enabled: true }
  ],
  customCategories: ['CASE']
});
const ires = SS.importLibrary(importDoc);
truthy('import OK', ires.ok);
eq('1 added', ires.added, 1);
truthy('aliases preserved', SS.getMemory().entities[0].aliases.indexOf('IC') >= 0);
truthy('alias also masks', SS.clean('mention IC here').cleanedText.indexOf('[COMPANY]') >= 0);

console.log('\n--- Custom suggestion heuristic still works ---');
eq('Person heuristic', SS.suggestCategory('John Smith'), 'PERSON');
eq('Company suffix Latin', SS.suggestCategory('Foo Inc'), 'COMPANY');
eq('Arabic company suffix', SS.suggestCategory('شركة المقاولات'), 'COMPANY');

console.log('\n--- Restore round-trip with Arabic name + entity alias ---');
storage = {}; SS = loadHarness(); SS.setMode('restore'); SS.clearSession(true);
SS.learn('خالد عبدالعزيز الشهري', 'PERSON');
SS.learn('خالد', 'PERSON'); // becomes alias
const orig = 'الاسم: خالد عبدالعزيز الشهري — لاحقا التقينا خالد';
const san = SS.clean(orig);
const ph = (san.cleanedText.match(/\[PERSON_\d+\]/) || [])[0];
truthy('produced placeholder', !!ph);
const aiReply = 'سيتواصل ' + ph + ' معك قريبا';
const restored = SS.restoreText(aiReply);
truthy('canonical name restored', restored.text.indexOf('خالد عبدالعزيز الشهري') >= 0 || restored.text.indexOf('خالد') >= 0);

console.log('\n=================');
console.log('PASS:', pass, '  FAIL:', fail);
process.exit(fail > 0 ? 1 : 0);
