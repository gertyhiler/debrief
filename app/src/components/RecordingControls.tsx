import { Circle, Square } from "lucide-react";
import { fmtDuration } from "@/lib/format";
import { cmd, type RecordingState } from "@/lib/ipc";
import { Button } from "./ui";

export function RecordingControls({ recording, hotkey }: { recording: RecordingState; hotkey: string }) {
  if (recording.state === "idle") {
    return (
      <Button variant="outline" size="sm" className="border-ember/25 bg-ember-soft text-ember hover:bg-ember-soft/80" title={hotkey} onClick={() => void cmd.openRecordPicker()}>
        <Circle size={12} className="text-ember" fill="currentColor" /> Record
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-2 font-mono text-[12px] tabular-nums text-ember">
        <span className="rec-dot h-2 w-2 rounded-full bg-ember" />
        <span>{recording.state === "paused" ? "Paused" : "Recording"} {fmtDuration(recording.elapsed_ms)}</span>
      </div>
      <Button variant="ember" size="sm" onClick={() => void cmd.stopRecording()}>
        <Square size={12} fill="currentColor" /> Stop
      </Button>
    </div>
  );
}
