import type { OrderStatus, PaymentStatus } from "@/lib/payments/state-machine";

export type PaymentProviderId =
  "mock" | "manual" | "paymob" | "stripe" | "free";

export type MockSimulationOutcome =
  "success" | "failure" | "pending" | "delayed_webhook";

export interface CreateCheckoutInput {
  orderId: string;
  orderNumber: string;
  amountCents: number;
  currency: string;
  idempotencyKey: string;
  methodCode: string;
  userId: string;
  simulationOutcome?: MockSimulationOutcome;
}

export interface CreateCheckoutOutput {
  ok: true;
  providerOrderId?: string | null;
  providerPaymentId: string;
  initialOrderStatus: OrderStatus;
  initialPaymentStatus: PaymentStatus;
  redirectUrl?: string | null;
  requiresReceipt: boolean;
}

export interface CreateCheckoutFailure {
  ok: false;
  error: string;
}

export interface VerifyWebhookInput {
  rawBody: string;
  headers: Record<string, string | undefined>;
  nowMs?: number;
}

export interface VerifiedPaymentEvent {
  eventId: string;
  provider: PaymentProviderId;
  providerOrderId?: string | null;
  providerPaymentId: string | null;
  orderId: string;
  eventType:
    | "payment.succeeded"
    | "payment.failed"
    | "payment.pending"
    | "payment.refunded"
    | "payment.partially_refunded";
  amountCents: number;
  currency?: string;
  refundedCents?: number;
  reason?: string;
  rawPayload: Record<string, unknown>;
}

export type VerifyWebhookResult =
  | { ok: true; event: VerifiedPaymentEvent }
  | { ok: false; statusCode: 400 | 401 | 403; error: string };

export interface NormalizedPaymentTransition {
  orderId: string;
  targetOrderStatus: OrderStatus;
  targetPaymentStatus: PaymentStatus;
  refundedCents?: number;
  reason?: string;
  providerPaymentId: string | null;
  rawPayload: Record<string, unknown>;
}

export interface RefundInput {
  orderId: string;
  providerPaymentId: string | null;
  refundAmountCents: number;
  totalAmountCents: number;
  alreadyRefundedCents: number;
  reason: string;
}

export type RefundResult =
  | {
      ok: true;
      nextOrderStatus: "refunded" | "partially_refunded";
      nextPaymentStatus: "refunded" | "partially_refunded";
      newRefundedCents: number;
    }
  | { ok: false; error: string };

export interface GetStatusInput {
  orderId: string;
  providerPaymentId: string | null;
  currentOrderStatus: OrderStatus;
  currentPaymentStatus: PaymentStatus;
}

export interface ProviderStatusResult {
  ok: true;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  providerPaymentId: string | null;
}

export interface PaymentProvider {
  readonly id: PaymentProviderId;
  readonly labelAr: string;
  isConfigured(): boolean;
  createCheckout(
    input: CreateCheckoutInput
  ): Promise<CreateCheckoutOutput | CreateCheckoutFailure>;
  verifyWebhook(input: VerifyWebhookInput): Promise<VerifyWebhookResult>;
  handleEvent(event: VerifiedPaymentEvent): NormalizedPaymentTransition;
  refund(input: RefundInput): Promise<RefundResult>;
  getStatus(input: GetStatusInput): Promise<ProviderStatusResult>;
}
