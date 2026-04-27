// Wave 3 — Smart Learn coverage. Drives the inline IIFE through window.SafeSend
// and exercises selection/classify/re-sanitize, persistence, import/export,
// custom categories, context rules, restore round-trip, auto-detect.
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
  appendChild() {}, removeChild() {},
  contains() { return false; },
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
global.document = makeDoc();
let storage = {};
global.window = {
  isSecureContext: false,
  matchMedia: () => ({ matches: false }),
  addEventListener() {},
  confirm() { return true; },
  prompt() { return null; }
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
global.pdfjsLib = null;
global.mammoth = null;
global.XLSX = null;

function loadHarness() {
  global.document = makeDoc();
  global.window.SafeSend = undefined;
  try { eval(m[1]); } catch (e) { console.error('Script threw:', e.message); process.exit(1); }
  return global.window.SafeSend;
}
let SS = loadHarness();

let pass = 0, fail = 0;
function ok(label) { pass++; console.log('PASS', label); }
function bad(label, msg) { fail++; console.log('FAIL', label, '->', msg); }
function eq(label, got, expected) { JSON.stringify(got) === JSON.stringify(expected) ? ok(label) : bad(label, 'got ' + JSON.stringify(got) + ' expected ' + JSON.stringify(expected)); }
function truthy(label, v) { v ? ok(label) : bad(label, 'falsy: ' + JSON.stringify(v)); }
function falsy(label, v) { !v ? ok(label) : bad(label, 'truthy: ' + JSON.stringify(v)); }

console.log('--- Auto-detect category ---');
eq('Person: "Mohammed Ahmed"', SS.suggestCategory('Mohammed Ahmed'), 'PERSON');
eq('Person: "John Smith"', SS.suggestCategory('John Smith'), 'PERSON');
eq('Company: "Acme Corp Ltd"', SS.suggestCategory('Acme Corp Ltd'), 'COMPANY');
eq('Company: "Al-Emaar للمقاولات"', SS.suggestCategory('Al-Emaar للمقاولات'), 'COMPANY');
eq('Company: "Foo Inc"', SS.suggestCategory('Foo Inc'), 'COMPANY');
eq('Number: "EMP-2847"', SS.suggestCategory('EMP-2847'), 'NUMBER');
eq('Number: "PRJ123"', SS.suggestCategory('PRJ123'), 'NUMBER');
eq('Custom fallback', SS.suggestCategory('blah blah blah blah blah blah blah'), 'CUSTOM');

console.log('\n--- Selection → classification → re-sanitization ---');
SS.clearLibrary(); SS.setMode('anonymous'); SS.clearSession(true);
SS.learn('Acme Corp', 'COMPANY');
let r1 = SS.clean('We met with Acme Corp yesterday.');
truthy('Acme Corp masked as [COMPANY]', r1.cleanedText.indexOf('[COMPANY]') >= 0);
truthy('original text gone', r1.cleanedText.indexOf('Acme Corp') < 0);

SS.setMode('restore'); SS.clearSession(true);
let r2 = SS.clean('First mention: Acme Corp. Then later: Acme Corp again.');
truthy('Restore mode produces [COMPANY_1]', r2.cleanedText.indexOf('[COMPANY_1]') >= 0);
truthy('Repeat → same [COMPANY_1]', /\[COMPANY_1\][\s\S]*\[COMPANY_1\]/.test(r2.cleanedText));
eq('mappings has one entry', Object.keys(SS.getSession().mappings).length, 1);

console.log('\n--- Word boundary protects substrings ---');
SS.clearLibrary(); SS.setMode('anonymous');
SS.learn('John', 'PERSON');
let r3 = SS.clean('John met Johnson at the Johnsville junction.');
truthy('"John " masked', r3.cleanedText.indexOf('[PERSON] met') >= 0);
truthy('"Johnson" preserved', r3.cleanedText.indexOf('Johnson') >= 0);
truthy('"Johnsville" preserved', r3.cleanedText.indexOf('Johnsville') >= 0);

console.log('\n--- Custom category ---');
SS.clearLibrary(); SS.setMode('restore'); SS.clearSession(true);
SS.learn('Vision-X', 'PROJECT');
SS.learn('Case 4421', 'case');  // case-insensitive normalization
let r4 = SS.clean('Project: Vision-X kicks off. Reference: Case 4421.');
truthy('Vision-X → [PROJECT_1]', r4.cleanedText.indexOf('[PROJECT_1]') >= 0);
truthy('Case 4421 → [CASE_1]', r4.cleanedText.indexOf('[CASE_1]') >= 0);
truthy('CASE custom category registered', SS.getLibrary().customCategories.indexOf('CASE') >= 0);

console.log('\n--- Context rule (label-based learning) ---');
SS.clearLibrary(); SS.setMode('anonymous');
SS.learn('Mohammed Ahmed', 'PERSON', 'Manager:');
let r5 = SS.clean('Manager: Khalid Al-Subaie\nReport prepared by Mohammed Ahmed.');
truthy('original learned name still tagged', r5.cleanedText.indexOf('Mohammed Ahmed') < 0);
// Context rule: "Manager:" prefix triggers PERSON capture for the value that follows.
truthy('context rule masks value after "Manager:"', /Manager:\s*\[PERSON\]/.test(r5.cleanedText) || r5.cleanedText.indexOf('Khalid') < 0);

console.log('\n--- Library persistence (storage round-trip) ---');
SS.clearLibrary();
SS.learn('Acme', 'COMPANY');
SS.learn('Sara', 'PERSON');
SS.persistSmartLibrary();
const persisted = storage['safesend-smart-memory'];
truthy('storage key written', !!persisted);
// Reload the script; storage stays. Library should rehydrate.
SS = loadHarness();
const lib = SS.getLibrary();
eq('items count survives reload', lib.items.length, 2);
truthy('Acme survives', lib.items.some(function (i) { return i.text === 'Acme'; }));
truthy('Sara survives', lib.items.some(function (i) { return i.text === 'Sara'; }));
// And it actually masks after reload:
let r6 = SS.clean('Hi Sara at Acme.');
truthy('post-reload Sara masked', r6.cleanedText.indexOf('[PERSON]') >= 0);
truthy('post-reload Acme masked', r6.cleanedText.indexOf('[COMPANY]') >= 0);

console.log('\n--- Export / import ---');
SS.clearLibrary();
SS.learn('Foo Co', 'COMPANY');
SS.learn('Bar Project', 'PROJECT');
const exported = SS.exportLibrary();
truthy('exported is JSON string', typeof exported === 'string' && exported.indexOf('Foo Co') > 0);
SS.clearLibrary();
eq('library cleared', SS.getLibrary().items.length, 0);
const imp = SS.importLibrary(exported);
truthy('import OK', imp.ok);
eq('items round-tripped', SS.getLibrary().items.length, 2);
truthy('Foo Co masked after import', SS.clean('We met Foo Co.').cleanedText.indexOf('[COMPANY]') >= 0);

console.log('\n--- Restore Mode round-trip with Smart Learn ---');
SS.setMode('restore'); SS.clearSession(true); SS.clearLibrary();
SS.learn('Al-Emaar', 'COMPANY');
SS.learn('Mohammed Ahmed', 'PERSON');
const original = 'Manager: Mohammed Ahmed\nClient: Al-Emaar\nEmail: ma@al-emaar.com';
const sanitized = SS.clean(original);
truthy('learned company → [COMPANY_1]', sanitized.cleanedText.indexOf('[COMPANY_1]') >= 0);
truthy('learned person → [PERSON_1]', sanitized.cleanedText.indexOf('[PERSON_1]') >= 0);
const aiReply = 'Following up on ' + (sanitized.cleanedText.match(/\[PERSON_1\]/) || [''])[0] + ' at ' + (sanitized.cleanedText.match(/\[COMPANY_1\]/) || [''])[0] + ' regarding the contract.';
const restored = SS.restoreText(aiReply);
truthy('restored has Mohammed Ahmed', restored.text.indexOf('Mohammed Ahmed') >= 0);
truthy('restored has Al-Emaar', restored.text.indexOf('Al-Emaar') >= 0);
eq('matched=2', restored.matched, 2);

console.log('\n--- Smart Learn runs BEFORE built-in regex (precedence) ---');
SS.setMode('anonymous'); SS.clearLibrary();
// Phone-like number that user explicitly classified differently:
SS.learn('0512345678', 'NUMBER');
const r7 = SS.clean('Call 0512345678 anytime.');
truthy('learned wins → [NUMBER]', r7.cleanedText.indexOf('[NUMBER]') >= 0);
truthy('NOT tagged as [PHONE]', r7.cleanedText.indexOf('[PHONE]') < 0);

console.log('\n--- Multilingual: Arabic ---');
SS.clearLibrary();
SS.learn('شركة المقاولات', 'COMPANY');
const r8 = SS.clean('تواصلنا مع شركة المقاولات اليوم.');
truthy('Arabic phrase masked', r8.cleanedText.indexOf('[COMPANY]') >= 0);
truthy('original Arabic gone', r8.cleanedText.indexOf('شركة المقاولات') < 0);

console.log('\n--- Disable item temporarily ---');
// Wipe storage so earlier tests don't leak into the persist+reload cycle.
storage = {};
SS = loadHarness();
SS.learn('TopSecret', 'CUSTOM');
truthy('enabled item masks', SS.clean('mention TopSecret here').cleanedText.indexOf('[CUSTOM]') >= 0);
// Find the entry by text rather than index so it works regardless of ordering.
// Mutate the live entity in memory (the .items shim only reflects entities).
var live = SS.getMemory().entities.filter(function (e) { return e.canonical === 'TopSecret'; })[0];
live.enabled = false;
SS.persistSmartLibrary();
SS = loadHarness(); // rehydrate from storage; loadSmartLibrary rebuilds the regex
truthy('disabled item NOT masked', SS.clean('mention TopSecret here').cleanedText.indexOf('[CUSTOM]') < 0);

console.log('\n--- Detect context label heuristic ---');
eq('detects "Manager:"', SS.detectContextLabel('Manager: Sara', 9), 'Manager:');
eq('detects Arabic label "العميل:"', SS.detectContextLabel('العميل: محمد', 8), 'العميل:');
eq('returns null when no label', SS.detectContextLabel('hello world', 5), null);

console.log('\n=================');
console.log('PASS:', pass, '  FAIL:', fail);
process.exit(fail > 0 ? 1 : 0);
