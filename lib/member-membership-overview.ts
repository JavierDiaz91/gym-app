import type { Member, MemberMembershipPeriod } from "@/app/types/member";

export type MembershipDisplayKind = "current" | "expired" | "scheduled" | "none";

/** The database selects periods using the Argentina business date, not the browser clock. */
export function getMemberMembershipOverview(member: Member): {
  kind: MembershipDisplayKind;
  period: MemberMembershipPeriod | null;
  upcoming: MemberMembershipPeriod | null;
} {
  const upcoming = member.upcoming_membership ?? null;
  if (member.plan_name) {
    return {
      kind: "current",
      period: {
        plan_name: member.plan_name,
        payment_status: member.subscription_payment_status ?? null,
        start_date: member.subscription_start ?? null,
        end_date: member.subscription_end ?? null,
      },
      upcoming,
    };
  }
  if (member.previous_membership) {
    return { kind: "expired", period: member.previous_membership, upcoming };
  }
  if (upcoming) return { kind: "scheduled", period: upcoming, upcoming };
  return { kind: "none", period: null, upcoming: null };
}

export function hasPendingMembershipPayment(member: Member): boolean {
  return Boolean(
    (member.plan_name && member.subscription_payment_status === "pending") ||
    member.upcoming_membership?.payment_status === "pending"
  );
}

export function membershipPaymentLabel(paymentStatus?: string | null): string {
  if (paymentStatus === "paid") return "Pagado";
  if (paymentStatus === "pending") return "Pendiente de pago";
  return "Sin confirmar";
}
