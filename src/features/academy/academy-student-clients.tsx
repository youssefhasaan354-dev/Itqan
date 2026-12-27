"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ExternalLink, Send } from "lucide-react";
import {
  createSupportTicketAction,
  replySupportTicketAction,
  submitAssignmentAction,
  submitIjazahRequestAction,
  submitOptInTestimonialAction,
  submitSurveyResponseAction,
} from "@/features/academy/academy-actions";

export function AssignmentSubmitForm({
  assignmentId,
  initialText,
  initialUrl,
}: {
  assignmentId: string;
  initialText?: string;
  initialUrl?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [text, setText] = useState(initialText ?? "");
  const [url, setUrl] = useState(initialUrl ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          setMsg(null);
          const res = await submitAssignmentAction({
            assignmentId,
            submissionText: text,
            submissionUrl: url,
          });
          setMsg({
            ok: res.ok,
            text: res.ok ? (res.message ?? "تم التسليم.") : res.error,
          });
          if (res.ok) router.refresh();
        });
      }}
      className="space-y-3 border-t border-[var(--border-subtle)] pt-3"
    >
      <textarea
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="اكتب حلك أو ملاحظاتك هنا..."
        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
      />
      <input
        type="url"
        dir="ltr"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="أو رابط خارجي آمن (Google Drive / YouTube / SoundCloud / Telegram)"
        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
      />
      {msg && (
        <p
          className={`text-xs ${msg.ok ? "text-[var(--status-success-text)]" : "text-red-600"}`}
        >
          {msg.text}
        </p>
      )}
      <button
        type="submit"
        disabled={isPending}
        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
      >
        <Send className="h-3.5 w-3.5" />
        <span>{isPending ? "جارٍ التسليم..." : "تسليم الواجب"}</span>
      </button>
    </form>
  );
}

export function IjazahRequestForm() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [riwayaLabelAr, setRiwayaLabelAr] = useState("حفص عن عاصم");
  const [requirementsNote, setRequirementsNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const res = await submitIjazahRequestAction({
            riwayaLabelAr,
            requirementsNote,
          });
          setMsg({
            ok: res.ok,
            text: res.ok ? (res.message ?? "تم الإرسال.") : res.error,
          });
          if (res.ok) {
            setRequirementsNote("");
            router.refresh();
          }
        });
      }}
      className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
    >
      <h2 className="font-display text-base font-bold text-[var(--accent-gold)]">
        تقديم طلب إجازة جديد
      </h2>
      <input
        type="text"
        required
        value={riwayaLabelAr}
        onChange={(e) => setRiwayaLabelAr(e.target.value)}
        placeholder="الرواية أو القراءة"
        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
      />
      <textarea
        rows={3}
        value={requirementsNote}
        onChange={(e) => setRequirementsNote(e.target.value)}
        placeholder="نبذة عن مقدار الحفظ والإتقان والشيوخ السابقين (اختياري)..."
        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
      />
      {msg && (
        <p
          className={`text-xs ${msg.ok ? "text-[var(--status-success-text)]" : "text-red-600"}`}
        >
          {msg.text}
        </p>
      )}
      <button
        type="submit"
        disabled={isPending}
        className="rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
      >
        {isPending ? "جارٍ الإرسال..." : "إرسال الطلب"}
      </button>
    </form>
  );
}

export function SupportTicketForm() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<
    "general" | "technical" | "academic" | "admissions" | "billing"
  >("general");
  const [message, setMessage] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const res = await createSupportTicketAction({
            subject,
            category,
            message,
          });
          setMsg({
            ok: res.ok,
            text: res.ok ? (res.message ?? "تم الإرسال.") : res.error,
          });
          if (res.ok) {
            setSubject("");
            setMessage("");
            router.refresh();
          }
        });
      }}
      className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
    >
      <h2 className="font-display text-base font-bold text-[var(--accent-gold)]">
        فتح تذكرة دعم جديدة لإدارة الأكاديمية
      </h2>
      <p className="text-xs text-[var(--text-muted)]">
        تصل هذه الرسائل لإدارة الأكاديمية فقط (لا توجد محادثة خاصة مباشرة بين
        الطالب والمعلم).
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <input
          type="text"
          required
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="موضوع الاستفسار"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm sm:col-span-2"
        />
        <select
          value={category}
          onChange={(e) =>
            setCategory(
              e.target.value as
                "general" | "technical" | "academic" | "admissions" | "billing"
            )
          }
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
        >
          <option value="general">عام</option>
          <option value="academic">أكاديمي</option>
          <option value="admissions">التحاق</option>
          <option value="technical">تقني</option>
          <option value="billing">رسوم واشتراك</option>
        </select>
      </div>
      <textarea
        rows={3}
        required
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder="اشرح استفسارك بالتفصيل..."
        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
      />
      {msg && (
        <p
          className={`text-xs ${msg.ok ? "text-[var(--status-success-text)]" : "text-red-600"}`}
        >
          {msg.text}
        </p>
      )}
      <button
        type="submit"
        disabled={isPending}
        className="rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
      >
        إرسال التذكرة
      </button>
    </form>
  );
}

export function SupportReplyForm({ ticketId }: { ticketId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [body, setBody] = useState("");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!body.trim()) return;
        startTransition(async () => {
          const res = await replySupportTicketAction({ ticketId, body });
          if (res.ok) {
            setBody("");
            router.refresh();
          }
        });
      }}
      className="flex gap-2 pt-2"
    >
      <input
        type="text"
        required
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="أضف متابعة للإدارة..."
        className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
      />
      <button
        type="submit"
        disabled={isPending}
        className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
      >
        إرسال
      </button>
    </form>
  );
}

export function SurveyAnswerCard({
  surveyId,
  titleAr,
  descriptionAr,
  questions,
}: {
  surveyId: string;
  titleAr: string;
  descriptionAr: string;
  questions: Array<{ id: string; labelAr: string }>;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const res = await submitSurveyResponseAction({ surveyId, answers });
          setMsg({
            ok: res.ok,
            text: res.ok ? (res.message ?? "تم الإرسال.") : res.error,
          });
          if (res.ok) router.refresh();
        });
      }}
      className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
    >
      <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
        {titleAr}
      </h3>
      {descriptionAr && (
        <p className="text-xs text-[var(--text-muted)]">{descriptionAr}</p>
      )}
      {questions.map((q) => (
        <label key={q.id} className="block space-y-1 text-xs font-medium">
          <span>{q.labelAr}</span>
          <input
            type="text"
            value={answers[q.id] ?? ""}
            onChange={(e) =>
              setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
            }
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs font-normal"
          />
        </label>
      ))}
      {msg && (
        <p
          className={`text-xs ${msg.ok ? "text-[var(--status-success-text)]" : "text-red-600"}`}
        >
          {msg.text}
        </p>
      )}
      <button
        type="submit"
        disabled={isPending}
        className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
      >
        إرسال المشاركة
      </button>
    </form>
  );
}

export function OptInTestimonialForm() {
  const [isPending, startTransition] = useTransition();
  const [quoteAr, setQuoteAr] = useState("");
  const [rating, setRating] = useState(5);
  const [isOptIn, setIsOptIn] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const res = await submitOptInTestimonialAction({
            quoteAr,
            rating,
            isOptIn: isOptIn ? true : false,
          });
          setMsg({
            ok: res.ok,
            text: res.ok ? (res.message ?? "تم الإرسال.") : res.error,
          });
          if (res.ok) {
            setQuoteAr("");
            setIsOptIn(false);
          }
        });
      }}
      className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
    >
      <h2 className="font-display text-base font-bold text-[var(--accent-gold)]">
        شارك تجربتك (اختياري تماماً وبموافقتك الصريحة)
      </h2>
      <textarea
        rows={3}
        required
        value={quoteAr}
        onChange={(e) => setQuoteAr(e.target.value)}
        placeholder="اكتب رأيك الصادق عن تجربتك في الأكاديمية..."
        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
      />
      <div className="flex flex-wrap items-center gap-4 text-xs">
        <label className="flex items-center gap-2">
          <span>التقييم:</span>
          <select
            value={rating}
            onChange={(e) => setRating(Number(e.target.value))}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1"
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} / 5
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={isOptIn}
            onChange={(e) => setIsOptIn(e.target.checked)}
          />
          <span>أوافق صراحةً على مراجعة ونشر رأيي في الموقع</span>
        </label>
      </div>
      {msg && (
        <p
          className={`text-xs ${msg.ok ? "text-[var(--status-success-text)]" : "text-red-600"}`}
        >
          {msg.text}
        </p>
      )}
      <button
        type="submit"
        disabled={isPending || !isOptIn}
        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
      >
        <ExternalLink className="h-3.5 w-3.5" />
        <span>إرسال للمراجعة</span>
      </button>
    </form>
  );
}
