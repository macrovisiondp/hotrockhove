/**
 * Campaign emails written as a complete HTML file (pasted by staff).
 *
 * Pure string functions, no I/O, so they run anywhere and are unit-tested.
 * The HTML is staff-authored, but it is still cleaned: anything that can run
 * code is removed (mail apps block it anyway), and the admin preview renders it
 * in a sandboxed iframe.
 */

export const UNSUBSCRIBE_PLACEHOLDER = "{{unsubscribe_url}}";
/** Gmail clips messages over ~102 KB and hides the rest behind "View entire message". */
export const GMAIL_CLIP_BYTES = 100 * 1024;
export const MAX_HTML_BYTES = 300 * 1024;

/* ------------------------------------------------------------------ cleaning */

/** Remove scripts, embedded objects, forms, event handlers and javascript: links. */
export function sanitizeEmailHtml(html: string): string {
  let out = html.replace(/\r\n/g, "\n");
  out = out.replace(/<(script|iframe|object|embed|form|applet|frameset|frame)\b[\s\S]*?<\/\1\s*>/gi, "");
  out = out.replace(/<\/?(script|iframe|object|embed|form|input|button|textarea|select|applet|frameset|frame|base|link)\b[^>]*>/gi, "");
  out = out.replace(/<meta\b[^>]*http-equiv[^>]*>/gi, "");
  out = out.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  out = out.replace(/(\s(?:href|src)\s*=\s*)(["']?)\s*(?:javascript|vbscript|data:text\/html)[^"'\s>]*\2/gi, '$1"#"');
  return out.trim();
}

/* --------------------------------------------------------------------- links */

export type EmailLink = { index: number; href: string; text: string; needsLink: boolean };

const ANCHOR_RE = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
const HREF_RE = /(\shref\s*=\s*)("([^"]*)"|'([^']*)'|([^\s>]+))/i;

function hrefOf(attrs: string): string {
  const m = attrs.match(HREF_RE);
  return m ? decodeEntities((m[3] ?? m[4] ?? m[5] ?? "").trim()) : "";
}

/** True when a link still has to be filled in: empty, "#", or a {{placeholder}}. */
export function linkNeedsValue(href: string): boolean {
  const h = href.trim();
  return !h || h === "#" || /^\{\{.*\}\}$/.test(h);
}

/** An acceptable destination: https web link, email (mailto:) or phone (tel:). */
export function validLinkTarget(href: string): boolean {
  return /^https:\/\/[^\s"'<>]+$/i.test(href) || /^mailto:[^\s"'<>]+$/i.test(href) || /^tel:\+?[0-9 ()-]{3,}$/i.test(href);
}

function linkText(inner: string): string {
  const text = decodeEntities(inner.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  if (text) return text.slice(0, 80);
  const alt = inner.match(/\salt\s*=\s*("([^"]*)"|'([^']*)')/i);
  return alt ? `Image: ${decodeEntities(alt[2] ?? alt[3] ?? "").trim() || "no description"}` : "Image or empty link";
}

/** Every link staff may need to check, in document order. The unsubscribe link is filled in automatically and left out. */
export function extractLinks(html: string): EmailLink[] {
  const links: EmailLink[] = [];
  let i = 0;
  for (const m of html.matchAll(ANCHOR_RE)) {
    const href = hrefOf(m[1]);
    const index = i++;
    if (href === UNSUBSCRIBE_PLACEHOLDER) continue;
    links.push({ index, href, text: linkText(m[2]), needsLink: linkNeedsValue(href) });
  }
  return links;
}

/** Replace the href of the anchors at the given positions (adds an href when the anchor has none). */
export function applyLinks(html: string, hrefs: Map<number, string>): string {
  let i = 0;
  return html.replace(ANCHOR_RE, (whole, attrs: string, inner: string) => {
    const index = i++;
    if (!hrefs.has(index)) return whole;
    const value = escapeAttr(hrefs.get(index)!.trim());
    const next = HREF_RE.test(attrs) ? attrs.replace(HREF_RE, `$1"${value}"`) : `${attrs} href="${value}"`;
    return `<a${next}>${inner}</a>`;
  });
}

/* -------------------------------------------------------------- placeholders */

/** {{placeholders}} other than the unsubscribe link: they would reach people as literal text. */
export function unknownPlaceholders(html: string): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)) if (`{{${m[1]}}}` !== UNSUBSCRIBE_PLACEHOLDER) found.add(`{{${m[1]}}}`);
  return [...found];
}

export function hasUnsubscribeLink(html: string): boolean {
  return html.includes(UNSUBSCRIBE_PLACEHOLDER);
}

/** UK marketing email must carry a way to opt out: add a small footer when the design has none. */
export function ensureUnsubscribe(html: string, footerText: string): string {
  if (hasUnsubscribeLink(html)) return html;
  const footer = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:16px 20px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:17px;color:#78736b;">${escapeText(footerText)}<br><a href="${UNSUBSCRIBE_PLACEHOLDER}" style="color:#78736b;text-decoration:underline;">Unsubscribe</a></td></tr></table>`;
  return /<\/body\s*>/i.test(html) ? html.replace(/<\/body\s*>/i, `${footer}</body>`) : `${html}${footer}`;
}

/** The email for one recipient. */
export function personalise(html: string, unsubscribeUrl: string): string {
  return html.split(UNSUBSCRIBE_PLACEHOLDER).join(escapeAttr(unsubscribeUrl));
}

/* ------------------------------------------------------------------- checks */

/** Images that won't load in an inbox: anything not on a full https:// address. */
export function relativeImages(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<img\b[^>]*\ssrc\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const src = (m[2] ?? m[3] ?? m[4] ?? "").trim();
    if (!/^(https:|cid:|data:image\/)/i.test(src)) out.push(src || "(empty)");
  }
  return out;
}

export function byteSize(s: string): number {
  return new TextEncoder().encode(s).length;
}

/** What still stops an HTML campaign from being sent, in plain words; empty when ready. */
export function htmlProblems(html: string): string[] {
  const problems: string[] = [];
  if (!html.trim()) return ["Paste the email's HTML."];
  const missing = extractLinks(html).filter((l) => l.needsLink);
  if (missing.length) problems.push(`${missing.length} link${missing.length === 1 ? " needs" : "s need"} a web address (see “Links in this email”).`);
  const bad = extractLinks(html).filter((l) => !l.needsLink && !validLinkTarget(l.href));
  if (bad.length) problems.push(`${bad.length} link${bad.length === 1 ? " doesn't" : "s don't"} start with https://, mailto: or tel:.`);
  // Placeholders used as a link's address are already reported as links needing a web address.
  const unknown = unknownPlaceholders(html.replace(/(\shref\s*=\s*)("[^"]*"|'[^']*')/gi, "$1\"\""));
  if (unknown.length) problems.push(`Replace ${unknown.join(", ")}: it would arrive as plain text.`);
  if (byteSize(html) > MAX_HTML_BYTES) problems.push("The HTML is over 300 KB. Make it smaller.");
  return problems;
}

/* --------------------------------------------------------------- plain text */

/** Plain-text version sent alongside the HTML (for mail apps that don't show HTML; also helps deliverability). */
export function htmlToText(html: string): string {
  let s = html.replace(/<(head|style|script|title)\b[\s\S]*?<\/\1\s*>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(ANCHOR_RE, (_w, attrs: string, inner: string) => {
    const text = inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const href = hrefOf(attrs);
    if (!href || href === "#") return text;
    return text && text !== href ? `${text} (${href})` : href;
  });
  s = s.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|h[1-6]|tr|li|table)\s*>/gi, "\n\n").replace(/<li\b[^>]*>/gi, "• ");
  s = decodeEntities(s.replace(/<[^>]+>/g, ""));
  return s
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ------------------------------------------------------------------ helpers */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", pound: "£", euro: "€", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", copy: "©" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[e.toLowerCase()] ?? whole;
  });
}

function escapeAttr(s: string): string {
  return s.replace(/&(?!(?:[a-z]+|#\d+|#x[0-9a-f]+);)/gi, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
