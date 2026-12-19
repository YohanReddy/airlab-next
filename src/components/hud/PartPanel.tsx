"use client";
import { actions } from "@/lib/actions";
import { useApp } from "@/lib/store";

export function PartPanel() {
  const model = useApp((s) => s.models[s.modelIndex]);
  const selected = useApp((s) => s.selected);
  const hovered = useApp((s) => s.hovered);
  const mode = useApp((s) => s.mode);
  const quiz = useApp((s) => s.quiz);
  const part = model.parts.find((p) => p.id === selected);
  return (
    <aside className="absolute right-5 top-32 z-20 flex w-64 flex-col gap-3">
      {mode === "quiz" && (
        <div className="panel fade-up p-4" style={{ borderColor: quiz.result === "right" ? "var(--ok)" : quiz.result === "wrong" ? "var(--red)" : undefined }}>
          <div className="eyebrow mb-2">Quiz</div>
          <p className="text-sm leading-snug">{model.question}</p>
          <p className="mono mt-2 text-[11px]" style={{ color: quiz.result === "right" ? "var(--ok)" : quiz.result === "wrong" ? "var(--red)" : "var(--dim)" }}>
            {quiz.result === "right" ? "CORRECT" : quiz.result === "wrong" ? "TRY AGAIN" : "POINT AND PINCH, OR SAY IT"}
          </p>
        </div>
      )}
      <div className="panel max-h-[40vh] overflow-y-auto p-1.5">
        <div className="eyebrow px-3 py-2">Structure · {model.parts.length}</div>
        {model.parts.map((p) => (
          <button
            key={p.id}
            data-g
            className="btn w-full !normal-case !tracking-normal"
            aria-pressed={selected === p.id}
            style={hovered === p.id ? { background: "rgba(43,127,255,.1)" } : undefined}
            onClick={() => actions.selectPart(selected === p.id ? null : p.id)}
          >
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: `rgb(${p.color.map((c) => Math.round(c * 255)).join(",")})`, boxShadow: `0 0 8px rgb(${p.color.map((c) => Math.round(c * 255)).join(",")})` }} />
            <span className="truncate text-[13px]">{p.name}</span>
          </button>
        ))}
      </div>
      {part && (
        <div className="panel fade-up p-4">
          <div className="eyebrow mb-1">Selected</div>
          <h3 className="text-lg font-medium" style={{ color: "var(--sun)" }}>{part.name}</h3>
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--ink)]/80">{part.description}</p>
        </div>
      )}
    </aside>
  );
}
