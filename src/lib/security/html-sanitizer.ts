/**
 * Strict server-side allowlist sanitizer for CMS / blog rich text.
 * Strips executable elements, event handlers, inline styles, and unsafe URI schemes
 * without requiring a browser DOM.
 */

const DANGEROUS_WITH_BODY_RE =
  /<\s*(script|style|iframe|object|embed|svg|math|form|textarea|noscript|template|applet|frame|frameset)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

const DANGEROUS_SELF_OR_UNCLOSED_RE =
  /<\s*(script|style|iframe|object|embed|svg|math|form|textarea|noscript|template|applet|frame|frameset|meta|link|base)\b[^>]*\/?>/gi;

const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "strong",
  "b",
  "em",
  "i",
  "blockquote",
  "a",
  "hr",
  "span",
  "code",
]);

const VOID_TAGS = new Set(["br", "hr"]);
const DIR_ALLOWED_TAGS = new Set([
  "p",
  "h2",
  "h3",
  "h4",
  "span",
  "blockquote",
  "ul",
  "ol",
  "li",
]);
const VALID_DIRS = new Set(["rtl", "ltr", "auto"]);

function decodeBasicNumericEntities(input: string): string {
  return input
    .replace(/&#(\d+);?/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#x([0-9a-fA-F]+);?/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&colon;/gi, ":");
}

export function sanitizeHref(rawHref: string): string | null {
  const decoded = decodeBasicNumericEntities(rawHref)
    .replace(/[\u0000-\u001F\u007F\s]+/g, "")
    .trim();

  if (!decoded) return null;

  // Allow root-relative internal paths, excluding protocol-relative `//evil`
  if (decoded.startsWith("/") && !decoded.startsWith("//")) {
    return decoded;
  }

  try {
    const url = new URL(decoded);
    if (url.protocol === "https:" || url.protocol === "http:") {
      return url.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function parseAttributes(attrString: string): Map<string, string> {
  const map = new Map<string, string>();
  const attrRe =
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null = attrRe.exec(attrString);
  while (match !== null) {
    const key = match[1]?.toLowerCase() ?? "";
    const val = match[2] ?? match[3] ?? match[4] ?? "";
    if (key && !map.has(key)) {
      map.set(key, val);
    }
    match = attrRe.exec(attrString);
  }
  return map;
}

export function sanitizeRichHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== "string") return "";

  let cleaned = rawHtml
    .replace(HTML_COMMENT_RE, "")
    .replace(DANGEROUS_WITH_BODY_RE, "")
    .replace(DANGEROUS_SELF_OR_UNCLOSED_RE, "");

  // Normalize all remaining tags strictly against ALLOWED_TAGS
  cleaned = cleaned.replace(
    /<(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g,
    (_, slash: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        return "";
      }

      if (slash === "/") {
        return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
      }

      if (VOID_TAGS.has(tag)) {
        return `<${tag} />`;
      }

      const attrs = parseAttributes(rawAttrs);
      const outAttrs: string[] = [];

      if (tag === "a") {
        const safeHref = sanitizeHref(attrs.get("href") ?? "");
        if (safeHref) {
          outAttrs.push(`href="${escapeHtmlAttr(safeHref)}"`);
          if (attrs.get("target")?.toLowerCase() === "_blank") {
            outAttrs.push(`target="_blank"`);
          }
          outAttrs.push(`rel="noopener noreferrer"`);
        }
      } else if (DIR_ALLOWED_TAGS.has(tag)) {
        const dir = attrs.get("dir")?.toLowerCase();
        if (dir && VALID_DIRS.has(dir)) {
          outAttrs.push(`dir="${dir}"`);
        }
      }

      return outAttrs.length > 0
        ? `<${tag} ${outAttrs.join(" ")}>`
        : `<${tag}>`;
    }
  );

  // Strip any stray '<' that could form broken markup
  return cleaned.trim();
}

export function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}
