import { ClientsTab } from "../clients-tab";

export const metadata = { title: "Clients · Archived" };

export default function Page() {
  return <ClientsTab status="archived" />;
}
