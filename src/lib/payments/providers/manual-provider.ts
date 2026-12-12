import type {
  CreateCheckoutInput,
  CreateCheckoutOutput,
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

export class ManualPaymentProvider implements PaymentProvider {
  readonly id = "manual" as const;
  readonly labelAr = "الدفع اليدوي بالإيصال";

  isConfigured(): boolean {
    return true;
  }

  async createCheckout(
    input: CreateCheckoutInput
  ): Promise<CreateCheckoutOutput> {
    return {
      ok: true,
      providerPaymentId: `manual_${input.methodCode}_${input.orderNumber}`,
      initialOrderStatus: "pending",
      initialPaymentStatus: "initiated",
      requiresReceipt: true,
    };
  }

  async verifyWebhook(
    _input: VerifyWebhookInput
  ): Promise<VerifyWebhookResult> {
    return {
      ok: false,
      statusCode: 400,
      error: "وسيلة الدفع اليدوية لا تستخدم Webhooks خارجية.",
    };
  }

  handleEvent(event: VerifiedPaymentEvent): NormalizedPaymentTransition {
    return {
      orderId: event.orderId,
      targetOrderStatus: "pending_review",
      targetPaymentStatus: "pending_review",
      providerPaymentId: event.providerPaymentId,
      rawPayload: event.rawPayload,
    };
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    const amount = Math.trunc(input.refundAmountCents);
    if (amount <= 0) {
      return { ok: false, error: "مبلغ الاسترداد غير صالح." };
    }
    const nextTotal = input.alreadyRefundedCents + amount;
    if (nextTotal > input.totalAmountCents) {
      return { ok: false, error: "مبلغ الاسترداد يتجاوز المبلغ المدفوع." };
    }
    const isFull = nextTotal === input.totalAmountCents;
    return {
      ok: true,
      nextOrderStatus: isFull ? "refunded" : "partially_refunded",
      nextPaymentStatus: isFull ? "refunded" : "partially_refunded",
      newRefundedCents: nextTotal,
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
