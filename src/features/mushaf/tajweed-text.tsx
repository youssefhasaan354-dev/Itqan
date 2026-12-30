"use client";

import { Fragment } from "react";
import {
  TAJWEED_LEGEND_ITEMS,
  TAJWEED_RULE_LABELS,
} from "@/lib/quran/tajweed-legend";
import { parseTajweedMarkup } from "@/lib/quran/tajweed-parser";

/**
 * Renders Tajweed-annotated Uthmani text exclusively through the strict AST parser.
 * Zero `dangerouslySetInnerHTML` or raw HTML injection.
 */
export function TajweedText({
  markup,
  plainText,
  enabled,
}: {
  markup: string;
  plainText: string;
  enabled: boolean;
}) {
  if (!enabled) {
    return <>{plainText}</>;
  }

  const nodes = parseTajweedMarkup(markup);
  if (nodes.length === 0) {
    return <>{plainText}</>;
  }

  return (
    <>
      {nodes.map((node, index) => {
        if (node.type === "text") {
          return <Fragment key={index}>{node.content}</Fragment>;
        }
        if (node.type === "end") {
          return null;
        }
        return (
          <span
            key={index}
            className={`tajweed-${node.rule}`}
            title={TAJWEED_RULE_LABELS[node.rule]}
          >
            {node.content}
          </span>
        );
      })}
    </>
  );
}

export function TajweedLegendPanel() {
  return (
    <div
      dir="rtl"
      className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4 text-xs"
    >
      <p className="font-display mb-3 text-sm font-bold text-[var(--text-primary)]">
        دليل ألوان أحكام التجويد
      </p>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {TAJWEED_LEGEND_ITEMS.map((item) => (
          <div
            key={item.id}
            className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          >
            <span
              translate="no"
              className={`quran-text shrink-0 text-lg font-bold ${item.cssClass}`}
              aria-hidden="true"
            >
              قٓ
            </span>
            <div>
              <p className={`font-bold ${item.cssClass}`}>{item.labelAr}</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
                {item.descriptionAr}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
