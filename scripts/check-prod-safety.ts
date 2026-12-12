import { loadLocalEnv } from "./env-loader";
import { assertProductionBootSafety } from "../src/lib/payments/mock-guard";

async function main() {
  loadLocalEnv();
  await assertProductionBootSafety();
  console.log("Production safety check passed.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
