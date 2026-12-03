/**
 * Strict allowlist parser for Quran.com Tajweed-annotated Uthmani text.
 *
 * Security invariant:
 * NEVER pass `text_uthmani_tajweed` to `dangerouslySetInnerHTML`.
 * This parser tokenizes only `<tajweed class=...>` and `<span class=...>`
 * elements against a closed enum of Tajweed rules, discarding unknown tags/attrs.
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

/**
 * Strips any residual HTML angle brackets from plain text segments
 * so malformed input can never inject markup.
 */
function sanitizePlainSegment(raw: string): string {
  return raw.replace(/<[^>]*>/g, "");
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
        nodes.push({ type: "text", content: before });
      }
    }

    const ruleCandidate = match[2] ?? "";
    const innerText = sanitizePlainSegment(match[3] ?? "");

    if (innerText.length > 0) {
      if (ruleCandidate === "end") {
        nodes.push({ type: "end", content: innerText });
      } else if (ALLOWED_RULE_SET.has(ruleCandidate)) {
        nodes.push({
          type: "tajweed",
          rule: ruleCandidate as TajweedRule,
          content: innerText,
        });
      } else {
        nodes.push({ type: "text", content: innerText });
      }
    }

    lastIndex = TAG_TOKEN_RE.lastIndex;
    match = TAG_TOKEN_RE.exec(input);
  }

  if (lastIndex < input.length) {
    const trailing = sanitizePlainSegment(input.slice(lastIndex));
    if (trailing.length > 0) {
      nodes.push({ type: "text", content: trailing });
    }
  }

  return nodes;
}
