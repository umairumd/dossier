import { redirect } from "next/navigation";

// The intake sections now live on the Profile tab, with rules, contacts and channels.
export default async function ClientIntakePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/clients/${id}/profile`);
}
