import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/queries/profile";
import { OrgChart } from "@/components/admin/org-chart";
import { TabPage } from "@/components/shared/tab-page";
import { loadPeople } from "../people-data";

export const metadata = { title: "People · Org chart" };

export default async function OrgChartPage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== "owner" && profile?.role !== "admin") {
    redirect("/people/team");
  }

  const { employees, departments, roots, unsupervised, description } = await loadPeople();

  return (
    <TabPage
      description={description}
    >

      <OrgChart roots={roots} unsupervised={unsupervised} employees={employees} departments={departments} />
    </TabPage>
  );
}
