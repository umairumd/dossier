import { redirect } from "next/navigation";

/** Moved into the Money tab. */
export default async function Moved({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/clients/${id}/money?view=proposals`);
}
