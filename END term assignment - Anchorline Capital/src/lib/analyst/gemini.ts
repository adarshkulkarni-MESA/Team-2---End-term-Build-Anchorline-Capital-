import { env } from "../env";

/** Minimal Google Gemini client (REST, structured JSON output). Used when GEMINI_API_KEY is set and no Anthropic key is. */
export interface GeminiResult { json: unknown; tokensIn: number; tokensOut: number }

/** JSON-Schema -> Gemini responseSchema (upper-case types; drops keywords Gemini does not take). */
export function toGeminiSchema(s: any): any {
  if (!s || typeof s !== "object") return s;
  const out: any = {};
  if (s.type) out.type = String(s.type).toUpperCase();
  if (s.description) out.description = s.description;
  if (s.enum) out.enum = s.enum;
  if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
  if (s.required) out.required = s.required;
  if (s.items) out.items = toGeminiSchema(s.items);
  return out;
}

export async function geminiJson(opts: { model: string; system: string; user: string; schema: any; maxTokens: number }): Promise<GeminiResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": env.geminiKey! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: "user", parts: [{ text: opts.user }] }],
      generationConfig: {
        temperature: 0, maxOutputTokens: opts.maxTokens, responseMimeType: "application/json",
        responseSchema: toGeminiSchema(opts.schema),
      },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`Gemini API ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j: any = await res.json();
  const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
  if (!text) throw new Error(`Gemini returned no content (${j.candidates?.[0]?.finishReason ?? j.promptFeedback?.blockReason ?? "unknown"})`);
  let json: unknown;
  try { json = JSON.parse(text); } catch { throw new Error("Gemini returned invalid JSON"); }
  const u = j.usageMetadata ?? {};
  return { json, tokensIn: Number(u.promptTokenCount ?? 0), tokensOut: Number(u.candidatesTokenCount ?? 0) + Number(u.thoughtsTokenCount ?? 0) };
}
