# Security

## Reporting a vulnerability

Please **do not** file a public GitHub issue for security-sensitive findings.

Email the maintainer directly with:

- A description of the issue (what an attacker can do).
- A minimal reproduction (HTML snippet, file, or steps).
- Your assessment of severity and any suggested fix.

You will get an acknowledgement within 5 business days. Fixes for confirmed
issues are typically released within 14 days; coordinated disclosure is
preferred.

---

## Threat model

SafeSend is designed for the case where a person has sensitive data on their
own machine and wants to use a third-party LLM (ChatGPT, Claude, Gemini,
self-hosted, etc.) without exposing that data to the LLM provider.

**In scope:**

- Preventing PII from being sent to the LLM in the first place.
- Preventing PII from being uploaded to any server (including SafeSend's
  hosting origin) at runtime.
- Round-tripping placeholders through the LLM and back, so users get useful
  responses without revealing underlying values.

**Out of scope:**

- Protecting against a compromised browser, operating system, or local
  malware.
- Protecting against a malicious browser extension that reads page content.
- Protecting against the user voluntarily disclosing originals through
  conversational follow-ups (the LLM cannot see what it does not see, but if
  the user later types `"by the way the customer's name is John"` the
  placeholder system can no longer help).
- Defending against a malicious LLM that hallucinates new placeholders or
  ignores instructions.
- Detecting every possible PII format. Detection is best-effort and false
  negatives are possible.

---

## Architecture (no-server)

- A single `index.html` with inline CSS and JavaScript.
- Four vendored libraries in `lib/` (Mammoth, PDF.js, SheetJS, JSZip), loaded
  via `<script src>` from the same origin only.
- The PDF.js worker (`./lib/pdf.worker.min.js`) is also same-origin.
- **No `fetch()` calls.** **No `XMLHttpRequest`.** **No WebSocket.** **No
  beacon.**

You can verify by opening DevTools → Network and clearing the log. After
that, every action — paste, sanitize, upload, download, copy, restore —
should produce zero network requests.

---

## Data persistence

The browser stores the following in `localStorage` for this origin only:

| Key                          | Purpose                                  |
| ---------------------------- | ---------------------------------------- |
| `safesend-theme`             | Light / dark preference                  |
| `safesend-mode`              | Anonymous / Restore mode preference      |
| `safesend-restore-tutorial-seen` | One-time tutorial flag                |
| `safesend-custom-patterns`   | User-defined regex patterns              |
| `safesend-smart-memory`      | Smart Library entities trained by user   |
| `safesend-smart-library`     | Legacy key, read-only for migration only |

**The Smart Library can contain values the user has explicitly trained as
sensitive (real names, account numbers, etc.).** This is an intentional
trade-off: training reduces future false negatives, but the data lives in
this browser until the user clears it (Library → Clear All, or browser
storage settings).

Tab-memory only (cleared on tab close, manual clear, or 30-minute idle):

- `session.mappings` — `[NAME_1] → "Ahmed Mohammed"` table used for Restore
  Mode round-trip.

---

## Cryptographic details

There is no cryptography in SafeSend. Detection is purely deterministic
regex (with Luhn + BIN validation for credit cards). No hashing, no signing,
no encryption.

If you handle data that requires at-rest encryption, do not paste originals
into SafeSend on a shared machine.

---

## Bundled library versions

The libraries in `lib/` are bundled as-is. Their licenses are preserved in
their respective minified files. Pinning versions and an SBOM are tracked in
the project README. Report any known CVE in those bundled versions through
the channel above.
