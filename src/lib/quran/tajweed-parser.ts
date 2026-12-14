/**
 * Strict allowlist parser for Quran.com Tajweed-annotated Uthmani text.
 *
 * Security invariant:
 * NEVER pass `text_uthmani_tajweed` to `dangerouslySetInnerHTML`.
 * This parser tokenizes only `<tajweed class=...>` and `<span class=...>`
 * elements against a closed enum of Tajweed rules, discarding unknown tags/attrs,
 * and reattaches orphaned Arabic combining marks so HarfBuzz never renders
 * dotted circles across `<span>` boundaries.
 */

export const ALLOWED_TAJWEED_RULES = [
  "ham_wasl",
  "laam_shamsiyah",
  "madda_normal",
  "madda_permissible",
  "madda_obligatory",
  "madda_necessary",
  "qalqalah",
  "ikhafa",
  "ikhafa_shafawi",
  "idgham_ghunnah",
  "idgham_wo_ghunnah",
  "idgham_shafawi",
  "idgham_mutajanisayn",
  "idgham_mutaqaribayn",
  "iqlab",
  "ghunnah",
  "slnt",
  "end",
] as const;

export type TajweedRule = (typeof ALLOWED_TAJWEED_RULES)[number];

const ALLOWED_RULE_SET = new Set<string>(ALLOWED_TAJWEED_RULES);

export type TajweedNode =
  | { type: "text"; content: string }
  | { type: "tajweed"; rule: TajweedRule; content: string }
  | { type: "end"; content: string };

const TAG_TOKEN_RE =
  /<(tajweed|span)\s+class=["']?([a-zA-Z0-9_-]+)["']?[^>]*>([\s\S]*?)<\/\1>/g;

// Arabic combining marks (harakat, shadda, sukun, maddah, dagger alef, Quranic signs excluding U+06E5/U+06E6 spacing small waw/yeh)
const LEADING_COMBINING_MARKS_RE =
  /^([\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06E4\u06E7-\u06ED]+)/;

/**
 * Strips any residual HTML angle brackets from plain text segments
 * so malformed input can never inject markup, and replaces U+0672 (Alef Wavy Hamza
 * used as dagger alef in Quran.com Tajweed edition) with tatweel + U+0670 so KFGQPC
 * Uthmanic Hafs renders it cleanly without dotted circles.
 */
function sanitizePlainSegment(raw: string): string {
  return raw.replace(/<[^>]*>/g, "").replace(/\u0672/g, "\u0640\u0670");
}

function appendNodeWithMarkAlignment(
  nodes: TajweedNode[],
  next: TajweedNode
): void {
  if (next.type === "end") {
    nodes.push(next);
    return;
  }

  let content = next.content;
  const leadingMatch = LEADING_COMBINING_MARKS_RE.exec(content);

  if (leadingMatch && nodes.length > 0) {
    const marks = leadingMatch[1]!;
    const prev = nodes[nodes.length - 1]!;
    if (
      prev.type !== "end" &&
      prev.content.length > 0 &&
      !/\s$/.test(prev.content)
    ) {
      prev.content += marks;
      content = content.slice(marks.length);
    }
  }

  if (content.length > 0) {
    nodes.push(
      next.type === "tajweed"
        ? { type: "tajweed", rule: next.rule, content }
        : { type: "text", content }
    );
  }
}

export function parseTajweedMarkup(input: string): TajweedNode[] {
  if (!input) return [];

  const nodes: TajweedNode[] = [];
  let lastIndex = 0;

  TAG_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null = TAG_TOKEN_RE.exec(input);

  while (match !== null) {
    if (match.index > lastIndex) {
      const before = sanitizePlainSegment(input.slice(lastIndex, match.index));
      if (before.length > 0) {
        appendNodeWithMarkAlignment(nodes, { type: "text", content: before });
      }
    }

    const ruleCandidate = match[2] ?? "";
    const innerText = sanitizePlainSegment(match[3] ?? "");

    if (innerText.length > 0) {
      if (ruleCandidate === "end") {
        appendNodeWithMarkAlignment(nodes, { type: "end", content: innerText });
      } else if (ALLOWED_RULE_SET.has(ruleCandidate)) {
        appendNodeWithMarkAlignment(nodes, {
          type: "tajweed",
          rule: ruleCandidate as TajweedRule,
          content: innerText,
        });
      } else {
        appendNodeWithMarkAlignment(nodes, {
          type: "text",
          content: innerText,
        });
      }
    }

    lastIndex = TAG_TOKEN_RE.lastIndex;
    match = TAG_TOKEN_RE.exec(input);
  }

  if (lastIndex < input.length) {
    const trailing = sanitizePlainSegment(input.slice(lastIndex));
    if (trailing.length > 0) {
      appendNodeWithMarkAlignment(nodes, { type: "text", content: trailing });
    }
  }

  return nodes;
}
