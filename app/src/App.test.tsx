import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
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
