import { leaderOnlyPage } from "@/lib/helpers/page-guards";
import { HandbookEditor } from "@/components/admin/handbook-editor";
import {
  getHandbookDepartments,
  getHandbookPeoplePool,
} from "@/lib/supabase/queries/admin/handbook";
import { designationOptions, pickerPeople } from "../editor-data";

export const metadata = { title: "New handbook document" };

export default async function NewHandbookDocPage() {
  await leaderOnlyPage();
  const [people, departments] = await Promise.all([getHandbookPeoplePool(), getHandbookDepartments()]);

  return (
    <HandbookEditor
      departments={departments.filter((department) => !department.archived)}
      people={pickerPeople(people)}
      designations={designationOptions(people)}
    />
  );
}
