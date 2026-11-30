import { getCurrentWindow } from "@tauri-apps/api/window";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { cmd } from "@/lib/ipc";
import { RecordBar } from "./RecordBar";

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: vi.fn(() => ({ hide: vi.fn().mockResolvedValue(undefined) })),
}));

afterEach(() => vi.restoreAllMocks());

it("keeps the timer and recording controls available on the Mac island", async () => {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Macintosh");
  vi.spyOn(cmd, "recordingStatus").mockResolvedValue({
    state: "paused",
    meeting_id: "fixture",
    elapsed_ms: 12_000,
  });
  const resume = vi.spyOn(cmd, "resumeRecording").mockResolvedValue(undefined);
  const stop = vi.spyOn(cmd, "stopRecording");
  const popup = getCurrentWindow();
  vi.mocked(getCurrentWindow).mockReturnValue(popup);
  render(<RecordBar />);

  expect(await screen.findByText("0:12")).toBeInTheDocument();
  expect(screen.getByText("Paused")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Recording controls" })).not.toHaveAttribute("data-tauri-drag-region");
  expect(screen.getByRole("button", { name: "Stop" })).toBeEnabled();

  fireEvent.click(screen.getByRole("button", { name: "Resume" }));
  expect(resume).toHaveBeenCalledOnce();

  fireEvent.keyDown(window, { key: "Escape" });
  expect(popup.hide).toHaveBeenCalledOnce();
  expect(stop).not.toHaveBeenCalled();
});
