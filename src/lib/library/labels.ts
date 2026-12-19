// Science names for the meshes inside downloaded models (data: /data/part_labels.json).
interface Rule { name: string; description: string; re: string; rx: RegExp; domains?: string[] }
interface Data {
  generic: Set<string>;
  domains: { domain: string; rx: RegExp }[];
  glossary: Rule[];
  whole: Rule[];
  models: Record<string, Rule[]>;
}
let data: Data | null = null;

export async function loadLabels(): Promise<Data> {
  if (data) return data;
  try {
    const raw = await (await fetch("/data/part_labels.json")).json();
    const compile = (list: Omit<Rule, "rx">[]) => list.map((r) => ({ ...r, rx: new RegExp(r.re) })) as Rule[];
    data = {
      generic: new Set<string>(raw.generic),
      domains: raw.domains.map((d: { domain: string; re: string }) => ({ domain: d.domain, rx: new RegExp(d.re) })),
      glossary: compile(raw.glossary),
      whole: compile(raw.whole),
      models: Object.fromEntries(Object.entries(raw.models as Record<string, Omit<Rule, "rx">[]>).map(([k, v]) => [k, compile(v)])),
    };
  } catch (err) {
    console.warn("Part labels unavailable", err);
    data = { generic: new Set(), domains: [], glossary: [], whole: [], models: {} };
  }
  return data;
}

export function normalise(value: unknown): string {
  return String(value ?? "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Za-z])(\d+)(?=$|[^A-Za-z0-9])/g, "$1 $2")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export interface EntryLike { id: string; name: string; provider?: string; groups?: string[][] }

export function modelDomain(entry: EntryLike): string {
  const text = normalise([entry.name, ...(entry.groups || []).flat()].join(" "));
  return data?.domains.find((d) => d.rx.test(text))?.domain || "body";
}

export function wholeLabel(entry: EntryLike) {
  const title = String(entry.name || "Model").toLowerCase().replace(/[^a-z0-9.]+/g, " ");
  const hit = data?.whole.find((r) => r.rx.test(title));
  if (hit) return { name: hit.name, description: hit.description };
  const name = String(entry.name || "Model").replace(/[_|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return { name, description: `A 3D model from ${entry.provider || "an online library"}. Its creator did not name its parts, so AirLab shows it as one object.` };
}

export function partLabel(entry: EntryLike, domain: string, candidates: string[]) {
  const parts = candidates.map(normalise).filter(Boolean);
  const path = parts.join(" | ");
  for (const r of data?.models[entry.id] || []) if (r.rx.test(path)) return r.name ? { name: r.name, description: r.description } : null;
  for (const text of parts) {
    const hit = data?.glossary.find((r) => (!r.domains || r.domains.includes(domain)) && r.rx.test(text));
    if (hit) return { name: hit.name, description: hit.description };
  }
  const words = (parts[0] || "").split(" ").filter((w) => w.length > 2 && /^[a-z]+$/.test(w) && !data?.generic.has(w));
  if (words.length && words.join("").length >= 4) {
    const name = words.slice(0, 4).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
    return { name, description: "This is the name the model's creator gave this piece. AirLab has not checked it." };
  }
  return null;
}

export const UNNAMED_DESCRIPTION =
  "The model's creator did not name this piece, so AirLab can't say which structure it is. Compare its shape and colour with a labelled diagram.";
