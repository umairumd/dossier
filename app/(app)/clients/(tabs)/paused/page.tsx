import { ClientsTab } from "../clients-tab";

export const metadata = { title: "Clients · Paused" };

export default function Page() {
  return <ClientsTab status="paused" />;
}
