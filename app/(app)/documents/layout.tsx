import { redirect } from "next/navigation";
import { clientNav } from "@/lib/clients/access";

export default async function DocumentsLayout({ children }: { children: React.ReactNode }) {
  if (!(await clientNav()).proposals) redirect("/");
  return <>{children}</>;
}
