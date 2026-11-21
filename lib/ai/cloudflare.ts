// Calls a model on Cloudflare Workers AI over HTTPS. Nothing is hosted by
// us: the request goes to Cloudflare's API with an API token, like the
// bucket's. Server and scripts only. Never throws.
//
//   CF_AI_TOKEN    an API token with the Workers AI permission
//   CF_ACCOUNT_ID  optional; the R2 account id is used when it is not set
//   CF_AI_MODEL    optional; Llama 3.3 70B unless set

export const DEFAULT_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

/** True when Cloudflare refused because the day's free allowance is used up. */
export function isQuotaError(error: string): boolean {
  return /daily free allocation|neurons/i.test(error);
}

export interface AiReply {
  text: string;
  model: string;
  tokensIn: number | null;
  tokensOut: number | null;
}

export function isAiConfigured(): boolean {
  return Boolean(process.env.CF_AI_TOKEN && (process.env.CF_ACCOUNT_ID || process.env.R2_ACCOUNT_ID));
}

export async function runModel(input: {
  system: string;
  user: string;
  maxTokens?: number;
  /** Default 45 s; reasoning models can need more. */
  timeoutMs?: number;
}): Promise<{ ok: true; reply: AiReply } | { ok: false; error: string }> {
  const token = process.env.CF_AI_TOKEN;
  const account = process.env.CF_ACCOUNT_ID || process.env.R2_ACCOUNT_ID;
  if (!token || !account) return { ok: false, error: "Workers AI is not set up (CF_AI_TOKEN)." };
  const model = process.env.CF_AI_MODEL || DEFAULT_AI_MODEL;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? (model.includes("gpt-oss") ? 120_000 : 45_000));
  try {
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
      method: "POST",
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.user },
        ],
        // Reasoning models (gpt-oss) think before answering and that counts
        // as output: give them room and ask them to keep the thinking short.
        max_tokens: model.includes("gpt-oss") ? Math.max(input.maxTokens ?? 900, 6000) : (input.maxTokens ?? 900),
        ...(model.includes("gpt-oss") ? { reasoning: { effort: "low" } } : {}),
        temperature: 0.2,
      }),
    });
    const body = (await response.json().catch(() => null)) as {
      success?: boolean;
      errors?: { message?: string }[];
      result?: {
        response?: unknown;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        // OpenAI-style replies, which some models return.
        choices?: { message?: { content?: unknown } }[];
        output?: { type?: string; content?: { type?: string; text?: unknown }[] }[];
      };
    } | null;
    if (!response.ok || !body?.success) {
      const message = body?.errors?.[0]?.message ?? `HTTP ${response.status}`;
      return { ok: false, error: `Workers AI refused the request: ${message}` };
    }
    const result = body.result;
    const fromChoices = result?.choices?.[0]?.message?.content;
    const fromOutput = result?.output
      ?.filter((item) => item.type === "message")
      .flatMap((item) => item.content ?? [])
      .map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("");
    const raw =
      (typeof result?.response === "string" && result.response.trim() ? result.response : null) ??
      (typeof fromChoices === "string" && fromChoices.trim() ? fromChoices : null) ??
      (fromOutput && fromOutput.trim() ? fromOutput : null) ??
      result?.response;
    if (!raw || (typeof raw === "string" && !raw.trim())) {
      return { ok: false, error: `The model returned no answer. Reply keys: ${Object.keys(result ?? {}).join(", ") || "none"}` };
    }
    return {
      ok: true,
      reply: {
        text: typeof raw === "string" ? raw : JSON.stringify(raw ?? ""),
        model,
        tokensIn: body.result?.usage?.prompt_tokens ?? null,
        tokensOut: body.result?.usage?.completion_tokens ?? null,
      },
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not reach Workers AI." };
  } finally {
    clearTimeout(timer);
  }
}
