import { Circle, Square } from "lucide-react";
import { fmtDuration } from "@/lib/format";
import { cmd, type RecordingState } from "@/lib/ipc";
import { Button } from "./ui";

export function RecordButton({ recording, hotkey }: { recording: RecordingState; hotkey: string }) {
  const active = recording.state !== "idle";
  const title = active
    ? `${recording.state === "paused" ? "Paused" : "Recording"} ${fmtDuration(recording.elapsed_ms)} · Stop`
    : `Record (${hotkey})`;
  return (
    <Button
      variant={active ? "ember" : "ghost"}
      size="icon"
      className={active ? "rounded-full" : "rounded-full text-ember hover:text-ember"}
      title={title}
      aria-label={active ? "Stop recording" : "Record"}
      onClick={() => void (active ? cmd.stopRecording() : cmd.openRecordPicker())}
    >
      {active ? <Square size={11} fill="currentColor" /> : <Circle size={12} fill="currentColor" />}
    </Button>
  );
}
