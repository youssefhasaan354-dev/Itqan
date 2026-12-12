/**
 * Strict server-side allowlist sanitizer for CMS / blog / email template HTML.
 * Strips executable elements, event handlers, inline styles, and unsafe URI schemes
 * without requiring a browser DOM, iterating to fixed point to defeat nested/obfuscated tags.
 */

const DANGEROUS_TAG_NAMES =
  "script|style|iframe|object|embed|svg|math|form|textarea|noscript|template|applet|frame|frameset";

const DANGEROUS_WITH_BODY_RE = new RegExp(
  `<\\s*(${DANGEROUS_TAG_NAMES})\\b[^>]*>[\\s\\S]*?<\\s*\\/\\s*\\1\\s*>`,
  "gi"
);

const DANGEROUS_SELF_OR_UNCLOSED_RE = new RegExp(
  `<\\s*(${DANGEROUS_TAG_NAMES}|meta|link|base)\\b[^>]*\\/?>`,
  "gi"
);

const DANGEROUS_UNCLOSED_OPEN_RE = new RegExp(
  `<\\s*(${DANGEROUS_TAG_NAMES})\\b[\\s\\S]*$`,
  "gi"
);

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

function decodeBasicEntities(input: string): string {
  let prev = "";
  let current = input;
  // Decode up to 2 passes to neutralize double-encoded schemes
  for (let i = 0; i < 2 && prev !== current; i += 1) {
    prev = current;
    current = current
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
      .replace(/&colon;/gi, ":")
      .replace(/&tab;|&newline;/gi, "");
  }
  return current;
}

export function sanitizeHref(rawHref: string): string | null {
  const decoded = decodeBasicEntities(rawHref)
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

function stripDisallowedTagsOnce(input: string): string {
  return input.replace(
    /<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g,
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
}

export function sanitizeRichHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== "string") return "";

  let cleaned = rawHtml;
  let prev = "";

  // Loop until convergence to defeat nested/re-assembled payloads like <scr<script>ipt>
  for (let i = 0; i < 8 && prev !== cleaned; i += 1) {
    prev = cleaned;
    cleaned = cleaned
      .replace(HTML_COMMENT_RE, "")
      .replace(DANGEROUS_WITH_BODY_RE, "")
      .replace(DANGEROUS_SELF_OR_UNCLOSED_RE, "")
      .replace(DANGEROUS_UNCLOSED_OPEN_RE, "");
    cleaned = stripDisallowedTagsOnce(cleaned);
  }

  // Neutralize any malformed leftover angle brackets such as `<<script>`
  cleaned = cleaned.replace(
    /<(?!(?:\/?(?:p|br|h2|h3|h4|ul|ol|li|strong|b|em|i|blockquote|a|hr|span|code)(?:\s|>|\/>)))/gi,
    "&lt;"
  );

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
