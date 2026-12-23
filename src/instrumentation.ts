export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const dns = await import("node:dns");
    dns.setDefaultResultOrder("ipv4first");
    const { assertProductionBootSafety } =
      await import("@/lib/payments/mock-guard");
    await assertProductionBootSafety();
  }
}
