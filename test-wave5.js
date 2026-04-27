// Wave 5 — boundary tests for the lookbehind-emulation rewrite.
// The previous build used regex (?<!...) lookbehinds which broke on Safari
// pre-16.4. They have been stripped from the regex literals and replaced
// with manual offset-based checks inside the replace callbacks. This suite
// pins the boundary semantics so a future refactor can't silently regress.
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
  scrollIntoView() {},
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
function falsy(label, v)  { !v ? ok(label) : bad(label, 'truthy: ' + JSON.stringify(v)); }

console.log('--- Source must contain NO lookbehind assertions ---');
const lookbehindHits = (html.match(/\(\?<[!=]/g) || []).length;
eq('zero (?<! or (?<= in source', lookbehindHits, 0);

console.log('\n--- noPlus on AADHAAR ---');
SS.setMode('anonymous'); SS.clearSession(true);
// The 12 digits inside a Saudi-style "+9665 1234 5678" must NOT be tagged
// as Aadhaar — that was the original reason for the (?<!\+) lookbehind.
const r1 = SS.clean('Phone: +9665 1234 5678 something');
eq('no AADHAAR after +', (r1.counts.AADHAAR || 0), 0);
truthy('it IS picked up by the ME phone pattern', (r1.counts.PHONE || 0) >= 1);

const r2 = SS.clean('Aadhaar: 1234 5678 9012');
eq('plain Aadhaar still detected', r2.counts.AADHAAR, 1);

console.log('\n--- noDigit on TAX_ID (11 digits, no digit on either side) ---');
SS.clearSession(true);
const r3 = SS.clean('Reference 12345678901 follows');         // exactly 11
eq('11 digits → TAX_ID', r3.counts.TAX_ID, 1);
SS.clearSession(true);
const r4 = SS.clean('Reference 123456789012 follows');        // 12 digits
eq('12 digits → no TAX_ID (digit on right)', (r4.counts.TAX_ID || 0), 0);
SS.clearSession(true);
const r5 = SS.clean('Reference 9123456789012 follows');       // 13 digits
// Position 0..1 each fail one boundary. No valid TAX_ID match.
eq('13 digits → no TAX_ID', (r5.counts.TAX_ID || 0), 0);

console.log('\n--- noDigit on Saudi local PHONE ---');
SS.clearSession(true);
const r6 = SS.clean('Call 0512345678 today');
eq('Saudi local detected', r6.counts.PHONE, 1);
SS.clearSession(true);
const r7 = SS.clean('Order 90512345678X complete');           // digit before
eq('digit-prefixed Saudi NOT detected', (r7.counts.PHONE || 0), 0);

console.log('\n--- noDigit on FR phone (digit before "+33" must not match) ---');
SS.clearSession(true);
const r8 = SS.clean('Tel: +33 1 23 45 67 89');
eq('FR phone detected', r8.counts.PHONE, 1);
SS.clearSession(true);
const r9 = SS.clean('serial 9+33 1 23 45 67 89');
eq('digit before "+33" → no PHONE match', (r9.counts.PHONE || 0), 0);

console.log('\n--- noDigit on INSEE / Saudi ID ---');
SS.clearSession(true);
const r10 = SS.clean('INSEE 123456789012345 noted');          // exactly 15
eq('15-digit INSEE detected', r10.counts.INSEE, 1);
SS.clearSession(true);
const r11 = SS.clean('Iqama: 2123456789');
eq('10-digit Saudi ID detected', r11.counts.ID, 1);
SS.clearSession(true);
const r12 = SS.clean('order 92123456789X');                   // digit before
eq('digit-prefixed Saudi ID NOT detected', (r12.counts.ID || 0), 0);

console.log('\n--- noWord on LABEL_RE (label must not be glued to a preceding letter) ---');
SS.clearSession(true);
const r13 = SS.clean('Customer: Ahmed');
eq('clean label fires', r13.counts.NAME, 1);
SS.clearSession(true);
const r14 = SS.clean('xCustomer: Ahmed');
// "xCustomer" is glued — label must not fire. NAME must remain 0.
eq('label glued to preceding letter does NOT fire', (r14.counts.NAME || 0), 0);

console.log('\n--- noWord on HONORIFIC_PREFIX_RE ---');
SS.clearSession(true);
const r15 = SS.clean('Met with Mr. Smith yesterday');
eq('honorific fires', r15.counts.NAME, 1);
SS.clearSession(true);
const r16 = SS.clean('xMr. Smith showed up');
// "xMr" is glued — must not fire.
eq('honorific glued to a letter does NOT fire', (r16.counts.NAME || 0), 0);

console.log('\n--- noWordNoUnderscore on smartRegex (Smart Learn boundaries) ---');
storage = {}; SS = loadHarness();
SS.learn('John', 'PERSON');
const r17 = SS.clean('John met Johnson at Johnsville');
truthy('"John " masked', r17.cleanedText.indexOf('[PERSON] met') >= 0);
truthy('"Johnson" untouched', r17.cleanedText.indexOf('Johnson') >= 0);
truthy('"Johnsville" untouched', r17.cleanedText.indexOf('Johnsville') >= 0);

const r18 = SS.clean('xJohn never seen before');
// "xJohn" — letter on the left, must NOT mask.
truthy('"xJohn" left untouched', r18.cleanedText.indexOf('xJohn') >= 0);

console.log('\n=================');
console.log('PASS:', pass, '  FAIL:', fail);
process.exit(fail > 0 ? 1 : 0);
