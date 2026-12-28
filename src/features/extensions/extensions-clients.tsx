"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  registerForEventAction,
  submitTeacherApplicationAction,
  toggleMemorisationPlanItemAction,
} from "@/features/extensions/extensions-actions";

export function PlanCheckToggle({
  planId,
  field,
  label,
  checked,
}: {
  planId: string;
  field: "new_hifz_done" | "review_done" | "daily_wird_done";
  label: string;
  checked: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs">
      <input
        type="checkbox"
        checked={checked}
        disabled={isPending}
        onChange={(e) => {
          const val = e.target.checked;
          startTransition(async () => {
            await toggleMemorisationPlanItemAction({
              planId,
              field,
              value: val,
            });
            router.refresh();
          });
        }}
      />
      <span className={checked ? "text-[var(--text-muted)] line-through" : ""}>
        {label}
      </span>
    </label>
  );
}

export function EventRegisterButton({ eventId }: { eventId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            const res = await registerForEventAction(eventId);
            setMsg({
              ok: res.ok,
              text: res.ok ? (res.message ?? "تم التسجيل.") : res.error,
            });
            if (res.ok) router.refresh();
          })
        }
        className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
      >
        {isPending ? "جارٍ التسجيل..." : "تسجيل في الفعالية"}
      </button>
      {msg && (
        <p
          className={`text-[11px] ${msg.ok ? "text-[var(--status-success-text)]" : "text-red-600"}`}
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}

export function JoinTeacherForm() {
  const [isPending, startTransition] = useTransition();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [specialtiesAr, setSpecialtiesAr] = useState("");
  const [bioAr, setBioAr] = useState("");
  const [sampleUrl, setSampleUrl] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const res = await submitTeacherApplicationAction({
            fullName,
            email,
            phone,
            specialtiesAr,
            bioAr,
            sampleUrl,
          });
          setMsg({
            ok: res.ok,
            text: res.ok ? (res.message ?? "تم الإرسال.") : res.error,
          });
          if (res.ok) {
            setFullName("");
            setEmail("");
            setPhone("");
            setSpecialtiesAr("");
            setBioAr("");
            setSampleUrl("");
          }
        });
      }}
      className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 sm:p-8"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <input
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="الاسم الكامل *"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
        />
        <input
          required
          type="email"
          dir="ltr"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="البريد الإلكتروني *"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
        />
        <input
          type="tel"
          dir="ltr"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="الهاتف / واتساب"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
        />
        <input
          required
          value={specialtiesAr}
          onChange={(e) => setSpecialtiesAr(e.target.value)}
          placeholder="التخصص (تجويد، تحفيظ، قراءات...) *"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
        />
      </div>
      <textarea
        required
        rows={4}
        value={bioAr}
        onChange={(e) => setBioAr(e.target.value)}
        placeholder="نبذة عن الخبرة التعليمية والإجازات العلمية إن وجدت *"
        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
      />
      <input
        type="url"
        dir="ltr"
        value={sampleUrl}
        onChange={(e) => setSampleUrl(e.target.value)}
        placeholder="رابط خارجي لنموذج تلاوة أو شرح (YouTube / Google Drive / SoundCloud)"
        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
      />
      {msg && (
        <p
          role="alert"
          className={`text-xs ${msg.ok ? "text-[var(--status-success-text)]" : "text-red-600"}`}
        >
          {msg.text}
        </p>
      )}
      <button
        type="submit"
        disabled={isPending}
        className="rounded-xl bg-[var(--accent-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
      >
        {isPending ? "جارٍ الإرسال..." : "إرسال طلب الانضمام كمعلم"}
      </button>
    </form>
  );
}
