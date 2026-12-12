import type {
  CreateCheckoutFailure,
  CreateCheckoutInput,
  GetStatusInput,
  NormalizedPaymentTransition,
  PaymentProvider,
  ProviderStatusResult,
  RefundInput,
  RefundResult,
  VerifiedPaymentEvent,
  VerifyWebhookInput,
  VerifyWebhookResult,
} from "@/lib/payments/provider";

class DisabledExternalProviderStub implements PaymentProvider {
  readonly id: "paymob" | "stripe";
  readonly labelAr: string;
  private readonly checkEnvFn: () => boolean;

  constructor(
    id: "paymob" | "stripe",
    labelAr: string,
    checkEnvFn: () => boolean
  ) {
    this.id = id;
    this.labelAr = labelAr;
    this.checkEnvFn = checkEnvFn;
  }

  isConfigured(): boolean {
    return this.checkEnvFn();
  }

  async createCheckout(
    _input: CreateCheckoutInput
  ): Promise<CreateCheckoutFailure> {
    return {
      ok: false,
      error: `بوابة ${this.labelAr} غير مفعّلة بعد؛ يُرجى ضبط مفاتيح الربط في البيئة أو استخدام الدفع اليدوي/التجريبي.`,
    };
  }

  async verifyWebhook(
    _input: VerifyWebhookInput
  ): Promise<VerifyWebhookResult> {
    return {
      ok: false,
      statusCode: 401,
      error: `بوابة ${this.labelAr} غير مفعّلة أو مفتاح التحقق مفقود.`,
    };
  }

  handleEvent(event: VerifiedPaymentEvent): NormalizedPaymentTransition {
    return {
      orderId: event.orderId,
      targetOrderStatus: "pending",
      targetPaymentStatus: "initiated",
      providerPaymentId: event.providerPaymentId,
      rawPayload: event.rawPayload,
    };
  }

  async refund(_input: RefundInput): Promise<RefundResult> {
    return {
      ok: false,
      error: `استرداد ${this.labelAr} يتطلب تفعيل مفاتيح البوابة أولاً.`,
    };
  }

  async getStatus(input: GetStatusInput): Promise<ProviderStatusResult> {
    return {
      ok: true,
      orderStatus: input.currentOrderStatus,
      paymentStatus: input.currentPaymentStatus,
      providerPaymentId: input.providerPaymentId,
    };
  }
}

export const PaymobStubProvider = new DisabledExternalProviderStub(
  "paymob",
  "Paymob",
  () =>
    Boolean(
      process.env.PAYMOB_API_KEY &&
      process.env.PAYMOB_INTEGRATION_ID &&
      process.env.PAYMOB_IFRAME_ID &&
      process.env.PAYMOB_HMAC_SECRET
    )
);

export const StripeStubProvider = new DisabledExternalProviderStub(
  "stripe",
  "Stripe",
  () =>
    Boolean(
      process.env.STRIPE_SECRET_KEY &&
      process.env.STRIPE_WEBHOOK_SECRET &&
      process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
    )
);
