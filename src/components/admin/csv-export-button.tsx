"use client";

import { Download } from "lucide-react";
import { buildCsvDocument } from "@/lib/security/csv";

interface CsvExportButtonProps {
  filename: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
  label?: string;
}

export function CsvExportButton({
  filename,
  headers,
  rows,
  label = "تصدير CSV",
}: CsvExportButtonProps) {
  function handleDownload() {
    const csv = buildCsvDocument(headers, rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={rows.length === 0}
      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--accent-gold)] disabled:opacity-50"
    >
      <Download className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
