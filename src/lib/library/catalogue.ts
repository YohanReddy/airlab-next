export const MAX_DOWNLOAD = 60 * 1024 * 1024;
const CACHE = "airlab-models-v2";

export interface Entry {
  id: string;
  uid?: string;
  name: string;
  provider: string;
  author?: string;
  license?: string;
  license_url?: string;
  source?: string;
  description?: string;
  download: string;
  download_url?: string;
  thumbnail?: string;
  triangles?: number | null;
  animated?: boolean;
  model?: string;
  groups: string[][];
}

export const CATEGORIES: [string, string, [string, string, string][]][] = [
  ["plants", "Plants", [["plant_cells", "Plant cells", "plant cell"], ["leaves", "Leaves", "leaf anatomy"], ["flowers", "Flowers", "flower anatomy"], ["roots", "Roots", "plant roots"]]],
  ["human", "Human body", [["cells", "Cells", "human cell"], ["organs", "Organs", "human organs"], ["heart", "Heart", "human heart anatomy"], ["lungs", "Lungs", "human lungs"], ["brain", "Brain", "human brain"], ["skeleton", "Skeleton", "human skeleton"]]],
  ["animals", "Animals", [["animal_cells", "Animal cells", "animal cell"], ["anatomy", "Anatomy", "animal anatomy"], ["insects", "Insects", "insect"], ["marine", "Marine life", "coral"]]],
  ["environment", "Environment", [["water_cycle", "Water cycle", "water cycle"], ["volcanoes", "Volcanoes", "volcano cross section"], ["ecosystems", "Ecosystems", "ecosystem"], ["rocks", "Rocks & fossils", "fossil"]]],
  ["chemistry", "Chemistry", [["atoms", "Atoms", "atomic structure"], ["particles", "Particles", "proton electron neutron"], ["molecules", "Molecules", "molecule"], ["crystals", "Crystals", "crystal structure"]]],
  ["physics", "Physics & space", [["solar_system", "Solar system", "solar system"], ["spacecraft", "Spacecraft", "spacecraft"], ["electricity", "Electricity", "electric circuit"], ["machines", "Mechanics", "mechanical gear"]]],
];

const clean = (v: unknown, limit = 180) => String(v ?? "").replace(/<[^>]+>/g, "").replace(/\n/g, " ").slice(0, limit);

function relevant(m: { name?: string; tags?: { name?: string }[] }, query: string) {
  const name = String(m.name || "").toLowerCase();
  const text = (name + " " + (m.tags || []).map((t) => t.name || "").join(" ")).toLowerCase();
  const any = (w: string[]) => w.some((x) => text.includes(x));
  const checks: Record<string, () => boolean> = {
    "plant cell": () => name.includes("plant") && name.includes("cell"),
    "animal cell": () => text.includes("animal") && text.includes("cell"),
    "human cell": () => text.includes("cell") && any(["human", "blood", "neuron", "nerve", "stem", "animal"]),
    "leaf anatomy": () => any(["leaf", "leaves"]),
    "human heart anatomy": () => text.includes("heart") && any(["human", "anatom", "organ", "cardiac", "medical"]),
    "human organs": () => any(["heart", "lung", "kidney", "liver", "brain", "organ", "intestin", "stomach"]),
    "water cycle": () => text.includes("water") && text.includes("cycle"),
    "atomic structure": () => any(["atom", "electron", "proton", "neutron"]),
    "proton electron neutron": () => ["electron", "proton", "neutron"].some((w) => new RegExp(`\\b${w}s?\\b`).test(text)),
    "solar system": () => any(["solar", "planet", "sun", "orbit"]),
  };
  return (checks[query.toLowerCase()] || (() => true))();
}

class Catalogue {
  seed: Entry[] = [];
  saved: Entry[] = [];
  cached = new Set<string>();
  private ready: Promise<void> | null = null;

  init() {
    return (this.ready ??= (async () => {
      this.seed = (await (await fetch("/data/catalogue.json")).json()).items;
      try { this.saved = JSON.parse(localStorage.getItem("airlab-saved-catalogue") || "[]"); } catch { this.saved = []; }
      try {
        const cache = await caches.open(CACHE);
        for (const req of await cache.keys()) this.cached.add(decodeURIComponent(new URL(req.url).pathname.split("/").pop() || ""));
      } catch { /* Cache Storage unavailable */ }
    })());
  }

  allEntries(): Entry[] {
    const map = new Map(this.seed.map((e) => [e.id, { ...e }]));
    for (const e of this.saved) {
      const old = map.get(e.id);
      const groups = old ? [...old.groups, ...e.groups].filter((g, i, a) => a.findIndex((h) => h.join() === g.join()) === i) : e.groups;
      map.set(e.id, { ...e, groups });
    }
    return [...map.values()];
  }

  initial(category: string, group: string) {
    return this.allEntries().filter((e) => (e.groups || []).some((g) => g[0] === category && g[1] === group));
  }

  remember(items: Entry[], category: string, group: string) {
    const map = new Map(this.saved.map((e) => [e.id, e]));
    for (const item of items) {
      const groups = [...(map.get(item.id)?.groups || item.groups || [])];
      if (!groups.some((g) => g[0] === category && g[1] === group)) groups.push([category, group]);
      map.set(item.id, { ...item, groups });
    }
    this.saved = [...map.values()].slice(-600);
    try { localStorage.setItem("airlab-saved-catalogue", JSON.stringify(this.saved)); } catch { /* storage full */ }
  }

  async search(provider: string, query: string, cursor: string | null = null): Promise<{ items: Entry[]; cursor: string | null }> {
    if (provider === "Smithsonian") {
      const start = +(cursor || 0);
      const url = "https://3d-api.si.edu/api/v1.0/content/file/search?" + new URLSearchParams({ q: query, file_type: "glb", file_quality: "Low", rows: "24", start: String(start) });
      const data = await (await fetch(url)).json();
      const items: Entry[] = [], seen = new Set<string>();
      for (const row of data.rows || []) {
        const c = row.content || {}, uid = c.model_url || row.url, file = c.uri || "";
        if (!uid || seen.has(uid) || !file.endsWith(".glb")) continue;
        seen.add(uid);
        items.push({ id: "smithsonian:" + uid, uid, name: clean(row.title), provider: "Smithsonian", source: "https://3d-api.si.edu/api/v1.0/content/file/search?" + new URLSearchParams({ model_url: uid }),
          author: "Smithsonian Institution", license: "Open Access / CC0", license_url: "https://www.si.edu/openaccess",
          description: "Museum scan from the Smithsonian Open Access 3D API. Usually a surface model, not internal anatomy.",
          download: "direct", download_url: file, thumbnail: "", triangles: null, groups: [] });
      }
      return { items, cursor: start + 24 < +(data.rowCount || 0) ? String(start + 24) : null };
    }
    const params: Record<string, string> = { type: "models", q: query, downloadable: "true", count: "24", max_face_count: "300000" };
    if (cursor) params.cursor = cursor;
    const data = await (await fetch("https://api.sketchfab.com/v3/search?" + new URLSearchParams(params))).json();
    const items: Entry[] = [];
    const slugs: Record<string, string> = { "CC Attribution": "by", "CC Attribution-ShareAlike": "by-sa", "CC Attribution-NonCommercial": "by-nc", "CC Attribution-NonCommercial-ShareAlike": "by-nc-sa", "CC0 Public Domain": "cc0" };
    for (const m of data.results || []) {
      if (!relevant(m, query)) continue;
      const license = m.license || {}, slug = license.slug || slugs[license.label] || "";
      if (!["by", "by-sa", "by-nc", "by-nc-sa", "cc0"].includes(slug)) continue;
      const images: { width?: number; url: string }[] = m.thumbnails?.images || [];
      const thumb = images.length ? images.reduce((a, b) => (Math.abs((b.width || 0) - 320) < Math.abs((a.width || 0) - 320) ? b : a)).url : "";
      items.push({ id: "sketchfab:" + m.uid, uid: m.uid, name: clean(m.name), provider: "Sketchfab", source: m.viewerUrl,
        author: clean(m.user?.displayName || m.user?.username), license: license.label || "Unknown",
        license_url: license.url || (slug === "cc0" ? "https://creativecommons.org/publicdomain/zero/1.0/" : `https://creativecommons.org/licenses/${slug}/4.0/`),
        description: "Community model. Inspect its accuracy and available mesh parts before teaching.",
        triangles: m.faceCount || 0, thumbnail: thumb, animated: (m.animationCount || 0) > 0, download: "account", groups: [] });
    }
    return { items, cursor: data.cursors?.next || null };
  }

  /** Download (or reuse from this browser's cache) the raw bytes of a model. */
  async obtain(entry: Entry, progress?: (frac: number | null) => void): Promise<Uint8Array> {
    const key = new Request(`/airlab-cache/${encodeURIComponent(entry.id)}`);
    let cache: Cache | null = null;
    try { cache = await caches.open(CACHE); const hit = await cache.match(key); if (hit) return new Uint8Array(await hit.arrayBuffer()); } catch { cache = null; }
    let url: string;
    if (entry.provider === "Sketchfab") {
      const reply = await fetch("/api/download?" + new URLSearchParams({ uid: entry.uid || "" }));
      const data = await reply.json().catch(() => ({}));
      if (!reply.ok) throw new Error(data.error || `Download service error (HTTP ${reply.status}).`);
      url = data.url;
    } else {
      url = entry.download_url || "";
      if (url.startsWith("https://3d.nih.gov/api/")) url = "/nih/" + url.slice("https://3d.nih.gov/api/".length);
    }
    if (!url) throw new Error("This entry has no download.");
    const bytes = await fetchBytes(url, progress);
    try { await cache?.put(key, new Response(bytes as BodyInit)); this.cached.add(entry.id); } catch { /* quota */ }
    return bytes;
  }

  isCached = (e: Entry) => e.download === "builtin" || this.cached.has(e.id);
}

async function fetchBytes(url: string, progress?: (f: number | null) => void) {
  const reply = await fetch(url);
  if (!reply.ok) throw new Error(`The model host returned HTTP ${reply.status}.`);
  const total = +(reply.headers.get("Content-Length") || 0);
  if (total > MAX_DOWNLOAD) throw new Error("This model is over the 60 MB download limit.");
  const reader = reply.body!.getReader(), chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    if (got > MAX_DOWNLOAD) { reader.cancel(); throw new Error("This model is over the 60 MB download limit."); }
    chunks.push(value);
    progress?.(total ? got / total : null);
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

export const catalogue = new Catalogue();
export { clean };
