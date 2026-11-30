import { getCurrentWindow } from "@tauri-apps/api/window";
import { Bookmark, Pause, Play, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { Meter } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDuration } from "@/lib/format";
import { cmd, subscribe, type Events, type RecordingState } from "@/lib/ipc";

/** Recording controls opened from the macOS menu bar, or shown while recording on other platforms. */
export function RecordBar() {
  const [rec, setRec] = useState<RecordingState>({ state: "idle", meeting_id: null, elapsed_ms: 0 });
  const [levels, setLevels] = useState<Events["levels"]>({ mic_db: -100, sys_db: -100 });
  const [captions, setCaptions] = useState<Events["caption"][]>([]);
  const [marked, setMarked] = useState(false);

  useEffect(() => {
    void cmd.recordingStatus().then(setRec);
    const a = subscribe("recording_state", (s) => {
      setRec(s);
      if (s.state === "idle") setCaptions([]);
    });
    const b = subscribe("levels", setLevels);
    // A non-final caption replaces the previous non-final one (same window), so the
    // line refines in place instead of flickering; a final caption becomes history.
    const c = subscribe("caption", (cap) =>
      setCaptions((xs) => {
        const last = xs[xs.length - 1];
        const base = last && !last.is_final ? xs.slice(0, -1) : xs;
        return [...base.slice(-1), cap];
      }),
    );
    const t = setInterval(() => void cmd.recordingStatus().then(setRec), 1000);
    return () => {
      a();
      b();
      c();
      clearInterval(t);
    };
  }, []);

  const isMac = navigator.userAgent.includes("Mac");
  const drag = isMac ? undefined : "";
  const paused = rec.state === "paused";

  useEffect(() => {
    if (!isMac) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") void getCurrentWindow().hide();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isMac]);

  const mark = async () => {
    await cmd.markHighlight();
    setMarked(true);
    setTimeout(() => setMarked(false), 900);
  };

  return (
    <div
      role="region"
      aria-label="Recording controls"
      className={cn(
        "h-full border border-line bg-canvas",
        isMac ? "grid grid-cols-[1fr_auto] grid-rows-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-2xl p-3"
          : "flex items-center gap-3 rounded-xl bg-canvas/95 px-3 shadow-float backdrop-blur",
      )}
      data-tauri-drag-region={drag}
    >
      <div className={cn("flex shrink-0 items-center gap-2", !isMac && "w-[84px]")} data-tauri-drag-region={drag}>
        <span className={cn("h-2.5 w-2.5 rounded-full", paused ? "bg-amber" : "rec-dot bg-ember")} aria-hidden="true" />
        {isMac && <span className="text-[13px] font-semibold">{paused ? "Paused" : "Recording"}</span>}
        <span className={cn("font-mono text-[13px] font-medium tabular-nums", isMac && "text-ink-3")}>{fmtDuration(rec.elapsed_ms)}</span>
      </div>
      <div className={cn("flex shrink-0 flex-col gap-1", isMac ? "w-12" : "w-[70px]")} aria-label="Audio levels">
        <Meter db={levels.mic_db} />
        <Meter db={levels.sys_db} />
      </div>
      <div className={cn("min-w-0 text-[12px] leading-4 text-ink-2", isMac ? "col-span-2" : "flex-1")} data-tauri-drag-region={drag}>
        {captions.length === 0 ? (
          <span className="text-ink-3">{paused ? (isMac ? null : "Paused") : "Listening..."}</span>
        ) : (
          captions.map((c, i) => (
            <div key={`${c.start_ms}-${i}`} aria-live={i === captions.length - 1 ? "polite" : undefined} className={cn("truncate", i === captions.length - 1 ? "text-ink" : "text-ink-3")}>
              {c.text}
            </div>
          ))
        )}
      </div>
      <div className={cn("flex shrink-0 items-center gap-1", isMac && "col-span-2 justify-end")}>
        <IconBtn title="Mark highlight" onClick={() => void mark()} className={marked ? "text-amber" : ""}>
          <Bookmark size={15} fill={marked ? "currentColor" : "none"} />
        </IconBtn>
        <IconBtn title={paused ? "Resume" : "Pause"} onClick={() => void (paused ? cmd.resumeRecording() : cmd.pauseRecording())}>
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </IconBtn>
        <button
          onClick={() => void cmd.stopRecording()}
          className={cn("focus-ring ml-1 inline-flex h-8 items-center gap-1.5 bg-ember px-3 text-[12px] font-semibold text-on-ember hover:bg-ember-2", isMac ? "rounded-full" : "rounded-md")}
        >
          <Square size={11} fill="currentColor" /> Stop
        </button>
      </div>
    </div>
  );
}

function IconBtn({ children, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={cn("focus-ring grid h-8 w-8 place-items-center rounded-md text-ink-2 hover:bg-canvas-3 hover:text-ink", className)} {...props}>
      {children}
    </button>
  );
}
