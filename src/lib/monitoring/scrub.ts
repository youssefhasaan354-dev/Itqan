export function scrubSensitiveText(input: string, maxLen = 400): string {
  return input
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[JWT]")
    .replace(/sb_[a-z]+_[A-Za-z0-9_-]{6,}/gi, "[SUPABASE_KEY]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[EMAIL]")
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[DB_URI]")
    .slice(0, maxLen)
    .trim();
}
