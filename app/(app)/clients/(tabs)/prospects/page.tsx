import { ClientsTab } from "../clients-tab";

export const metadata = { title: "Clients · Prospects" };

export default function Page() {
  return <ClientsTab status="prospect" />;
}
