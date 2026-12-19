import type { ModelDef, Part } from "./types";

const OLLAMA = "http://localhost:11434";
let available: string | null | undefined;

/** Look for a small local model served by Ollama. Cached after the first check. */
export async function findLocalModel(): Promise<string | null> {
  if (available !== undefined) return available;
  try {
    const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(1500) });
    const names: string[] = ((await r.json()).models ?? []).map((m: { name: string }) => m.name);
    const prefer = ["qwen2.5:0.5b", "qwen2.5:1.5b", "llama3.2:1b", "llama3.2", "gemma3:1b", "gemma", "phi", "qwen"];
    available = prefer.map((p) => names.find((n) => n.startsWith(p))).find(Boolean) ?? names[0] ?? null;
  } catch {
    available = null;
  }
  return available;
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2).map((w) => w.replace(/s$/, ""));

export function bestPart(model: ModelDef, text: string): Part | null {
  const q = new Set(words(text));
  let best: Part | null = null, bestScore = 0;
  for (const p of model.parts) {
    const w = new Set([...words(p.name), ...words(p.id)]);
    let hit = 0;
    for (const t of w) if (q.has(t) || [...q].some((x) => x.length > 4 && (t.startsWith(x) || x.startsWith(t)))) hit++;
    const score = hit / Math.max(w.size, 1);
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return bestScore >= 0.5 ? best : null;
}

export interface TutorContext {
  model: ModelDef;
  selected: Part | null;
}

function localAnswer(q: string, { model, selected }: TutorContext): string {
  const asked = bestPart(model, q) ?? (/\b(this|that|it|here)\b/i.test(q) ? selected : null);
  if (asked) return `${asked.name}. ${asked.description}`;
  if (/\b(how many|list|parts|contain|inside)\b/i.test(q)) return `The ${model.name} has ${model.parts.length} parts: ${model.parts.map((p) => p.name).join(", ")}.`;
  if (/\b(what is|tell me about|explain)\b/i.test(q) && !asked) return `This is the ${model.name}. ${model.subtitle}. Point at a part, or ask me about one.`;
  return `I can describe any part of the ${model.name}. Try pointing at one, or ask me about ${model.parts[Math.min(2, model.parts.length - 1)].name.toLowerCase()}.`;
}

export async function ask(q: string, ctx: TutorContext): Promise<string> {
  const model = await findLocalModel();
  if (!model) return localAnswer(q, ctx);
  const facts = ctx.model.parts.map((p) => `${p.name}: ${p.description}`).join("\n");
  try {
    const r = await fetch(`${OLLAMA}/api/chat`, {
      method: "POST",
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        model,
        stream: false,
        options: { temperature: 0.4, num_predict: 120 },
        messages: [
          {
            role: "system",
            content:
              "You are ARC, the voice of a holographic science lab. Answer in at most two short spoken sentences, calm and precise, like a ship's computer. No markdown. " +
              `The student is looking at: ${ctx.model.name}. ${ctx.selected ? `They selected: ${ctx.selected.name}. ` : ""}Facts:\n${facts}`,
          },
          { role: "user", content: q },
        ],
      }),
    });
    const text = (await r.json()).message?.content?.trim();
    return text || localAnswer(q, ctx);
  } catch {
    available = undefined;
    return localAnswer(q, ctx);
  }
}
