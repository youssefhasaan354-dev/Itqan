import "server-only";

import { getServerEnv } from "@/config/env";

export interface PaymentProvidersReadiness {
  paymobConfigured: boolean;
  stripeConfigured: boolean;
  smtpConfigured: boolean;
}

export function getIntegrationsReadiness(): PaymentProvidersReadiness {
  const env = getServerEnv();
  return {
    paymobConfigured: Boolean(
      env.PAYMOB_API_KEY &&
      env.PAYMOB_INTEGRATION_ID &&
      env.PAYMOB_IFRAME_ID &&
      env.PAYMOB_HMAC_SECRET
    ),
    stripeConfigured: Boolean(
      env.STRIPE_SECRET_KEY &&
      env.STRIPE_WEBHOOK_SECRET &&
      env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
    ),
    smtpConfigured: Boolean(
      env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.SMTP_FROM
    ),
  };
}
