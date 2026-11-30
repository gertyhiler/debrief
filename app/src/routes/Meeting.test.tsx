import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import type { Events } from "@/lib/ipc";
import { MeetingPage } from "./Meeting";

const events = vi.hoisted(() => ({
  processing: undefined as ((payload: Events["processing"]) => void) | undefined,
}));

vi.mock("@/lib/ipc", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/ipc")>(),
  subscribe: (event: keyof Events, listener: (payload: Events["processing"]) => void) => {
    if (event === "processing") events.processing = listener;
    return () => {
      if (event === "processing") events.processing = undefined;
    };
  },
}));

vi.mock("@/components/Transcript", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/components/Transcript")>(),
  Transcript: () => null,
}));

it("shows summary progress on the button and keeps the banner for transcription", async () => {
  render(
    <MemoryRouter initialEntries={["/meeting/m1"]}>
      <Routes><Route path="/meeting/:id" element={<MeetingPage />} /></Routes>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "summary" }));

  const updateStage = async (stage: string) => {
    await act(async () => {
      events.processing?.({ meeting_id: "m1", stage, progress: 0.9, error: null });
    });
  };

  await updateStage("transcribe");
  expect(screen.getByText("Transcribing", { exact: true })).toBeInTheDocument();

  for (const stage of ["summary", "title"]) {
    await updateStage(stage);
    expect(screen.getByRole("button", { name: /Generating…/, busy: true })).toBeDisabled();
    expect(screen.queryByText(/Writing the summary|Naming the meeting|Transcribing/)).not.toBeInTheDocument();
  }

  await updateStage("done");
  expect(screen.getByRole("button", { name: "Regenerate" })).toBeEnabled();
});
