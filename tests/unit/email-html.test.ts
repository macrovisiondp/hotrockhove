import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyLinks,
  ensureUnsubscribe,
  extractLinks,
  htmlProblems,
  htmlToText,
  personalise,
  relativeImages,
  sanitizeEmailHtml,
  unknownPlaceholders,
} from "../../src/domain/email-html";

/** Cut-down copy of the Daisy Fan Club welcome email (structure and placeholders as supplied). */
const SAMPLE = `<!doctype html><html lang="en-GB"><head><title>Welcome</title><style>@media (max-width:480px){.pad{padding:0}}</style></head>
<body><div style="display:none">Show this email when you arrive.</div>
<img src="https://www.hotrockhove.com/brand/logo-white.png" width="108" alt="Hot Rock Steakhouse">
<h1>£20 off</h1><p>Welcome to the Daisy Fan Club! We&rsquo;re giving you <strong>£20 off</strong>.</p>
<a href="https://bookings.hotrockhove.com/reservation" style="color:#211f1c">Book a table</a>
<a href="{{offer_terms_url}}" style="color:#684729">View full Daisy Fan Club Welcome Offer terms</a>
<a href="{{unsubscribe_url}}" style="color:#e5c5a5">Unsubscribe</a>
</body></html>`;

test("links: existing ones are picked up, placeholders need a value, unsubscribe is left out", () => {
  const links = extractLinks(SAMPLE);
  assert.equal(links.length, 2);
  assert.deepEqual(
    links.map((l) => [l.index, l.href, l.text, l.needsLink]),
    [
      [0, "https://bookings.hotrockhove.com/reservation", "Book a table", false],
      [1, "{{offer_terms_url}}", "View full Daisy Fan Club Welcome Offer terms", true],
    ],
  );
  assert.match(htmlProblems(SAMPLE)[0], /1 link needs a web address/);
  assert.equal(htmlProblems(SAMPLE).length, 1, "a placeholder link is reported once, not again as a stray placeholder");
});

test("links can be edited and filled in; then the email is ready", () => {
  const filled = applyLinks(SAMPLE, new Map([[1, "https://www.hotrockhove.com/daisy-terms?a=1&b=2"]]));
  assert.ok(filled.includes('href="https://www.hotrockhove.com/daisy-terms?a=1&amp;b=2"'));
  assert.ok(filled.includes('style="color:#684729"'), "other attributes are kept");
  assert.deepEqual(htmlProblems(filled), []);
  const edited = applyLinks(filled, new Map([[0, "https://bookings.hotrockhove.com/new"]]));
  assert.equal(extractLinks(edited)[0].href, "https://bookings.hotrockhove.com/new");
  assert.ok(edited.includes('href="{{unsubscribe_url}}"'), "unsubscribe placeholder untouched");
});

test("a link that isn't https/mailto/tel is flagged", () => {
  const html = applyLinks(SAMPLE, new Map([[1, "http://example.com/terms"]]));
  assert.match(htmlProblems(html).join(" "), /doesn't start with https:\/\//);
});

test("each recipient gets their own unsubscribe link", () => {
  const out = personalise(SAMPLE, "https://www.hotrockhove.com/unsubscribe?t=abc.def");
  assert.ok(out.includes('href="https://www.hotrockhove.com/unsubscribe?t=abc.def"'));
  assert.ok(!out.includes("{{unsubscribe_url}}"));
});

test("an unsubscribe footer is added when the design has none, and only once", () => {
  const noUnsub = SAMPLE.replace(/<a href="\{\{unsubscribe_url\}\}"[^>]*>Unsubscribe<\/a>/, "");
  const fixed = ensureUnsubscribe(noUnsub, "Hot Rock, 141 Church Road");
  assert.ok(fixed.includes("{{unsubscribe_url}}"));
  assert.ok(fixed.indexOf("{{unsubscribe_url}}") < fixed.indexOf("</body>"));
  assert.equal(ensureUnsubscribe(fixed, "x"), fixed);
  assert.equal(ensureUnsubscribe(SAMPLE, "x"), SAMPLE);
});

test("unknown placeholders outside links block sending", () => {
  const html = SAMPLE.replace("Welcome to", "Hi {{first_name}}, welcome to");
  assert.deepEqual(unknownPlaceholders(html), ["{{first_name}}", "{{offer_terms_url}}"]);
  assert.ok(htmlProblems(applyLinks(html, new Map([[1, "https://x.example/t"]]))).some((p) => p.includes("{{first_name}}")));
});

test("scripts, event handlers, forms and javascript: links are removed", () => {
  const dirty = `<p onclick="steal()">Hi</p><script>alert(1)</script><a href="javascript:alert(1)">x</a><form action="https://evil.example"><input name="pw"></form><iframe src="https://x"></iframe>`;
  const clean = sanitizeEmailHtml(dirty);
  assert.ok(!/script|onclick|javascript:|<form|<input|<iframe/i.test(clean), clean);
  assert.ok(clean.includes("<p>Hi</p>"));
  assert.equal(sanitizeEmailHtml(sanitizeEmailHtml(SAMPLE)), sanitizeEmailHtml(SAMPLE), "cleaning twice changes nothing");
  assert.equal(sanitizeEmailHtml(SAMPLE.replace(/\n/g, "\r\n")), sanitizeEmailHtml(SAMPLE), "browser line endings don't count as a change");
});

test("plain-text version keeps the words and the link addresses", () => {
  const text = htmlToText(personalise(SAMPLE, "https://u.example/x"));
  assert.ok(text.includes("£20 off"));
  assert.ok(text.includes("We’re giving you £20 off."));
  assert.ok(text.includes("Book a table (https://bookings.hotrockhove.com/reservation)"));
  assert.ok(text.includes("Unsubscribe (https://u.example/x)"));
  assert.ok(!text.includes("@media"), "styles are dropped");
  assert.ok(!text.includes("Welcome</title"), "head is dropped");
});

test("images must be on full https addresses", () => {
  assert.deepEqual(relativeImages(SAMPLE), []);
  assert.deepEqual(relativeImages(`<img src="images/daisy.jpg"><img src='file:///C:/x.png'><img src="https://ok.example/a.png">`), ["images/daisy.jpg", "file:///C:/x.png"]);
});

test("an empty paste is reported plainly", () => {
  assert.deepEqual(htmlProblems("   "), ["Paste the email's HTML."]);
});
