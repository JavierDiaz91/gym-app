
import dotenv from "dotenv";
import path from "path";

dotenv.config({
  path: path.resolve(process.cwd(), ".env"),
});

import {
  runMercadoPagoAutoReconciliation,
} from "../services/mercadopago-auto-reconciliation";

async function main(): Promise<void> {
  console.info("[MP RECONCILIATION JOB START]");

  const result =
    await runMercadoPagoAutoReconciliation();

  console.info(
    "[MP RECONCILIATION JOB RESULT]",
    JSON.stringify(result)
  );

  if (
    result.errors > 0 ||
    result.status === "lock_lost"
  ) {
    process.exitCode = 1;
  }
}

main().catch(() => {
  console.error("[MP RECONCILIATION JOB FATAL]");
  process.exitCode = 1;
});
