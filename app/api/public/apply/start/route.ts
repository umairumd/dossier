import { signedBody, reply } from "@/lib/hiring/public-route";
import { startApplication, type StartInput } from "@/lib/hiring/public-server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const signed = await signedBody(request, "/api/public/apply/start");
  if (!signed.ok) return signed.response;
  return reply(await startApplication(signed.body as StartInput));
}
