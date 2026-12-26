export interface SmtpConfigState {
  configured: boolean;
  host: string | null;
  port: number;
  user: string | null;
  from: string | null;
}

export function getSmtpConfigState(): SmtpConfigState {
  const host = process.env.SMTP_HOST?.trim() || null;
  const user = process.env.SMTP_USER?.trim() || null;
  const pass = process.env.SMTP_PASS?.trim() || null;
  const from = process.env.SMTP_FROM?.trim() || null;
  const rawPort = Number.parseInt(process.env.SMTP_PORT ?? "587", 10);
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 587;

  return {
    configured: Boolean(host && user && pass && from),
    host,
    port,
    user,
    from,
  };
}
