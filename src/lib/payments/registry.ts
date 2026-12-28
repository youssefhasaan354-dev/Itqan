import { ManualPaymentProvider } from "@/lib/payments/providers/manual-provider";
import { MockPaymentProvider } from "@/lib/payments/providers/mock-provider";
import { PaymobSandboxProvider } from "@/lib/payments/providers/paymob-provider";
import { StripeStubProvider } from "@/lib/payments/providers/external-stubs";
import type {
  PaymentProvider,
  PaymentProviderId,
} from "@/lib/payments/provider";

const PROVIDER_REGISTRY: Record<
  Exclude<PaymentProviderId, "free">,
  PaymentProvider
> = {
  mock: new MockPaymentProvider(),
  manual: new ManualPaymentProvider(),
  paymob: new PaymobSandboxProvider(),
  stripe: StripeStubProvider,
};

export function getPaymentProvider(
  providerId: PaymentProviderId | string
): PaymentProvider {
  if (providerId in PROVIDER_REGISTRY) {
    return PROVIDER_REGISTRY[providerId as Exclude<PaymentProviderId, "free">];
  }
  return PROVIDER_REGISTRY.manual;
}
