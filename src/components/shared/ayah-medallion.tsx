import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";

interface AyahMedallionProps {
  number: number | string;
  numeralStyle?: NumeralStyle;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Ornamental 8-pointed gold medallion marker for track badges,
 * timeline steps, and lesson lists. Keeps numbers legible and WCAG AA compliant.
 */
export function AyahMedallion({
  number,
  numeralStyle = "arabic_indic",
  size = "md",
  className = "",
}: AyahMedallionProps) {
  const dim = size === "sm" ? "h-8 w-8 text-[11px]" : "h-10 w-10 text-xs";
  const label =
    typeof number === "number" ? formatDigits(number, numeralStyle) : number;

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center font-bold text-[var(--accent-gold)] select-none ${dim} ${className}`}
    >
      <svg
        viewBox="0 0 40 40"
        aria-hidden="true"
        className="absolute inset-0 h-full w-full text-[var(--gold)]"
        fill="none"
      >
        <rect
          x="7"
          y="7"
          width="26"
          height="26"
          rx="2"
          stroke="currentColor"
          strokeOpacity="0.65"
          strokeWidth="1.2"
        />
        <rect
          x="7"
          y="7"
          width="26"
          height="26"
          rx="2"
          transform="rotate(45 20 20)"
          stroke="currentColor"
          strokeOpacity="0.55"
          strokeWidth="1.2"
        />
        <circle
          cx="20"
          cy="20"
          r="11.5"
          fill="var(--bg-secondary)"
          stroke="currentColor"
          strokeOpacity="0.35"
          strokeWidth="0.9"
        />
      </svg>
      <span className="relative z-10 leading-none">{label}</span>
    </span>
  );
}
