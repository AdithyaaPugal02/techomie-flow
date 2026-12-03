"use client";

/* eslint-disable @next/next/no-img-element -- tiny static icon PNGs */
import { useEffect, useMemo, useRef, useState } from "react";
import { switchIconSrc } from "./switch-icon-catalog";
import { layoutBoard, variantLabel, type MarkedBoard } from "./switch-panel-layout";
import { IconPalette, Panel } from "./switch-panel-ui";

type State = "loading" | "ready" | "error";

/** Page the customer opens from the shared link to pick their own switch icons. */
export default function ClientIconMarker({ token }: { token: string }) {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState("");
  const [customer, setCustomer] = useState("");
  const [boards, setBoards] = useState<MarkedBoard[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "pending" | "saving" | "saved" | "failed">("idle");
  const [recent, setRecent] = useState<number[]>([]);
  const stageRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<MarkedBoard[]>([]);

  useEffect(() => {
    let off = false;
    fetch(`/api/icon-marking?t=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (off) return;
        if (!r.ok) {
          setError(d.error || "This link is not available.");
          setState("error");
          return;
        }
        const list = (d.boards || []).map((b: MarkedBoard) => ({ ...b, source: "quote" as const }));
        setBoards(list);
        latest.current = list;
        setCustomer(d.customer || "");
        setActiveId(list[0]?.id || null);
        setState("ready");
      })
      .catch(() => {
        if (!off) {
          setError("Could not load your switch panels. Check your connection and try again.");
          setState("error");
        }
      });
    return () => {
      off = true;
    };
  }, [token]);

  const save = async () => {
    setSaveState("saving");
    try {
      const r = await fetch("/api/icon-marking", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ t: token, boards: latest.current.map((b) => ({ id: b.id, icons: b.icons })) }),
      });
      if (!r.ok) throw new Error();
      setSaveState("saved");
    } catch {
      setSaveState("failed");
    }
  };
  const scheduleSave = (next: MarkedBoard[]) => {
    latest.current = next;
    setBoards(next);
    setSaveState("pending");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, 900);
  };

  const active = boards.find((b) => b.id === activeId) || boards[0] || null;
  const layout = active ? layoutBoard(active) : null;
  const slots = layout?.slots || [];
  const slotObj = slots.find((s) => s.id === slot) || null;

  const pickSlot = (id: string) => {
    const next = slot === id ? null : id;
    setSlot(next);
    if (next && window.matchMedia("(max-width: 960px)").matches) {
      requestAnimationFrame(() => stageRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }));
    }
  };
  const choose = (n: number) => {
    if (!active || !slotObj) return;
    const icons = { ...active.icons, [slotObj.id]: n };
    scheduleSave(boards.map((b) => (b.id === active.id ? { ...b, icons } : b)));
    setRecent((r) => [n, ...r.filter((x) => x !== n)].slice(0, 24));
    const idx = slots.findIndex((s) => s.id === slotObj.id);
    const nextEmpty = [...slots.slice(idx + 1), ...slots.slice(0, idx)].find((s) => !icons[s.id]);
    setSlot(nextEmpty ? nextEmpty.id : null);
  };
  const clearSlot = () => {
    if (!active || !slotObj) return;
    const icons = { ...active.icons };
    delete icons[slotObj.id];
    scheduleSave(boards.map((b) => (b.id === active.id ? { ...b, icons } : b)));
  };

  const counts = (b: MarkedBoard) => {
    const s = layoutBoard(b).slots;
    return { done: s.filter((x) => b.icons[x.id]).length, total: s.length };
  };
  const totals = boards.reduce(
    (a, b) => {
      const c = counts(b);
      return { done: a.done + c.done, total: a.total + c.total };
    },
    { done: 0, total: 0 }
  );
  const grouped = useMemo(() => {
    const m = new Map<string, MarkedBoard[]>();
    for (const b of boards) {
      const k = [b.floor, b.room].filter(Boolean).join(" · ") || "Switches";
      m.set(k, [...(m.get(k) || []), b]);
    }
    return Array.from(m.entries());
  }, [boards]);
  const activeIndex = active ? boards.findIndex((b) => b.id === active.id) : -1;

  const status =
    saveState === "saving" || saveState === "pending"
      ? "Saving…"
      : saveState === "saved"
        ? "All changes saved"
        : saveState === "failed"
          ? "Not saved. Tap to retry"
          : "Changes save automatically";

  return (
    <div className="simc-page">
      <header className="simc-head">
        <div>
          <small>Techomie · Noviq smart switches</small>
          <h1>{customer ? `Hi ${customer}, choose your switch icons` : "Choose your switch icons"}</h1>
          <p>Tap a key on each switch, then pick the icon you want printed on it.</p>
        </div>
        {state === "ready" && (
          <div className="simc-status">
            <b>
              {totals.done}/{totals.total}
            </b>{" "}
            keys chosen
            <button type="button" className={`simc-save ${saveState}`} onClick={save} disabled={saveState === "saving"}>
              {status}
            </button>
          </div>
        )}
      </header>

      {state === "loading" && <p className="simc-msg">Loading your switches…</p>}
      {state === "error" && <p className="simc-msg error">{error}</p>}

      {state === "ready" && boards.length === 0 && <p className="simc-msg">There are no switches to choose icons for yet.</p>}

      {state === "ready" && active && layout && (
        <div className={`sim-wrap simc${slotObj ? " picking" : ""}`}>
          <div className="sim-layout">
            <nav className="sim-boards" aria-label="Switches">
              {grouped.map(([room, list]) => (
                <div key={room} className="sim-room">
                  <small>{room}</small>
                  {list.map((b) => {
                    const c = counts(b);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        className={`sim-board-chip${active.id === b.id ? " active" : ""}${c.total && c.done === c.total ? " done" : ""}`}
                        onClick={() => {
                          setActiveId(b.id);
                          setSlot(null);
                        }}
                      >
                        <span>{b.name}</span>
                        <em>
                          {b.moduleSize} · {c.done}/{c.total}
                        </em>
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>

            <section className="sim-editor">
              <div className="simc-title">
                <small>{[active.floor, active.room].filter(Boolean).join(" · ")}</small>
                <b>{active.name}</b>
                <span>{[active.moduleSize, variantLabel(active.variant)].filter(Boolean).join(" · ")}</span>
              </div>
              <div className="sim-stage" ref={stageRef}>
                <Panel board={active} selected={slot} onPick={pickSlot} />
                <p className="sim-hint">{slotObj ? `Pick an icon for ${slotObj.label}.` : "Tap a key on the switch to choose its icon."}</p>
              </div>
              <div className="simc-nav">
                <button type="button" className="sim-btn" disabled={activeIndex <= 0} onClick={() => (setActiveId(boards[activeIndex - 1].id), setSlot(null))}>
                  ← Previous switch
                </button>
                <button
                  type="button"
                  className="sim-btn primary"
                  disabled={activeIndex >= boards.length - 1}
                  onClick={() => (setActiveId(boards[activeIndex + 1].id), setSlot(null))}
                >
                  Next switch →
                </button>
              </div>
            </section>

            {slotObj ? (
              <IconPalette
                current={active.icons[slotObj.id]}
                recent={recent}
                slotLabel={`${active.name} · ${slotObj.label}`}
                onChoose={choose}
                onClear={clearSlot}
                onClose={() => setSlot(null)}
              />
            ) : (
              <aside className="sim-palette idle">
                <p className="sim-muted">Tap a key on the switch to open the icon list.</p>
                <div className="sim-legend">
                  {slots.map((s) => (
                    <button key={s.id} type="button" onClick={() => pickSlot(s.id)}>
                      <span>{s.label}</span>
                      {active.icons[s.id] ? (
                        <>
                          <img src={switchIconSrc(active.icons[s.id])} alt="" />#{active.icons[s.id]}
                        </>
                      ) : (
                        <em>not chosen</em>
                      )}
                    </button>
                  ))}
                </div>
              </aside>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
