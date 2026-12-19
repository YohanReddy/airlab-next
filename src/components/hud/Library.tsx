"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Globe, Search, X } from "lucide-react";
import { actions, respond } from "@/lib/actions";
import { CATEGORIES, catalogue, type Entry } from "@/lib/library/catalogue";
import { useApp } from "@/lib/store";

type Status = { state: "loading"; frac: number | null } | { state: "error"; message: string };

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);

/** Entries whose name, description or shelf matches every word of the query. */
function matches(e: Entry, q: string) {
  const hay = [e.name, e.description, e.provider, ...(e.groups || []).flat()].join(" ").toLowerCase();
  return words(q).every((w) => hay.includes(w.replace(/s$/, "")));
}

/** Open one catalogue entry: a built-in model straight away, anything else downloaded, parsed and labelled. */
export async function openEntry(entry: Entry, onProgress?: (f: number | null) => void) {
  const s = useApp.getState();
  if (entry.download === "builtin") {
    const i = s.models.findIndex((m) => m.id === entry.model);
    if (i >= 0) { actions.openModel(i); actions.library(false); }
    return;
  }
  const existing = s.models.findIndex((m) => m.id === entry.id);
  if (existing >= 0) { actions.openModel(existing); actions.library(false); return; }
  const bytes = await catalogue.obtain(entry, onProgress);
  const { loadModel } = await import("@/lib/library/loader");
  const model = await loadModel(bytes, entry);
  const i = useApp.getState().addModel(model);
  useApp.getState().selectModel(i);
  actions.library(false);
  const named = model.parts.filter((p) => !p.unnamed).length;
  respond(`${model.name.split(/[-|]/)[0].trim()}. ${model.parts.length} part${model.parts.length === 1 ? "" : "s"}${named && model.parts.length > 1 ? `, ${named} identified` : ""}.`);
}

export function Library() {
  const open = useApp((s) => s.libraryOpen);
  const query = useApp((s) => s.libraryQuery);
  const set = useApp((s) => s.set);
  const [ready, setReady] = useState(false);
  const [cat, setCat] = useState(CATEGORIES[1][0]);
  const [group, setGroup] = useState<string | null>(null);
  const [online, setOnline] = useState<{ items: Entry[]; busy: boolean; error: string; provider: string } | null>(null);
  const [status, setStatus] = useState<Record<string, Status>>({});

  useEffect(() => { if (open) catalogue.init().then(() => setReady(true)); }, [open]);
  // A new spoken or typed query drops any previous online results.
  useEffect(() => { setOnline(null); }, [query]);

  const items = useMemo(() => {
    if (!ready) return [];
    const all = catalogue.allEntries();
    if (online) return online.items;
    if (query.trim()) return all.filter((e) => matches(e, query));
    return all.filter((e) => (e.groups || []).some((g) => g[0] === cat && (!group || g[1] === group)));
  }, [ready, cat, group, query, online]);

  if (!open) return null;
  const category = CATEGORIES.find((c) => c[0] === cat)!;

  const choose = async (e: Entry) => {
    if (status[e.id]?.state === "loading") return;
    setStatus((m) => ({ ...m, [e.id]: { state: "loading", frac: null } }));
    try {
      await openEntry(e, (frac) => setStatus((m) => ({ ...m, [e.id]: { state: "loading", frac } })));
      setStatus((m) => { const n = { ...m }; delete n[e.id]; return n; });
    } catch (err) {
      setStatus((m) => ({ ...m, [e.id]: { state: "error", message: (err as Error).message } }));
    }
  };

  const searchOnline = async (provider: "Sketchfab" | "Smithsonian") => {
    const q = query.trim() || (group ? category[2].find((g) => g[0] === group)?.[2] : category[2][0][2]) || "anatomy";
    setOnline({ items: [], busy: true, error: "", provider });
    try {
      const { items } = await catalogue.search(provider, q);
      setOnline({ items, busy: false, error: items.length ? "" : "Nothing found.", provider });
    } catch {
      setOnline({ items: [], busy: false, error: `Could not reach ${provider}.`, provider });
    }
  };

  const scroll = (d: number) => document.querySelector<HTMLElement>("[data-scroll]")?.scrollBy({ top: d * 320, behavior: "smooth" });

  return (
    <div className="absolute inset-0 z-[44] grid place-items-center bg-[rgba(230,240,250,.45)] backdrop-blur-[3px]" onClick={() => actions.library(false)}>
      <div className="panel fade-up flex h-[min(760px,86vh)] w-[min(1180px,94vw)] overflow-hidden !rounded-[26px]" onClick={(e) => e.stopPropagation()}>
        {/* shelves */}
        <aside className="flex w-56 shrink-0 flex-col gap-1 border-r border-[var(--line)] p-3">
          <div className="eyebrow px-3 pb-2 pt-1">Archive</div>
          {CATEGORIES.map(([id, label, groups]) => (
            <div key={id}>
              <button data-g className="btn w-full" aria-pressed={!query && !online && cat === id && !group} onClick={() => { setCat(id); setGroup(null); setOnline(null); set({ libraryQuery: "" }); }}>
                {label}<span className="mono ml-auto text-[10px] text-[var(--dim)]">{ready ? catalogue.allEntries().filter((e) => e.groups?.some((g) => g[0] === id)).length : ""}</span>
              </button>
              {cat === id && !query && !online && (
                <div className="ml-3 flex flex-col border-l border-[var(--line)] pl-2">
                  {groups.map(([gid, glabel]) => (
                    <button key={gid} data-g className="btn !py-1.5 !text-[12px]" aria-pressed={group === gid} onClick={() => setGroup(group === gid ? null : gid)}>{glabel}</button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-[var(--line)] p-3">
            <label className="flex flex-1 items-center gap-2 rounded-full bg-white/70 px-4 py-2.5 ring-1 ring-[var(--line)] focus-within:ring-[var(--accent)]">
              <Search size={16} className="text-[var(--dim)]" />
              <input
                autoFocus
                value={query}
                onChange={(e) => set({ libraryQuery: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Escape") actions.library(false); if (e.key === "Enter" && !items.length) searchOnline("Sketchfab"); }}
                placeholder="Search 119 models — heart, volcano, atom…"
                className="w-full bg-transparent text-[14px] outline-none placeholder:text-[var(--dim)]"
              />
            </label>
            <button data-g className="btn !rounded-full" aria-pressed={online?.provider === "Sketchfab"} onClick={() => searchOnline("Sketchfab")}><Globe size={15} /> Sketchfab</button>
            <button data-g className="btn !rounded-full" aria-pressed={online?.provider === "Smithsonian"} onClick={() => searchOnline("Smithsonian")}><Globe size={15} /> Smithsonian</button>
            <button data-g className="btn !rounded-full !p-2.5" aria-label="Close archive" onClick={() => actions.library(false)}><X size={16} /></button>
          </div>

          <div className="relative min-h-0 flex-1">
            <div data-scroll className="h-full overflow-y-auto p-4">
              {online?.busy && <p className="p-6 text-[var(--dim)]">Searching {online.provider}…</p>}
              {online?.error && <p className="p-6 text-[var(--dim)]">{online.error}</p>}
              {!online && ready && !items.length && <p className="p-6 text-[var(--dim)]">No saved models match. Press Enter, or try Sketchfab or Smithsonian above.</p>}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
                {items.map((e) => <Card key={e.id} entry={e} status={status[e.id]} onOpen={() => choose(e)} />)}
              </div>
            </div>
            {/* big targets for scrolling by hand */}
            <div className="absolute bottom-3 right-3 flex flex-col gap-2">
              <button data-g className="btn panel !rounded-full !p-3" aria-label="Scroll up" onClick={() => scroll(-1)}><ArrowUp size={16} /></button>
              <button data-g className="btn panel !rounded-full !p-3" aria-label="Scroll down" onClick={() => scroll(1)}><ArrowDown size={16} /></button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function Card({ entry: e, status, onOpen }: { entry: Entry; status?: Status; onOpen: () => void }) {
  const cached = catalogue.isCached(e);
  const loading = status?.state === "loading";
  return (
    <button data-g onClick={onOpen} className="btn group !flex !flex-col !items-stretch !gap-0 !whitespace-normal !p-0 overflow-hidden !rounded-2xl bg-white/60 text-left ring-1 ring-[var(--line)]">
      <div className="relative aspect-[4/3] w-full overflow-hidden" style={{ background: "linear-gradient(160deg,#e3f0fb,#f8fbfe)" }}>
        {e.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={e.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 group-data-[hot]:scale-105" />
        ) : (
          <div className="grid h-full place-items-center text-3xl font-light text-[var(--accent)]/70">{e.provider === "AirLab" ? "◎" : "◇"}</div>
        )}
        {cached && <span className="mono absolute left-2 top-2 flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[9px] uppercase tracking-wider text-[var(--ok)]"><Check size={10} /> {e.download === "builtin" ? "Built in" : "Saved"}</span>}
        {loading && (
          <div className="absolute inset-0 grid place-items-center bg-white/60 backdrop-blur-sm">
            <div className="w-2/3">
              <div className="h-1 overflow-hidden rounded-full bg-[var(--line)]">
                <div className="h-full rounded-full bg-[var(--accent)] transition-all" style={{ width: status.frac == null ? "35%" : `${status.frac * 100}%`, animation: status.frac == null ? "blink 1s infinite" : undefined }} />
              </div>
              <div className="mono mt-2 text-center text-[10px] text-[var(--dim)]">{status.frac == null ? "PREPARING" : `${Math.round(status.frac * 100)}%`}</div>
            </div>
          </div>
        )}
      </div>
      <div className="p-3">
        <div className="line-clamp-2 text-[13px] font-medium leading-snug">{e.name}</div>
        <div className="mono mt-1 truncate text-[10px] text-[var(--dim)]">{e.provider}{e.author && e.author !== e.provider ? ` · ${e.author}` : ""}{e.triangles ? ` · ${Math.round(e.triangles / 1000)}k tris` : ""}</div>
        {status?.state === "error" && <div className="mt-1.5 text-[11px] leading-snug text-[var(--red)]">{status.message}</div>}
      </div>
    </button>
  );
}
