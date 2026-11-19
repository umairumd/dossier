import { redirect } from "next/navigation";

// Files moved to its own page under Manage.
export default function OldFilesPage() {
  redirect("/files");
}
