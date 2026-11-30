import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { cmd, type Events } from "@/lib/ipc";
import { Popup } from "./Popup";

const { listeners } = vi.hoisted(() => ({ listeners: new Set<(event: Events["detection"]) => void>() }));

vi.mock("@/lib/ipc", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/ipc")>(),
  subscribe: (_event: string, handler: (event: Events["detection"]) => void) => {
    listeners.add(handler);
    return () => { listeners.delete(handler); };
  },
}));

afterEach(() => vi.restoreAllMocks());

it("keeps detected calls compact and waits for review before listing capture sources", async () => {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Macintosh");
  const target = { kind: "window", title: "Design review" } as const;
  const sources = vi.spyOn(cmd, "listVideoSources").mockResolvedValue([
    { pid: 42, target, label: target.title, is_meeting: true },
  ]);
  const expand = vi.spyOn(cmd, "expandRecordingPopup").mockResolvedValue(undefined);
  const { meeting } = await cmd.getMeeting("fixture");
  const start = vi.spyOn(cmd, "startRecording").mockResolvedValue(meeting);
  render(<Popup />);

  act(() => {
    for (const handler of listeners) {
      handler({ app: "zoom", label: "Zoom", title: target.title, confidence: 1, event: null });
    }
  });
  expect(screen.getByRole("dialog", { name: "Meeting detected" })).toBeInTheDocument();
  expect(sources).not.toHaveBeenCalled();
  expect(start).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Record…" }));
  expect(await screen.findByRole("combobox", { name: "Screen to record" })).toBeInTheDocument();
  expect(expand).toHaveBeenCalledOnce();
  expect(sources).toHaveBeenCalledExactlyOnceWith("zoom");

  fireEvent.click(screen.getByRole("radio", { name: "This app only" }));
  fireEvent.click(screen.getByRole("button", { name: "Record" }));
  await waitFor(() => expect(start).toHaveBeenCalledWith(expect.objectContaining({ app: "zoom", audio_pid: 42 })));
});
