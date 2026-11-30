import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { expect, it, vi } from "vitest";
import { FloatingDock } from "./FloatingDock";

function Workspace() {
  const workspace = useRef<HTMLElement>(null);
  return (
    <div>
      <main ref={workspace}><section data-dock-content>Meeting notes</section></main>
      <FloatingDock workspace={workspace}><button>Record</button></FloatingDock>
    </div>
  );
}

it("hides over content, reveals on hover, and returns when content clears", async () => {
  render(<Workspace />);
  const dock = screen.getByRole("navigation");
  const main = screen.getByRole("main");
  const notes = screen.getByText("Meeting notes");
  vi.spyOn(dock, "getBoundingClientRect").mockReturnValue(new DOMRect(300, 710, 300, 48));
  const frame = vi.spyOn(notes, "getBoundingClientRect").mockReturnValue(new DOMRect(250, 200, 600, 400));

  expect(dock).not.toHaveClass("opacity-0");
  frame.mockReturnValue(new DOMRect(250, 200, 600, 600));
  fireEvent.scroll(main);
  await waitFor(() => expect(dock).toHaveClass("opacity-0", "pointer-events-none"));

  fireEvent(main, new MouseEvent("pointermove", { bubbles: true, clientX: 400, clientY: 730 }));
  expect(dock).not.toHaveClass("opacity-0");
  fireEvent(main, new MouseEvent("pointermove", { bubbles: true, clientX: 650, clientY: 730 }));
  expect(dock).toHaveClass("opacity-0");

  frame.mockReturnValue(new DOMRect(250, 100, 600, 600));
  fireEvent.scroll(main);
  await waitFor(() => expect(dock).not.toHaveClass("opacity-0"));
});
