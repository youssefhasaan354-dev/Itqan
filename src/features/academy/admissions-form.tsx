"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import { submitAdmissionApplicationAction } from "@/features/academy/academy-actions";

export function AdmissionsForm({
  tracks,
}: {
  tracks: Array<{ slug: string; titleAr: string }>;
}) {
  const [isPending, startTransition] = useTransition();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [birthYear, setBirthYear] = useState("2000");
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [desiredTrackSlug, setDesiredTrackSlug] = useState(
    tracks[0]?.slug ?? ""
  );
  const [level, setLevel] = useState<"beginner" | "intermediate" | "advanced">(
    "beginner"
  );
  const [notes, setNotes] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const currentYear = new Date().getFullYear();
  const numericYear = Number(birthYear);
  const isMinor =
    Number.isFinite(numericYear) &&
    numericYear >= 1920 &&
    currentYear - numericYear <= 18;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      setFeedback(null);
      const res = await submitAdmissionApplicationAction({
        fullName,
        email,
        phone,
        birthYear: numericYear,
        guardianName,
        guardianPhone,
        guardianConsent,
        desiredTrackSlug,
        level,
        notes,
      });
      if (res.ok) {
        setFeedback({ type: "success", text: res.message ?? "تم الإرسال." });
        setFullName("");
        setEmail("");
        setPhone("");
        setNotes("");
        setGuardianName("");
        setGuardianPhone("");
        setGuardianConsent(false);
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 shadow-sm sm:p-8"
    >
      {feedback && (
        <div
          role="alert"
          className={`flex items-start gap-2 rounded-2xl p-4 text-xs font-medium ${
            feedback.type === "success"
              ? "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.type === "success" && (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <span>الاسم الكامل *</span>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm font-normal"
          />
        </label>

        <label className="space-y-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <span>البريد الإلكتروني *</span>
          <input
            type="email"
            dir="ltr"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm font-normal"
          />
        </label>

        <label className="space-y-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <span>رقم الهاتف / واتساب</span>
          <input
            type="tel"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm font-normal"
          />
        </label>

        <label className="space-y-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <span>سنة الميلاد *</span>
          <input
            type="number"
            min={1920}
            max={currentYear}
            required
            value={birthYear}
            onChange={(e) => setBirthYear(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm font-normal"
          />
        </label>

        <label className="space-y-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <span>المسار المطلوب</span>
          <select
            value={desiredTrackSlug}
            onChange={(e) => setDesiredTrackSlug(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm font-normal"
          >
            <option value="">غير محدد بعد (بعد تحديد المستوى)</option>
            {tracks.map((t) => (
              <option key={t.slug} value={t.slug}>
                {t.titleAr}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <span>المستوى التقديري</span>
          <select
            value={level}
            onChange={(e) =>
              setLevel(
                e.target.value as "beginner" | "intermediate" | "advanced"
              )
            }
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm font-normal"
          >
            <option value="beginner">مبتدئ</option>
            <option value="intermediate">متوسط</option>
            <option value="advanced">متقدم</option>
          </select>
        </label>
      </div>

      {isMinor && (
        <div className="space-y-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
          <div className="flex items-start gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              حماية بيانات الأطفال: المتقدمون دون ١٨ عاماً يحتاجون إلى بيانات
              وموافقة ولي الأمر الصريحة (نجمع الحد الأدنى فقط من البيانات).
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              value={guardianName}
              onChange={(e) => setGuardianName(e.target.value)}
              placeholder="اسم ولي الأمر *"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
            <input
              type="tel"
              dir="ltr"
              required
              value={guardianPhone}
              onChange={(e) => setGuardianPhone(e.target.value)}
              placeholder="هاتف ولي الأمر *"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
            <input
              type="checkbox"
              required
              checked={guardianConsent}
              onChange={(e) => setGuardianConsent(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              أقر بصفتي ولي الأمر بالموافقة على تقديم هذا الطلب والتواصل بشأن
              تحديد المستوى فقط.
            </span>
          </label>
        </div>
      )}

      <label className="block space-y-1.5 text-xs font-semibold text-[var(--text-primary)]">
        <span>ملاحظات إضافية (الأوقات المناسبة بتوقيت القاهرة مثلاً)</span>
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm font-normal"
        />
      </label>

      <button
        type="submit"
        disabled={isPending}
        className="w-full rounded-xl bg-[var(--accent-primary)] px-6 py-3 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 disabled:opacity-50 sm:w-auto"
      >
        {isPending ? "جارٍ الإرسال..." : "إرسال طلب الالتحاق"}
      </button>
    </form>
  );
}
