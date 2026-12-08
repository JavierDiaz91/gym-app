import { SubscriptionView } from "./SubscriptionView";

export const dynamic = "force-dynamic";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ mp_order?: string | string[] }>;
}) {
  const params = await searchParams;
  return <SubscriptionView mpOrder={typeof params.mp_order === "string" ? params.mp_order : undefined} />;
}