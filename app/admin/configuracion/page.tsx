import { getSession } from "@/app/actions";
import { redirect } from "next/navigation";
import ConfiguracionClient from "./ConfiguracionClient";

export default async function ConfiguracionPage() {
  const session = await getSession();
  if (!session || session.role !== "admin" || session.gymId == null || !Number.isSafeInteger(session.gymId) || session.gymId <= 0) {
    redirect("/login");
  }

  return <ConfiguracionClient gymId={session.gymId} billingPolicyDraftsEnabled={process.env.ENABLE_GYM_BILLING_POLICY_DRAFTS === "true"} />;
}

