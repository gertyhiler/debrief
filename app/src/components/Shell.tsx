import { BookOpen, MessageCircle, Settings as SettingsIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { cn } from "@/lib/cn";
import { cmd, subscribe, type RecordingState } from "@/lib/ipc";
import { FloatingDock } from "./FloatingDock";
import { RecordButton } from "./RecordButton";
import { Toasts } from "./Toasts";
import { UpdateBanner } from "./UpdateBanner";

export function Shell() {
  const { pathname, search } = useLocation();
  const inLibrary = pathname === "/" || pathname.startsWith("/meeting/");
  const lastLibrary = useRef("/");
  const workspace = useRef<HTMLElement>(null);
  const [recording, setRecording] = useState<RecordingState>({ state: "idle", meeting_id: null, elapsed_ms: 0 });
  const [hotkey, setHotkey] = useState("Ctrl+Shift+R");
  const [downloads, setDownloads] = useState<Record<string, { done: number; total: number }>>({});

  useEffect(() => {
    if (inLibrary) lastLibrary.current = pathname + search;
  }, [inLibrary, pathname, search]);

  useEffect(() => subscribe("model_progress", (p) => {
    setDownloads((d) => {
      const next = { ...d };
      if (p.status === "downloading") next[p.id] = { done: p.done, total: p.total };
      else delete next[p.id];
      return next;
    });
  }), []);

  useEffect(() => {
    void cmd.recordingStatus().then(setRecording);
    void cmd.getSettings().then((s) => setHotkey(s.hotkey.replace("CmdOrCtrl", navigator.platform.includes("Mac") ? "Cmd" : "Ctrl")));
    return subscribe("recording_state", setRecording);
  }, []);

  const isRecording = recording.state !== "idle";
  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => void cmd.recordingStatus().then(setRecording), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  const downloadRows = Object.values(downloads);
  const total = downloadRows.reduce((sum, p) => sum + p.total, 0);
  const downloaded = downloadRows.reduce((sum, p) => sum + p.done, 0);
  const downloadStatus = downloadRows.length > 0
    ? `Downloading ${downloadRows.length === 1 ? "model" : "models"} · ${total ? Math.round(downloaded / total * 100) : 0}%`
    : undefined;

  return (
    <div className="relative flex h-full flex-col bg-canvas">
      <main ref={workspace} className={cn("min-h-0 flex-1", inLibrary ? "overflow-hidden" : "overflow-y-auto")}>
        <Outlet />
      </main>
      <FloatingDock workspace={workspace}>
        <RecordButton recording={recording} hotkey={hotkey} />
        <DockLink to={inLibrary ? pathname + search : lastLibrary.current} active={inLibrary} icon={<BookOpen size={15} />}>Library</DockLink>
        <DockLink to="/ask" active={pathname === "/ask"} icon={<MessageCircle size={15} />}>Ask</DockLink>
        <DockLink to="/settings" active={pathname === "/settings"} icon={<SettingsIcon size={15} />} status={downloadStatus}>Settings</DockLink>
      </FloatingDock>
      <Toasts />
      <UpdateBanner />
    </div>
  );
}

function DockLink({ to, active, icon, status, children }: { to: string; active: boolean; icon: ReactNode; status?: string; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      title={status}
      aria-current={active ? "page" : undefined}
      className={cn(
        "focus-ring flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-semibold transition-colors",
        active ? "bg-ink text-canvas" : "text-ink-2 hover:bg-canvas-3 hover:text-ink",
      )}
    >
      {icon}
      {children}
      {status && <span className="h-1.5 w-1.5 rounded-full bg-ember" role="img" aria-label={status} />}
    </NavLink>
  );
}
