"use client";

import { Upload } from "lucide-react";
import { useState, useTransition } from "react";
import {
  finalizeReceiptUploadAction,
  prepareReceiptUploadAction,
} from "@/features/checkout/checkout-actions";

export function ReceiptUploadWidget({
  orderId,
  onUploaded,
}: {
  orderId: string;
  onUploaded?: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [senderRef, setSenderRef] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setFeedback({ type: "err", text: "يرجى اختيار ملف الإيصال أولاً." });
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const prep = await prepareReceiptUploadAction({
        orderId,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      });

      if (!prep.ok) {
        setFeedback({ type: "err", text: prep.error });
        return;
      }

      try {
        const putRes = await fetch(prep.data.signedUrl, {
          method: "PUT",
          headers: {
            "Content-Type": file.type || "application/octet-stream",
          },
          body: file,
        });
        if (!putRes.ok) {
          setFeedback({
            type: "err",
            text: "فشل رفع الملف إلى التخزين الآمن.",
          });
          return;
        }
      } catch {
        setFeedback({ type: "err", text: "تعذر الاتصال بخدمة رفع الإيصال." });
        return;
      }

      const fin = await finalizeReceiptUploadAction({
        receiptId: prep.data.receiptId,
        senderReference: senderRef,
      });

      if (!fin.ok) {
        setFeedback({ type: "err", text: fin.error });
        return;
      }

      setFile(null);
      setSenderRef("");
      setFeedback({ type: "ok", text: fin.message });
      onUploaded?.();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-xl border border-[var(--border-gold)]/50 bg-[var(--bg-primary)] p-4 text-xs"
    >
      <p className="font-semibold text-[var(--text-primary)]">
        رفع إيصال السداد (JPG / PNG / WebP / PDF حتى ٥ ميجابايت)
      </p>

      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        className="block w-full text-xs text-[var(--text-muted)]"
      />

      <input
        type="text"
        value={senderRef}
        onChange={(e) => setSenderRef(e.target.value)}
        placeholder="رقم المحفظة المحوِّل منها أو الرقم المرجعي (اختياري)"
        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2"
      />

      <button
        type="submit"
        disabled={isPending || !file}
        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
      >
        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
        <span>
          {isPending ? "جارٍ الفحص والرفع..." : "إرسال الإيصال للمراجعة"}
        </span>
      </button>

      {feedback && (
        <p
          role="status"
          className={
            feedback.type === "ok"
              ? "text-emerald-700 dark:text-emerald-300"
              : "text-red-600"
          }
        >
          {feedback.text}
        </p>
      )}
    </form>
  );
}
