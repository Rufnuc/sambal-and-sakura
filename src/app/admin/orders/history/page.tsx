import { OrderHistory } from "@/components/admin/order-history";
import { requireSectionPage } from "@/server/admin-page";

export default async function AdminOrderHistoryPage() {
  await requireSectionPage("orders");
  return <OrderHistory />;
}
