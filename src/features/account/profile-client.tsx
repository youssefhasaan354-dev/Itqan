"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ShieldCheck,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import {
  cancelAccountDeletionAction,
  requestAccountDeletionAction,
  updateProfileAction,
} from "@/features/account/account-actions";
import {
  deleteMyRecitationRecordingAction,
  withdrawGuardianConsentAction,
} from "@/features/hifz/hifz-actions";

interface ProfileClientProps {
  initialProfile: {
    fullName: string;
    email: string;
    dailyGoalMinutes: number;
    preferredReciterId: string | null;
    hideNameOnCertificates: boolean;
    emailOptInReminders?: boolean;
    avatarSignedUrl: string | null;
    birthYear?: number | null;
  };
  reciters: Array<{ id: string; nameAr: string; styleAr: string }>;
  pendingDeletionRequest: {
    id: string;
    reason: string;
    createdAt: string;
  } | null;
  guardianConsent?: {
    id: string;
    guardianName: string;
    status: string;
    version: string;
  } | null;
  recitationRecordings?: Array<{
    id: string;
    surahNameAr: string;
    fromAyah: number;
    toAyah: number;
    hasAudio: boolean;
    createdAt: string;
  }>;
}

export function ProfileClient({
  initialProfile,
  reciters,
  pendingDeletionRequest,
  guardianConsent = null,
  recitationRecordings = [],
}: ProfileClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [fullName, setFullName] = useState(initialProfile.fullName);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(
    initialProfile.dailyGoalMinutes
  );
  const [preferredReciterId, setPreferredReciterId] = useState(
    initialProfile.preferredReciterId ?? ""
  );
  const [hideNameOnCertificates, setHideNameOnCertificates] = useState(
    initialProfile.hideNameOnCertificates
  );
  const [emailOptInReminders, setEmailOptInReminders] = useState(
    initialProfile.emailOptInReminders !== false
  );
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    initialProfile.avatarSignedUrl
  );
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [deletionReason, setDeletionReason] = useState("");
  const [retentionAck, setRetentionAck] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await updateProfileAction({
        fullName,
        dailyGoalMinutes,
        preferredReciterId: preferredReciterId || null,
        hideNameOnCertificates,
        emailOptInReminders,
      });
      setFeedback({
        type: res.ok ? "ok" : "err",
        text: res.ok ? res.message : res.error,
      });
      if (res.ok) router.refresh();
    });
  }

  async function handleAvatarChange(file: File | undefined) {
    if (!file) return;
    setUploadingAvatar(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/account/avatar", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as {
        signedUrl?: string | null;
        error?: string;
      };
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: json.error ?? "تعذر رفع الصورة الشخصية.",
        });
        return;
      }
      setAvatarUrl(json.signedUrl ?? null);
      setFeedback({
        type: "ok",
        text: "تم تحديث الصورة الشخصية بأمان بعد إزالة بيانات التعريف (EXIF).",
      });
      router.refresh();
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleRemoveAvatar() {
    setUploadingAvatar(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/account/avatar", { method: "DELETE" });
      if (res.ok) {
        setAvatarUrl(null);
        setFeedback({ type: "ok", text: "تم حذف الصورة الشخصية من الخادم." });
        router.refresh();
      }
    } finally {
      setUploadingAvatar(false);
    }
  }

  function handleRequestDeletion(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await requestAccountDeletionAction({
        reason: deletionReason,
        retentionAcknowledged: retentionAck,
      });
      setFeedback({
        type: res.ok ? "ok" : "err",
        text: res.ok ? res.message : res.error,
      });
      if (res.ok) {
        setDeletionReason("");
        setRetentionAck(false);
        router.refresh();
      }
    });
  }

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
          الملف الشخصي والخصوصية
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          إدارة بياناتك الشخصية، هدف القراءة اليومي، تصدير البيانات، وطلبات
          الخصوصية.
        </p>
      </header>

      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
              : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Private Avatar Section */}
      <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--border-gold)] bg-[var(--bg-secondary)]">
              {avatarUrl ? (
                /* Signed short-lived private bucket URL */
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt="الصورة الشخصية الخاصة"
                  onError={() => setAvatarUrl(null)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <User
                  className="h-9 w-9 text-[var(--accent-gold)]"
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                الصورة الشخصية المحمية
              </h2>
              <p className="max-w-md text-xs leading-relaxed text-[var(--text-muted)]">
                <ShieldCheck
                  className="me-1 inline h-3.5 w-3.5 text-[var(--accent-gold)]"
                  aria-hidden="true"
                />
                تُحفظ الصور في حاوية خاصة برؤية المالك فقط عبر روابط مؤقتة، وتُجرَّد
                من بيانات الموقع والكاميرا (EXIF) تلقائياً لحماية الدارسين
                والأطفال.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {uploadingAvatar ? "جارٍ المعالجة..." : "تغيير الصورة"}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={uploadingAvatar}
                onChange={(e) => void handleAvatarChange(e.target.files?.[0])}
                className="sr-only"
              />
            </label>
            {avatarUrl && (
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => void handleRemoveAvatar()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 px-3 py-2 text-xs font-medium text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>إزالة</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Profile Preferences Form */}
      <form
        onSubmit={handleSaveProfile}
        className="space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6"
      >
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
          البيانات الأساسية وتفضيلات القراءة
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="profile-full-name"
              className="mb-1 block text-xs font-medium"
            >
              الاسم الكامل
            </label>
            <input
              id="profile-full-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="profile-email"
              className="mb-1 block text-xs font-medium"
            >
              البريد الإلكتروني المسجَّل
            </label>
            <input
              id="profile-email"
              type="email"
              disabled
              dir="ltr"
              value={initialProfile.email}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-[var(--text-muted)]"
            />
          </div>

          <div>
            <label
              htmlFor="profile-daily-goal"
              className="mb-1 block text-xs font-medium"
            >
              الهدف اليومي للمطالعة (بالدقائق)
            </label>
            <input
              id="profile-daily-goal"
              type="number"
              min={5}
              max={240}
              value={dailyGoalMinutes}
              onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="profile-reciter"
              className="mb-1 block text-xs font-medium"
            >
              القارئ المفضل في المصحف
            </label>
            <select
              id="profile-reciter"
              value={preferredReciterId}
              onChange={(e) => setPreferredReciterId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
            >
              <option value="">الاختيار الافتراضي التلقائي</option>
              {reciters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nameAr} ({r.styleAr})
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5 text-sm">
          <input
            type="checkbox"
            checked={hideNameOnCertificates}
            onChange={(e) => setHideNameOnCertificates(e.target.checked)}
          />
          <span>
            إخفاء اسمي من صفحة التحقق العامة للشهادات (يُعرض وصف عام بدلاً من
            الاسم الصريح)
          </span>
        </label>

        <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5 text-sm">
          <input
            type="checkbox"
            checked={emailOptInReminders}
            onChange={(e) => setEmailOptInReminders(e.target.checked)}
          />
          <span>
            استلام رسائل التذكير بالورد اليومي والحلقات عبر البريد الإلكتروني
            (يمكنك إلغاء الاشتراك في أي وقت)
          </span>
        </label>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isPending}
            className="rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
          >
            {isPending ? "جارٍ الحفظ..." : "حفظ التغييرات"}
          </button>
        </div>
      </form>

      {/* Personal Data Export (GDPR / Self Only) */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <div className="space-y-1">
          <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
            نسخة من بياناتك الشخصية
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            تحميل ملف JSON يحتوي على بيانات حسابك وتقدمك وملاحظاتك وعلاماتك
            المرجعية فقط.
          </p>
        </div>
        <a
          href="/api/account/export"
          download
          className="inline-flex items-center gap-2 rounded-full border border-[var(--border-gold)] bg-[var(--bg-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90"
        >
          <Download
            className="h-4 w-4 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <span>تصدير بياناتي (JSON)</span>
        </a>
      </section>

      {/* Guardian Consent & Recitation Privacy Controls (Always Reachable Even When Hifz Is Disabled) */}
      {(guardianConsent || recitationRecordings.some((r) => r.hasAudio)) && (
        <section className="space-y-4 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                خصوصية التلاوات الصوتية وموافقة ولي الأمر
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                يمكنك في أي وقت سحب موافقة ولي الأمر أو حذف تسجيلاتك الصوتية
                بصرف النظر عن حالة تفعيل وحدة الحفظ.
              </p>
              {guardianConsent && (
                <p className="text-xs text-[var(--text-secondary)]">
                  ولي الأمر: {guardianConsent.guardianName} • الحالة:{" "}
                  {guardianConsent.status === "approved"
                    ? "معتمدة"
                    : guardianConsent.status === "pending"
                      ? "بانتظار الاعتماد"
                      : guardianConsent.status === "withdrawn"
                        ? "مسحوبة"
                        : guardianConsent.status}{" "}
                  • الإصدار: {guardianConsent.version}
                </p>
              )}
            </div>

            {guardianConsent &&
              (guardianConsent.status === "approved" ||
                guardianConsent.status === "pending") && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      setFeedback(null);
                      const res = await withdrawGuardianConsentAction();
                      setFeedback({
                        type: res.ok ? "ok" : "err",
                        text: res.ok ? res.message : res.error,
                      });
                      if (res.ok) router.refresh();
                    })
                  }
                  className="rounded-xl border border-red-500/40 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-500/10 disabled:opacity-50 dark:text-red-300"
                >
                  سحب موافقة ولي الأمر وحذف جميع التسجيلات
                </button>
              )}
          </div>

          {recitationRecordings.filter((r) => r.hasAudio).length > 0 && (
            <ul className="space-y-2 text-xs">
              {recitationRecordings
                .filter((r) => r.hasAudio)
                .map((rec) => (
                  <li
                    key={rec.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"
                  >
                    <span>
                      سورة {rec.surahNameAr} (آية {rec.fromAyah}–{rec.toAyah}) •{" "}
                      {new Date(rec.createdAt).toLocaleDateString("ar-EG")}
                    </span>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          setFeedback(null);
                          const res = await deleteMyRecitationRecordingAction(
                            rec.id
                          );
                          setFeedback({
                            type: res.ok ? "ok" : "err",
                            text: res.ok ? res.message : res.error,
                          });
                          if (res.ok) router.refresh();
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 px-3 py-1 font-medium text-red-700 dark:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>حذف التسجيل الصوتي</span>
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </section>
      )}

      {/* Account Deletion Request with Transparent Retention Disclosure */}
      <section className="space-y-4 rounded-3xl border border-red-500/30 bg-[var(--bg-elevated)] p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
            aria-hidden="true"
          />
          <div className="space-y-2">
            <h2 className="font-display text-base font-bold text-red-700 dark:text-red-300">
              طلب حذف الحساب الشخصي
            </h2>
            <div className="space-y-1.5 rounded-2xl bg-[var(--bg-primary)] p-4 text-xs leading-relaxed text-[var(--text-secondary)]">
              <p className="font-semibold text-[var(--text-primary)]">
                ماذا يحدث بعد موافقة الإدارة على طلب الحذف؟
              </p>
              <ul className="list-disc space-y-1 ps-5">
                <li>
                  <strong>ما يُحذف ويُزال نهائياً:</strong> الصورة الشخصية الخاصة
                  من حاوية التخزين، العلامات المرجعية، الملاحظات، سجل البحث،
                  الإشعارات، سجل التقدم اليومي والدروس، محاولات الاختبارات،
                  وحجوزات الحلقات؛ كما تُزال بيانات الاسم والبريد والبيانات
                  الوصفية من الملف الشخصي وحساب الدخول مع إيقاف الاشتراك النشط
                  وحظر تسجيل الدخول نهائياً.
                </li>
                <li>
                  <strong>ما يُحتفظ به لأغراض التوثيق والمحاسبة:</strong> قيود
                  الطلبات والمدفوعات والإيصالات السابقة للامتثال المالي، وسجلات
                  التدقيق بالمعرّف الرقمي فقط، وكذلك رموز التحقق من الشهادات
                  الصادرة سابقاً مع تفعيل إخفاء اسمك تلقائياً في صفحة التحقق
                  العامة.
                </li>
              </ul>
            </div>
          </div>
        </div>

        {pendingDeletionRequest ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
            <div>
              <p className="font-bold text-[var(--text-primary)]">
                لديك طلب حذف حساب قيد المراجعة
              </p>
              <p className="mt-0.5 text-[var(--text-muted)]">
                تاريخ الطلب:{" "}
                {new Date(pendingDeletionRequest.createdAt).toLocaleDateString(
                  "ar-EG"
                )}
              </p>
            </div>
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                startTransition(async () => {
                  const res = await cancelAccountDeletionAction(
                    pendingDeletionRequest.id
                  );
                  setFeedback({
                    type: res.ok ? "ok" : "err",
                    text: res.ok ? res.message : res.error,
                  });
                  router.refresh();
                })
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2 font-semibold"
            >
              التراجع وإلغاء الطلب
            </button>
          </div>
        ) : (
          <form onSubmit={handleRequestDeletion} className="space-y-3">
            <textarea
              rows={2}
              value={deletionReason}
              onChange={(e) => setDeletionReason(e.target.value)}
              placeholder="سبب طلب الحذف (اختياري)..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-xs"
            />
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={retentionAck}
                onChange={(e) => setRetentionAck(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                أُقرّ باطلاعي على ما يُحذف وما يُحتفظ به لأغراض السجلات المالية
                والشهادات بعد اعتماد حذف الحساب.
              </span>
            </label>
            <button
              type="submit"
              disabled={isPending || !retentionAck}
              className="rounded-xl bg-red-600 px-5 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              إرسال طلب حذف الحساب
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
