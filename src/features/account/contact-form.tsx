"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Mail, Send } from "lucide-react";
import { submitContactMessageAction } from "@/features/account/contact-actions";

export function ContactForm() {
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await submitContactMessageAction({
        name,
        email,
        phone,
        subject,
        message,
        website,
      });
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setFeedback({ type: "ok", text: res.message });
      setName("");
      setEmail("");
      setPhone("");
      setSubject("");
      setMessage("");
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 shadow-sm sm:p-8"
    >
      <div className="flex items-center gap-2">
        <Mail
          className="h-5 w-5 text-[var(--accent-gold)]"
          aria-hidden="true"
        />
        <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
          أرسل رسالتك إلى فريق المنصة
        </h2>
      </div>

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

      {/* Honeypot anti-bot field hidden cleanly from sighted & assistive users */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="contact-website-hp">Website</label>
        <input
          id="contact-website-hp"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="contact-name"
            className="mb-1 block text-xs font-medium"
          >
            الاسم الكامل
          </label>
          <input
            id="contact-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="contact-email"
            className="mb-1 block text-xs font-medium"
          >
            البريد الإلكتروني
          </label>
          <input
            id="contact-email"
            type="email"
            required
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="contact-phone"
            className="mb-1 block text-xs font-medium"
          >
            رقم الهاتف / الواتساب (اختياري)
          </label>
          <input
            id="contact-phone"
            type="tel"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="contact-subject"
            className="mb-1 block text-xs font-medium"
          >
            الموضوع
          </label>
          <input
            id="contact-subject"
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-sm"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="contact-message"
          className="mb-1 block text-xs font-medium"
        >
          نص الرسالة
        </label>
        <textarea
          id="contact-message"
          rows={5}
          required
          minLength={10}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5 text-sm"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-7 py-3 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
      >
        <Send className="h-4 w-4" aria-hidden="true" />
        <span>{isPending ? "جارٍ الإرسال..." : "إرسال الرسالة"}</span>
      </button>
    </form>
  );
}
