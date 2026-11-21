import { signedBody, reply } from "@/lib/hiring/public-route";
import { finishApplication, type FinishInput } from "@/lib/hiring/public-server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const signed = await signedBody(request, "/api/public/apply/finish");
  if (!signed.ok) return signed.response;
  return reply(await finishApplication(signed.body as FinishInput));
}
