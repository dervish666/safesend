# SafeSend

**Mask before. Restore after.**

SafeSend detects and masks sensitive data — names, IBANs, SSNs, credit cards,
phone numbers, emails, national IDs, and more — before you paste it into
ChatGPT, Claude, Gemini, or any other LLM. After the AI replies, paste the
response back and SafeSend swaps the originals back in.

It runs entirely in your browser. There are no servers, no accounts, no
telemetry, and no network calls at runtime.

---

## Why

Most "AI privacy" tools either send your data to their cloud, lock you to a
single chatbot, or require an engineering team to deploy. SafeSend is a single
HTML file you can open from disk or host on GitHub Pages. Lawyers,
accountants, doctors, and engineers who can't legally paste client data into
ChatGPT now have a way to use modern AI without crossing that line.

---

## Try it

Open `index.html` in any modern browser, or visit the hosted page.

1. Paste text (or drop a `.txt` / `.docx` / `.pdf` / `.xlsx` file).
2. Click **Sanitize Now**.
3. Copy the masked text into the AI of your choice.
4. (Optional) Switch to **Restore Mode** first if you want round-trip
   placeholders. After the AI replies, paste its response into the **Restore**
   tab — original values snap back inline.

---

## What it detects

Built-in patterns (validated where possible):

| Type        | Notes                                                          |
| ----------- | -------------------------------------------------------------- |
| `IBAN`      | All countries, with or without spaces                          |
| `CARD`      | Luhn + BIN-validated (Visa / MC / Amex / Discover / JCB / UPI) |
| `SSN`       | US, with first-group validation                                |
| `EIN`       | US                                                             |
| `NIN`       | UK National Insurance                                          |
| `PAN`       | India                                                          |
| `AADHAAR`   | India                                                          |
| `INSEE`     | France                                                         |
| `CPF/CNPJ`  | Brazil                                                         |
| `VAT`       | EU member states                                               |
| `ID`        | Saudi national ID / Iqama                                      |
| `TAX_ID`    | Germany 11-digit                                               |
| `PHONE`     | Regional formats (US, UK, FR, DE, IN, BR, RU, JP, KR, MENA)    |
| `EMAIL`     | RFC-ish                                                        |
| `ZIP`       | US                                                             |
| `POSTCODE`  | UK                                                             |
| `DATE`      | DD/MM/YYYY, YYYY-MM-DD                                         |
| `NAME`      | Label-driven across 21 languages + Arabic name scoring engine  |

You can also add **custom regex patterns** and train the **Smart Library**
on your own entities (project codes, internal IDs, employee names) by
highlighting any word in the textarea.

---

## Two modes

- **Anonymous** — every match becomes a bare placeholder (`[NAME]`,
  `[PHONE]`). Nothing is retained beyond what the user explicitly trains.
- **Restore** — every match becomes a numbered placeholder (`[NAME_1]`,
  `[PHONE_2]`). Originals are kept in tab memory only. Paste the AI's reply
  into the Restore tab and originals snap back. Session auto-clears after 30
  minutes of inactivity, on tab close, or on manual clear.

---

## Architecture

- One HTML file (`index.html`) with inline CSS + JS.
- Four vendored libraries in `lib/` (Mammoth for `.docx`, PDF.js for `.pdf`,
  SheetJS for `.xlsx`, JSZip for bulk export). Loaded with `<script src>`
  from the same origin only.
- No build step. No bundler. No package manager. No `node_modules`.
- All data lives in:
  - **DOM** — original input, sanitized output (volatile, in tab memory).
  - **Tab memory** — `session.mappings` for Restore Mode (cleared on tab
    close, manual clear, or 30-minute idle).
  - **`localStorage`** (this device only) — Smart Library entities, custom
    regex patterns, theme preference, mode preference, "tutorial seen" flag.
    Never uploaded.

---

## Browser support

- Chrome, Edge, Firefox, Brave — current and prior major version.
- Safari 11.3+ (Unicode property escapes), iOS Safari 11.3+.
- Older browsers (pre-2018) will fail silently on the inline script.

> **Note:** Earlier versions used regex lookbehind assertions which threw
> SyntaxError on iOS Safari < 16.4. That has been fixed by emulating
> lookbehinds in JavaScript. The full `\p{L}` Unicode property escape is now
> the only modern-only feature.

---

## Tests

```bash
node test-wave1.js   # 48 built-in pattern tests
node test-wave2.js   # 46 numbered-placeholder + custom-pattern tests
node test-wave3.js   # 46 Smart Learn tests
node test-wave4.js   # 40 Smart Memory + Arabic scoring tests
node test-wave5.js   # 14 lookbehind-replacement boundary tests
```

The tests load `index.html`, evaluate the inline `<script>` block, and drive
the app through a `window.SafeSend` test hook.

---

## Project layout

```
index.html         Main app (single file)
favicon.svg        Logo
lib/               Vendored parsers (mammoth, pdf.js, xlsx, jszip)
test-wave*.js      Node test suites
LICENSE            MIT
SECURITY.md        Threat model + how to report a vulnerability
```

---

## License

MIT — see [`LICENSE`](LICENSE).
