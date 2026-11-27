import { notFound } from "next/navigation";
import { ClientFileList, ClientFilesUpload } from "@/components/clients/client-files";
import { TabPage } from "@/components/shared/tab-page";
import { clientContext } from "@/lib/clients/access";
import { MAX_CLIENT_FILES } from "@/lib/clients/types";
import { getClientFiles } from "@/lib/supabase/queries/clients/files";

export const metadata = { title: "Client · Files" };

export default async function ClientFilesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [ctx, { available, files }] = await Promise.all([clientContext(), getClientFiles(id)]);
  if (!ctx) notFound();
  if (!available) {
    return (
      <TabPage description="File storage isn't connected on this deployment.">
        <span />
      </TabPage>
    );
  }
  return (
    <TabPage description={`${files.length} of ${MAX_CLIENT_FILES} files`} action={<ClientFilesUpload clientId={id} count={files.length} />}>
      <ClientFileList clientId={id} files={files} meId={ctx.me.id} leader={ctx.leader} />
    </TabPage>
  );
}
