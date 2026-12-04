import { redirect } from "next/navigation";
import { getSession } from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function PaymentReturnPage() {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  switch (session.role) {
    case "member":
      redirect("/miembro/membresia");

    case "admin":
      redirect("/admin/pagos");

    default:
      redirect("/");
  }
}