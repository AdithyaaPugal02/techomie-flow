"use client";

/* eslint-disable @next/next/no-img-element -- tiny static icon PNGs */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ProjectPanel } from "../lib/switch-panel-templates";
import { IconChoice } from "./convert-project-dialog";
import { switchIconSrc } from "./switch-icon-catalog";
import { downloadCsv, printSheet } from "./switch-icon-marker";
import { normaliseFinish, normaliseProtocol, variantLabel, type MarkedBoard } from "./switch-panel-layout";
import { IconPalette, TemplatePanel } from "./switch-panel-ui";

type Data = { mode: "standard" | "custom"; panels: ProjectPanel[]; skipped: string[] };
type SaveState = "idle" | "saving" | "saved" | "failed";

const count = (p: ProjectPanel) => ({ done: p.template.slots.filter((s) => p.icons[s.id]).length, total: p.template.slots.length });
const variantOf = (p: ProjectPanel) => ({ ...p.variant, protocol: normaliseProtocol(p.variant.protocol), finish: normaliseFinish(p.variant.finish) });

/** The list repeats one model many times, so leave the model out and start with the switches. */
const chipName = (p: ProjectPanel) => {
  const name = p.variant.model && p.name.startsWith(p.variant.model) ? p.name.slice(p.variant.model.length) : p.name;
  return name.trim().replace(/^Touch (?=\d)/, "") || p.name;
};

/** The same panel in the form the supplier sheet and CSV use. */
function toBoard(p: ProjectPanel): MarkedBoard {
  const n = (kind: string) => p.template.slots.filter((s) => s.kind === kind).length;
  return {
    id: p.ref,
    source: "quote",
    floor: p.floor,
    room: p.room,
    name: p.name,
    moduleSize: p.module || "Panel",
    lights: n("light"),
    twoWay: n("twoWay"),
    hv: n("hv"),
    fans: n("fan"),
    sockets: p.template.sockets.length,
    icons: p.icons,
    variant: variantOf(p),
    template: p.template,
  };
}

/** Project tab: standard or customized icons, and an icon for every switch and fan of every quoted panel. */
export default function ProjectSwitchIcons({ projectId }: { projectId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [activeRef, setActiveRef] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [recent, setRecent] = useState<number[]>([]);
  const [save, setSave] = useState<SaveState>("idle");
  const [note, setNote] = useState("");
  const stageRef = useRef<HTMLDivElement>(null);
  const pending = useRef<{ mode?: Data["mode"]; icons: Record<string, Record<string, number>> }>({ icons: {} });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    let off = false;
    fetch(`/api/projects/switch-icons?projectId=${encodeURIComponent(projectId)}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (off) return;
        if (r.ok) setData(d);
        else setError(d.error || "Unable to load the switch panels");
      })
      .catch(() => !off && setError("Unable to load the switch panels. Check your connection."));
    return () => {
      off = true;
    };
  }, [projectId]);

  /** Sends what changed since the last save. One request at a time, so an older one can't win. */
  const flush = useCallback(async () => {
    if (sending.current) return; // the running save picks up newer changes itself
    sending.current = true;
    let ok = true;
    while (ok && (pending.current.mode || Object.keys(pending.current.icons).length)) {
      const batch = pending.current;
      pending.current = { icons: {} };
      try {
        const r = await fetch("/api/projects/switch-icons", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ projectId, ...batch }),
          keepalive: true,
        });
        ok = r.ok;
      } catch {
        ok = false;
      }
      // Keep the unsaved picks for the retry; anything picked meanwhile is newer.
      if (!ok) pending.current = { mode: pending.current.mode || batch.mode, icons: { ...batch.icons, ...pending.current.icons } };
    }
    sending.current = false;
    setSave((state) => (ok ? (state === "idle" ? state : "saved") : "failed"));
  }, [projectId]);

  // Leaving the tab saves straight away.
  useEffect(() => () => void flush(), [flush]);

  const queue = () => {
    setSave("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };
  const setIcons = (changes: Record<string, Record<string, number>>) => {
    setData((d) => d && { ...d, panels: d.panels.map((p) => (changes[p.ref] ? { ...p, icons: changes[p.ref] } : p)) });
    Object.assign(pending.current.icons, changes);
    setNote("");
    queue();
  };
  const setMode = (custom: boolean) => {
    const mode = custom ? "custom" : "standard";
    setData((d) => d && { ...d, mode });
    pending.current.mode = mode;
    setSlot(null);
    queue();
  };

  const panels = useMemo(() => data?.panels || [], [data]);
  const rooms = useMemo(() => {
    const m = new Map<string, ProjectPanel[]>();
    for (const p of panels) {
      const k = [p.floor, p.room].filter(Boolean).join(" · ");
      m.set(k, [...(m.get(k) || []), p]);
    }
    return [...m.entries()];
  }, [panels]);

  if (error) return <p className="sim-error">{error}</p>;
  if (!data) return <p className="sim-muted">Loading switch panels…</p>;
  if (!panels.length)
    return (
      <div className="sim-empty">
        <b>No switch panels in this project</b>
        <p>Icons can be chosen when the accepted quotation has touch switches.</p>
      </div>
    );

  const custom = data.mode === "custom";
  const active = panels.find((p) => p.ref === activeRef) || panels[0];
  const index = panels.indexOf(active);
  const slots = active.template.slots;
  const slotObj = slots.find((s) => s.id === slot) || null;
  const totals = panels.map(count).reduce((a, c) => ({ done: a.done + c.done, total: a.total + c.total }));
  const emptyTwins = panels.filter((p) => p !== active && p.product === active.product && p.module === active.module && !count(p).done);

  const goTo = (p: ProjectPanel) => {
    setActiveRef(p.ref);
    setSlot(null);
    setNote("");
  };
  const pick = (id: string) => {
    const next = slot === id ? null : id;
    setSlot(next);
    // On phones the icon list opens as a bottom sheet: keep the panel visible above it.
    if (next && window.matchMedia("(max-width: 960px)").matches)
      requestAnimationFrame(() => stageRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }));
  };
  const choose = (n: number) => {
    if (!slotObj) return;
    const icons = { ...active.icons, [slotObj.id]: n };
    setIcons({ [active.ref]: icons });
    setRecent((r) => [n, ...r.filter((x) => x !== n)].slice(0, 24));
    const at = slots.indexOf(slotObj);
    const nextEmpty = [...slots.slice(at + 1), ...slots.slice(0, at)].find((s) => !icons[s.id]);
    setSlot(nextEmpty?.id || null);
  };
  const clear = () => {
    if (!slotObj) return;
    const icons = { ...active.icons };
    delete icons[slotObj.id];
    setIcons({ [active.ref]: icons });
  };
  const copyToTwins = () => {
    setIcons(Object.fromEntries(emptyTwins.map((p) => [p.ref, { ...active.icons }])));
    setNote(`Copied to ${emptyTwins.length} panel${emptyTwins.length > 1 ? "s" : ""}.`);
  };

  return (
    <div className={`sim-wrap${custom && slotObj ? " picking" : ""}`}>
      <IconChoice custom={custom} onChange={setMode} />
      <div className="sim-toolbar">
        <div className="sim-progress">
          {custom ? (
            <>
              <b>
                {totals.done}/{totals.total}
              </b>{" "}
              icons chosen · {panels.length} panel{panels.length === 1 ? "" : "s"}
            </>
          ) : (
            <>
              {panels.length} switch panel{panels.length === 1 ? "" : "s"} with standard icons
            </>
          )}
          {save === "saving" && <span>Saving…</span>}
          {save === "saved" && <span className="sim-saved">Saved</span>}
          {save === "failed" && (
            <button type="button" className="sim-btn danger" onClick={() => (setSave("saving"), void flush())}>
              Not saved. Try again
            </button>
          )}
        </div>
        {custom && (
          <div className="sim-toolbar-actions">
            <button
              type="button"
              className="sim-btn"
              onClick={() => !printSheet(panels.map(toBoard), { reference: projectId }) && setNote("Allow pop-ups to print the icon map.")}
            >
              🖨 A4 icon map
            </button>
            <button type="button" className="sim-btn" onClick={() => downloadCsv(panels.map(toBoard), `switch-icons-${projectId}.csv`)}>
              ⬇ CSV
            </button>
          </div>
        )}
      </div>
      {data.skipped.length > 0 && custom && <p className="sim-muted">Without icon boxes: {data.skipped.join(", ")}.</p>}

      {custom && (
        <div className="sim-layout">
          <nav className="sim-boards sim-wrapnames" aria-label="Switch panels">
            {rooms.map(([room, list]) => (
              <div key={room} className="sim-room">
                <small>{room}</small>
                {list.map((p) => {
                  const c = count(p);
                  return (
                    <button
                      key={p.ref}
                      type="button"
                      className={`sim-board-chip${p === active ? " active" : ""}${c.done === c.total ? " done" : ""}`}
                      onClick={() => goTo(p)}
                    >
                      <span title={p.name}>{chipName(p)}</span>
                      <em>{[p.module, `${c.done}/${c.total}`].filter(Boolean).join(" · ")}</em>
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
              <span>{[active.module, variantLabel(variantOf(active))].filter(Boolean).join(" · ")}</span>
            </div>
            <div className="sim-stage" ref={stageRef}>
              <TemplatePanel key={active.ref} template={active.template} icons={active.icons} selected={slot} onPick={pick} />
              <p className="sim-hint">{slotObj ? `Pick an icon for ${slotObj.label}.` : "Tap a box on the panel, then pick its icon."}</p>
              {active.template.approximate && (
                <p className="sim-hint">This panel is not in the switch list, so the positions of the boxes are approximate.</p>
              )}
            </div>
            <div className="simc-nav">
              <button type="button" className="sim-btn" disabled={index <= 0} onClick={() => goTo(panels[index - 1])}>
                ← Previous
              </button>
              <button type="button" className="sim-btn primary" disabled={index >= panels.length - 1} onClick={() => goTo(panels[index + 1])}>
                Next →
              </button>
            </div>
            {count(active).done > 0 && emptyTwins.length > 0 && (
              <button type="button" className="sim-btn" onClick={copyToTwins}>
                Copy these icons to the {emptyTwins.length} same panel{emptyTwins.length > 1 ? "s" : ""} without icons
              </button>
            )}
            {note && <p className="sim-muted">{note}</p>}
          </section>

          {slotObj ? (
            <IconPalette
              current={active.icons[slotObj.id]}
              recent={recent}
              slotLabel={slotObj.label}
              onChoose={choose}
              onClear={clear}
              onClose={() => setSlot(null)}
            />
          ) : (
            <aside className="sim-palette idle">
              <p className="sim-muted">Tap a box on the panel to open the icon list.</p>
              <div className="sim-legend">
                {slots.map((s) => (
                  <button key={s.id} type="button" onClick={() => pick(s.id)}>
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
      )}
    </div>
  );
}
