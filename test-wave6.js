// Wave 6 — pre-launch fixes:
//   FIX 1 (visibility-pause idle timer)
//   FIX 3 (bulk double-click guard)
// Both new behaviors are exposed via test hooks on window.SafeSend.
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
  selectionStart: 0, selectionEnd: 0, children: [], dataset: {}
});
function makeDoc() {
  const elems = {};
  return {
    documentElement: stub(),
    body: stub(),
    hidden: false,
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

console.log('--- FIX 1: visibility-pause idle timer ---');
storage = {}; SS = loadHarness();
SS.setMode('restore'); SS.clearSession(true);
SS.clean('Customer: Ahmed');                             // creates a session
truthy('session active after sanitize', SS.getSession().active);
falsy('not paused initially', SS.isSessionPaused());

// Backdate lastActivity to 25 minutes ago — well within the 30-min window.
const sessRef = SS.getSession();
sessRef.lastActivity = Date.now() - (25 * 60 * 1000);

// Simulate user switching away to ChatGPT tab.
SS.simulateVisibility(true);
truthy('paused after tab hides', SS.isSessionPaused());

// While hidden, even if MORE wall-clock time passes, the session must NOT
// be auto-cleared. Push lastActivity another 10 minutes back (now 35 min).
sessRef.lastActivity = Date.now() - (35 * 60 * 1000);
truthy('still paused while tab hidden', SS.isSessionPaused());
truthy('session still active despite > 30 min of wall clock', SS.getSession().active);
truthy('mappings preserved', Object.keys(SS.getSession().mappings).length > 0);

// User returns. Pause clears + lastActivity resets to "now".
SS.simulateVisibility(false);
falsy('not paused after tab returns', SS.isSessionPaused());
const elapsedSinceReset = Date.now() - SS.getSession().lastActivity;
truthy('lastActivity reset to fresh window on return', elapsedSinceReset < 1000);
truthy('session still active', SS.getSession().active);

console.log('\n--- FIX 1: visibility hook is a no-op when no active session ---');
storage = {}; SS = loadHarness();
SS.setMode('anonymous'); SS.clearSession(true);
SS.simulateVisibility(true);
truthy('paused flag still flips', SS.isSessionPaused());
SS.simulateVisibility(false);
falsy('paused clears', SS.isSessionPaused());
// And no session was magically created.
falsy('no session resurrected', SS.getSession().active);

console.log('\n--- FIX 3: bulk double-click guard ---');
storage = {}; SS = loadHarness();
// Pre-set the in-flight flag, then call processBulkAll. The guard should
// short-circuit on entry — the flag stays exactly as we set it, no internal
// state changes, no exceptions thrown.
SS._setBulkProcessing(true);
truthy('flag set true (precondition)', SS._bulkProcessing());
let threw = false;
try { SS._runBulkAll(); } catch (e) { threw = true; }
falsy('runBulkAll did not throw', threw);
truthy('flag still true (no-op short-circuit)', SS._bulkProcessing());

// Now reset and verify the flag normally toggles back.
SS._setBulkProcessing(false);
falsy('flag back to false', SS._bulkProcessing());

console.log('\n--- FIX 3: a real call from idle state proceeds (no-op only when busy) ---');
// With bulkProcessing = false and no items in queue, processBulkAll runs the
// inner next() once and immediately hits idx >= bulkFiles.length (length 0),
// exits, and resets bulkProcessing to false. We just verify it doesn't get
// stuck in true state.
SS._setBulkProcessing(false);
SS._runBulkAll();
falsy('flag is false after empty-queue run', SS._bulkProcessing());

console.log('\n=================');
console.log('PASS:', pass, '  FAIL:', fail);
process.exit(fail > 0 ? 1 : 0);
