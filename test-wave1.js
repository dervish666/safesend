// Wave 1 regression + new pattern tests. Loads index.html, evaluates the inline
// script, exposes clean()/luhnCheck()/validCardNumber(), runs assertions.
const fs = require('fs');
const html = fs.readFileSync('index.html', 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);

const stub = () => ({
  addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} },
  setAttribute() {}, removeAttribute() {}, getAttribute() { return null; },
  focus() {}, value: '', textContent: '', innerHTML: '', files: [],
  style: {}, appendChild() {}, removeChild() {}
});
global.document = {
  documentElement: stub(),
  getElementById: () => stub(),
  createElement: () => stub(),
  body: stub(),
  addEventListener() {}
};
global.window = { isSecureContext: false, matchMedia: () => ({ matches: false }), addEventListener() {} };
global.localStorage = { getItem() { return null; }, setItem() {} };
global.navigator = {};
global.URL = { createObjectURL() { return ''; }, revokeObjectURL() {} };
global.FileReader = function () {};
global.Blob = function () {};
global.pdfjsLib = null;
global.mammoth = null;
global.XLSX = null;

// Inject the exports right before the IIFE closes — this preserves function-
// hoisting (validCardNumber is referenced from the PATTERNS array at the top
// of the IIFE, before its `function` line is reached at runtime).
const code = m[1].replace(
  /\}\)\(\);\s*$/,
  'global.__exposed = { clean: clean, luhnCheck: luhnCheck, validCardNumber: validCardNumber }; })();'
);

try { eval(code); } catch (e) { console.error('Script threw:', e.message); process.exit(1); }

const { clean, luhnCheck, validCardNumber } = global.__exposed;
if (!clean) { console.error('clean() not exposed'); process.exit(1); }

let pass = 0, fail = 0;
function check(label, input, expectations) {
  const r = clean(input);
  const errors = [];
  for (const [key, expected] of Object.entries(expectations.counts || {})) {
    const got = r.counts[key] || 0;
    if (got !== expected) errors.push(`expected ${key}=${expected} got ${got}`);
  }
  if (expectations.contains) {
    for (const s of expectations.contains) {
      if (!r.cleanedText.includes(s)) errors.push(`output missing '${s}'`);
    }
  }
  if (expectations.notContains) {
    for (const s of expectations.notContains) {
      if (r.cleanedText.includes(s)) errors.push(`output should NOT contain '${s}'`);
    }
  }
  if (errors.length === 0) { pass++; console.log('PASS', label); }
  else {
    fail++;
    console.log('FAIL', label);
    console.log('     in: ', JSON.stringify(input));
    console.log('     out:', JSON.stringify(r.cleanedText));
    console.log('     counts:', JSON.stringify(r.counts));
    console.log('     errors:', errors.join('; '));
  }
}

console.log('--- Luhn algorithm ---');
const luhnCases = [
  ['4111111111111111', true,  'Visa test card'],
  ['5500000000000004', true,  'Mastercard test'],
  ['340000000000009',  true,  'Amex test'],
  ['6011000000000004', true,  'Discover test'],
  ['4111111111111112', false, 'invalid Visa (last digit changed)'],
  ['1234567890123456', false, 'random 16 digits'],
];
for (const [num, expected, label] of luhnCases) {
  const got = luhnCheck(num);
  if (got === expected) { pass++; console.log('PASS Luhn:', label); }
  else { fail++; console.log('FAIL Luhn:', label, 'expected', expected, 'got', got); }
}

console.log('\n--- Card validation (Luhn + BIN) ---');
check('Visa with spaces (valid)',     'Card: 4111 1111 1111 1111', { counts:{CARD:1}, contains:['[CARD]'] });
check('Mastercard valid',             'Pay with 5500 0000 0000 0004 today', { counts:{CARD:1}, contains:['[CARD]'] });
check('Amex valid (15 digits)',       'AMEX 3400 000000 00009',  { counts:{CARD:1}, contains:['[CARD]'] });
check('Random 16 digits NOT card',    'Order 1234567890123456 shipped', { counts:{CARD:0}, contains:['1234567890123456'] });
check('Random 13 digits NOT card',    'Tracking 1234567890123', { counts:{CARD:0}, contains:['1234567890123'] });
check('Invalid Luhn NOT card',        'Card 4111 1111 1111 1112', { counts:{CARD:0}, notContains:['[CARD]'] });

console.log('\n--- US SSN ---');
check('Valid SSN',                    'SSN: 123-45-6789',         { counts:{SSN:1}, contains:['[SSN]'] });
check('Invalid SSN starts 9XX',       'SSN: 987-65-4321',         { counts:{SSN:0}, contains:['987-65-4321'] });
check('Invalid SSN 666',              'SSN: 666-12-3456',         { counts:{SSN:0}, contains:['666-12-3456'] });
check('Invalid SSN 000',              'SSN: 000-12-3456',         { counts:{SSN:0}, contains:['000-12-3456'] });

console.log('\n--- US EIN ---');
check('Valid EIN',                    'EIN: 12-3456789',          { counts:{EIN:1}, contains:['[EIN]'] });

console.log('\n--- UK NIN ---');
check('NIN compact',                  'NIN: AB123456C',           { counts:{NIN:1}, contains:['[NIN]'] });
check('NIN with spaces',              'NIN: AB 12 34 56 C',       { counts:{NIN:1}, contains:['[NIN]'] });

console.log('\n--- IBAN (5 countries) ---');
check('Saudi IBAN',                   'IBAN: SA0380000000608010167519', { counts:{IBAN:1}, contains:['[IBAN]'] });
check('German IBAN with spaces',      'IBAN: DE89 3704 0044 0532 0130 00', { counts:{IBAN:1}, contains:['[IBAN]'] });
check('UK IBAN compact',              'IBAN: GB82WEST12345698765432', { counts:{IBAN:1}, contains:['[IBAN]'] });
check('French IBAN',                  'IBAN: FR1420041010050500013M02606', { counts:{IBAN:1}, contains:['[IBAN]'] });
check('Brazil IBAN',                  'IBAN: BR1800360305000010009795493C1', { counts:{IBAN:1}, contains:['[IBAN]'] });

console.log('\n--- Phones (regional) ---');
check('US phone (parens)',            'Call (415) 555-0123 today',     { counts:{PHONE:1}, contains:['[PHONE]'] });
check('US phone (+1)',                'Call +1-415-555-0123 today',    { counts:{PHONE:1}, contains:['[PHONE]'] });
check('UK mobile',                    'Phone: 07700 900123',           { counts:{PHONE:1}, contains:['[PHONE]'] });
check('UK mobile +44',                'Phone: +44 7700 900123',        { counts:{PHONE:1}, contains:['[PHONE]'] });
check('France phone',                 'Tel: +33 1 23 45 67 89',        { counts:{PHONE:1}, contains:['[PHONE]'] });
check('India phone',                  'Mobile: +91 98765 43210',       { counts:{PHONE:1}, contains:['[PHONE]'] });
check('Saudi local',                  'Phone: 0512345678',             { counts:{PHONE:1}, contains:['[PHONE]'] });
check('UAE phone',                    'WhatsApp: +971 50 123 4567',    { counts:{PHONE:1}, contains:['[PHONE]'] });

console.log('\n--- Other identifiers ---');
check('Brazil CPF',                   'CPF: 123.456.789-01',  { counts:{CPF:1}, contains:['[CPF]'] });
check('Brazil CNPJ',                  'CNPJ: 12.345.678/0001-95', { counts:{CNPJ:1}, contains:['[CNPJ]'] });
check('India PAN',                    'PAN: ABCDE1234F',      { counts:{PAN:1}, contains:['[PAN]'] });
check('India Aadhaar',                'Aadhaar: 1234 5678 9012', { counts:{AADHAAR:1}, contains:['[AADHAAR]'] });
check('US ZIP',                       'San Francisco, CA 94103', { counts:{ZIP:1}, contains:['[ZIP]'] });
check('US ZIP+4',                     'San Francisco, CA 94103-1234', { counts:{ZIP:1}, contains:['[ZIP]'] });
check('UK postcode',                  'London SW1A 1AA',      { counts:{POSTCODE:1}, contains:['[POSTCODE]'] });
check('VAT German',                   'VAT: DE123456789',     { counts:{VAT:1}, contains:['[VAT]'] });

console.log('\n--- Existing patterns regression ---');
// "Contact" is a NAME label, but EMAIL runs first → value capture starts at
// '[EMAIL]' and the bracket-exclusion in the value class correctly drops the
// NAME match. Net result: EMAIL=1, NAME=0. (We test that explicitly here so
// any future regression in pass ordering would surface.)
check('Email after label',            'Contact: jane@example.com', { counts:{EMAIL:1, NAME:0} });
check('Date',                         'Born on 12/05/1990',    { counts:{DATE:1} });
check('Saudi national ID',            'Iqama: 2123456789',     { counts:{ID:1} });

console.log('\n--- Name detection regression ---');
check('Multiple names with connectors','Customer: John Smith, Jane Doe and Bob', { counts:{NAME:3} });
check('Arabic honorific',             'اجتمعنا مع السيد محمد أمس', { counts:{NAME:1} });
check('CJK suffix',                   '田中太郎様が来店した',       { counts:{NAME:1} });
check('Lowercase no false positive',  'Dr the patient has arrived', { counts:{NAME:0} });

console.log('\n--- Mixed full doc ---');
check('Full mixed PII',
  'Name: John Doe\nSSN: 123-45-6789\nIBAN: DE89 3704 0044 0532 0130 00\nCard: 4111 1111 1111 1111\nPhone: +1-415-555-0123\nEmail: john@acme.com\nDOB: 12/05/1985',
  { counts:{ NAME:1, SSN:1, IBAN:1, CARD:1, PHONE:1, EMAIL:1, DATE:1 } });

console.log('\n=================');
console.log('PASS:', pass, '   FAIL:', fail);
process.exit(fail > 0 ? 1 : 0);
