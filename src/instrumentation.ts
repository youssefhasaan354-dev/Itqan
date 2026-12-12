export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertProductionBootSafety } =
      await import("@/lib/payments/mock-guard");
    await assertProductionBootSafety();
  }
}
