import { open } from "@tauri-apps/plugin-dialog";
import { AudioLines, CalendarDays, ChevronDown, FileAudio, Search, Video } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { NavLink, Outlet, useMatch, useNavigate, useOutletContext } from "react-router-dom";
import { RecordingControls } from "@/components/RecordingControls";
import type { ShellContext } from "@/components/Shell";
import { FolderTree, type Selection } from "@/components/FolderTree";
import { Badge, Button, Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate, fmtDuration, fmtTime } from "@/lib/format";
import { cmd, subscribe, type CalEvent, type Folder, type Meeting, type SearchHit, type Tag } from "@/lib/ipc";

const STATUS_TONE = { recording: "ember", processing: "amber", ready: "moss", failed: "ember" } as const;
const IMPORT_EXTENSIONS = ["mp3", "m4a", "aac", "wav", "flac", "ogg", "opus", "wma", "aiff", "amr", "mp4", "mov", "mkv", "webm", "avi", "m4v"];

export type LibraryContext = { reloadLibrary: () => void };

export function Library() {
  const { recording, hotkey } = useOutletContext<ShellContext>();
  const selectedId = useMatch("/meeting/:id")?.params.id;
  const detailPane = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [meetings, setMeetings] = useState<Meeting[] | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [selection, setSelection] = useState<Selection>({ kind: "all" });
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [upcoming, setUpcoming] = useState<CalEvent[]>([]);
  const [importing, setImporting] = useState(false);
  const navigate = useNavigate();

  useLayoutEffect(() => {
    if (detailPane.current) detailPane.current.scrollTop = 0;
  }, [selectedId]);

  // Pick audio/video files and turn each into a meeting; the pipeline runs in the background.
  const importFiles = async () => {
    const picked = await open({ multiple: true, title: "Import a recording", filters: [{ name: "Audio and video", extensions: IMPORT_EXTENSIONS }] });
    const paths = (Array.isArray(picked) ? picked : picked ? [picked] : []) as string[];
    if (paths.length === 0) return;
    setImporting(true);
    const failed: string[] = [];
    let last: string | null = null;
    for (const p of paths) {
      try {
        last = (await cmd.importRecording(p)).id;
      } catch (e) {
        failed.push(`${p.split(/[\\/]/).pop()}: ${String(e)}`);
      }
    }
    setImporting(false);
    reload();
    if (failed.length > 0) alert(`Could not import:\n${failed.join("\n")}`);
    if (paths.length === 1 && last) navigate(`/meeting/${last}`);
  };

  useEffect(() => {
    const load = () => void cmd.listUpcoming(12).then(setUpcoming).catch(() => setUpcoming([]));
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, []);

  const reload = useCallback(() => {
    const filter =
      selection.kind === "all" ? { folder: null, tag_id: null }
      : selection.kind === "unfiled" ? { folder: [null], tag_id: null }
      : selection.kind === "folder" ? { folder: [selection.id], tag_id: null }
      : { folder: null, tag_id: selection.id };
    const current = ++request.current;
    void cmd.listMeetingsFiltered(filter).then((rows) => {
      if (request.current === current) setMeetings(rows);
    });
    void cmd.listFolders().then(setFolders);
    void cmd.listTags().then(setTags);
  }, [selection]);

  useEffect(() => {
    reload();
    const a = subscribe("recording_state", reload);
    const b = subscribe("processing", ({ stage }) => {
      if (stage === "done" || stage === "failed" || stage === "title") reload();
    });
    return () => {
      a();
      b();
    };
  }, [reload]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits(null);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => void cmd.search(q).then((matches) => {
      if (!cancelled) setHits(matches);
    }), 120);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  const heading =
    selection.kind === "all" ? "All recordings"
    : selection.kind === "unfiled" ? "Unfiled"
    : selection.kind === "folder" ? (folders.find((f) => f.id === selection.id)?.name ?? "Folder")
    : `#${tags.find((t) => t.id === selection.id)?.name ?? "tag"}`;

  return (
    <div className="grid h-full min-h-0 grid-cols-[clamp(245px,28vw,320px)_minmax(0,1fr)]">
      <aside aria-label="Recordings library" className="flex min-h-0 min-w-0 flex-col border-r border-line bg-canvas-2">
        <header className="shrink-0 px-4 pt-5 pb-3">
          <div className="mb-3 flex min-w-0 items-center justify-between gap-2">
            <h1 className="min-w-0">
              <button
                type="button"
                aria-expanded={foldersOpen}
                aria-controls="library-folders"
                onClick={() => setFoldersOpen((shown) => !shown)}
                className="focus-ring flex max-w-full items-center gap-1.5 rounded-md text-left text-base font-semibold tracking-tight"
              >
                <span className="truncate">{heading}</span>
                <ChevronDown size={14} className={cn("shrink-0 text-ink-3", foldersOpen && "rotate-180")} aria-hidden />
              </button>
            </h1>
            <Button variant="ghost" size="iconSm" className="shrink-0" onClick={() => void importFiles()} disabled={importing} title="Import a recording" aria-label={importing ? "Importing recordings" : "Import a recording"}>
              <FileAudio size={16} />
            </Button>
          </div>
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" aria-hidden />
            <Input type="search" aria-label="Search recordings and transcripts" placeholder="Search recordings" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
          </div>
        </header>
        <div id="library-folders" hidden={!foldersOpen} className="max-h-[35%] shrink-0 overflow-y-auto border-b border-line px-3 pb-3">
          <FolderTree
            folders={folders}
            tags={tags}
            selection={selection}
            onSelect={(next) => { setQuery(""); setHits(null); setSelection(next); }}
            onChange={reload}
            onDropMeeting={(id, folderId) => void cmd.moveMeeting(id, folderId).then(reload)}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-1 pb-3">
          {!hits && selection.kind === "all" && upcoming.length > 0 && (
            <section className="mb-3 px-1">
              <h2 className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold text-ink-2"><CalendarDays size={13} /> Upcoming</h2>
              <ul className="divide-y divide-line">
                {upcoming.slice(0, 4).map((event) => (
                  <li key={`${event.uid}-${event.start}`} className="flex items-center gap-2 py-2 text-[12px]">
                    <span className="font-mono text-ink-3">{fmtTime(event.start)}</span>
                    <span className="min-w-0 flex-1 truncate" title={event.title}>{event.title}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {hits ? (
            <ul className="flex flex-col gap-1">
              {hits.length === 0 && <li className="px-2 py-4 text-sm text-ink-3">No matches.</li>}
              {hits.map((hit) => (
                <li key={`${hit.meeting_id}-${hit.segment_id}`}>
                  <button
                    className="focus-ring block w-full min-w-0 rounded-lg border border-line px-3 py-2 text-left hover:bg-canvas"
                    onClick={() => navigate(`/meeting/${hit.meeting_id}${hit.segment_id != null ? `?t=${hit.start_ms}` : ""}`)}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-[13px] font-semibold">{hit.meeting_title}</span>
                      {hit.segment_id != null && <span className="shrink-0 font-mono text-[11px] text-ink-3">{fmtDuration(hit.start_ms)}</span>}
                    </span>
                    <span className="block truncate text-[12px] text-ink-2">{renderSnippet(hit.snippet)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : meetings?.length === 0 ? (
            <p className="px-2 py-4 text-sm text-ink-3">{selection.kind === "all" ? "No recordings yet." : "No recordings in this view."}</p>
          ) : !meetings ? (
            <p role="status" className="px-2 py-4 text-sm text-ink-3">Loading recordings…</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {meetings.map((meeting) => {
                const folderName = selection.kind !== "folder" && folders.find((folder) => folder.id === meeting.folder_id)?.name;
                return (
                  <li
                    key={meeting.id}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/hark-meeting", meeting.id);
                      event.dataTransfer.effectAllowed = "move";
                      setFoldersOpen(true);
                    }}
                  >
                    <NavLink
                      to={`/meeting/${meeting.id}`}
                      title={meeting.title}
                      className={({ isActive }) => cn(
                        "focus-ring relative block rounded-lg border px-3 py-2.5 transition-colors",
                        isActive
                          ? "border-ember/30 bg-ember-soft before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:rounded-full before:bg-ember"
                          : "border-line bg-canvas hover:border-line-2",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{meeting.title}</span>
                        {meeting.has_video && <Video size={13} className="shrink-0 text-ink-3" aria-label="Video" />}
                      </span>
                      <span className="mt-1 flex min-w-0 items-center gap-2 text-[12px] text-ink-3">
                        <span className="min-w-0 flex-1 truncate">
                          {fmtDate(meeting.started_at)} · {fmtTime(meeting.started_at)}
                          {folderName && ` · ${folderName}`}
                        </span>
                        {meeting.status !== "ready" && <Badge tone={STATUS_TONE[meeting.status]}>{meeting.status}</Badge>}
                        <span className="shrink-0 font-mono tabular-nums">{fmtDuration(meeting.duration_ms)}</span>
                      </span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="flex min-h-14 shrink-0 items-center justify-center border-t border-line px-3 py-2">
          <RecordingControls recording={recording} hotkey={hotkey} />
        </div>
      </aside>
      <div ref={detailPane} className="min-h-0 min-w-0 overflow-y-auto" role="region" aria-label="Recording details">
        <Outlet context={{ reloadLibrary: reload } satisfies LibraryContext} />
      </div>
    </div>
  );
}

export function LibraryIndex() {
  return (
    <div className="grid h-full place-items-center px-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <AudioLines size={30} strokeWidth={1.4} className="text-ink-3" aria-hidden />
        <h2 className="font-serif text-2xl text-ink-2">Select a recording</h2>
      </div>
    </div>
  );
}

/** FTS5 marks matches with <b>..</b>; render them as React nodes so nothing is injected as HTML. */
function renderSnippet(snippet: string) {
  return snippet.split(/(<b>.*?<\/b>)/g).map((part, i) =>
    part.startsWith("<b>") ? (
      <b key={i} className="font-semibold text-ink">
        {part.slice(3, -4)}
      </b>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}
