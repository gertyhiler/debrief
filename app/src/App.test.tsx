import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { cmd } from "@/lib/ipc";
import App from "./App";

vi.hoisted(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {} }));
});

vi.mock("@/lib/ipc", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/ipc")>(),
  subscribe: () => () => {},
}));

vi.mock("@/components/Transcript", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/components/Transcript")>(),
  Transcript: () => null,
}));

it("keeps the recording list mounted while switching meetings and returns from Settings", async () => {
  window.location.hash = "/";
  render(<App />);

  const library = await screen.findByRole("complementary", { name: "Recordings library" });
  const list = within(library);
  const dock = within(screen.getByRole("navigation", { name: "Main navigation" }));
  expect(dock.getByRole("button", { name: "Record" })).toBeInTheDocument();
  expect(list.queryByRole("button", { name: "Record" })).not.toBeInTheDocument();
  const first = await list.findByRole("link", { name: /Q4 launch planning/ });
  fireEvent.click(list.getByRole("button", { name: "All recordings" }));
  const foldersToggle = list.getByRole("button", { name: "All recordings" });
  expect(foldersToggle).toHaveAttribute("aria-expanded", "true");

  fireEvent.click(first);
  expect(await screen.findByRole("heading", { name: /Q4 launch planning/ })).toBeInTheDocument();
  fireEvent.click(list.getByRole("link", { name: /Priya 1:1/ }));
  expect(await screen.findByRole("heading", { name: /Priya 1:1/ })).toBeInTheDocument();
  expect(screen.getByRole("complementary", { name: "Recordings library" })).toBe(library);
  expect(foldersToggle).toHaveAttribute("aria-expanded", "true");
  expect(list.getByRole("link", { name: /Priya 1:1/ })).toHaveAttribute("aria-current", "page");

  fireEvent.click(dock.getByRole("link", { name: "Settings" }));
  expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
  fireEvent.click(dock.getByRole("link", { name: "Library" }));
  expect(await screen.findByRole("heading", { name: /Priya 1:1/ })).toBeInTheDocument();
});

it("opens the audio devices from Settings only after Test audio is clicked", async () => {
  const probe = vi.spyOn(cmd, "sampleLevels").mockResolvedValue([-25, -21]);
  window.location.hash = "/settings";
  render(<App />);

  const testAudio = await screen.findByRole("button", { name: "Test audio" });
  expect(probe).not.toHaveBeenCalled();

  fireEvent.click(testAudio);
  await waitFor(() => expect(probe).toHaveBeenCalledExactlyOnceWith(null, null, 2000));
  expect(await screen.findByRole("button", { name: "Test audio" })).toBeEnabled();
  probe.mockRestore();
});
