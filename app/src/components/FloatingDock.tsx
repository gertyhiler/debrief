import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/cn";

export function FloatingDock({ workspace, children }: { workspace: RefObject<HTMLElement | null>; children: ReactNode }) {
  const dock = useRef<HTMLElement>(null);
  const [overContent, setOverContent] = useState(false);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    const content = workspace.current;
    const nav = dock.current;
    const windowSurface = content?.parentElement;
    if (!content || !nav || !windowSurface) return;

    let targets = new Set<Element>();
    let bounds = nav.getBoundingClientRect();
    let frame = 0;
    let pointer: { x: number; y: number } | null = null;
    const updateHover = () => {
      setHovered(pointer !== null && pointer.x >= bounds.left && pointer.x <= bounds.right && pointer.y >= bounds.top);
    };
    const measure = () => {
      frame = 0;
      bounds = nav.getBoundingClientRect();
      updateHover();
      setOverContent(Array.from(targets).some((target) => {
        const box = target.getBoundingClientRect();
        return Math.max(bounds.left, box.left) < Math.min(bounds.right, box.right)
          && Math.max(bounds.top, box.top) < Math.min(bounds.bottom, box.bottom);
      }));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    resize?.observe(nav);
    resize?.observe(content);

    const collect = () => {
      const next = new Set(content.querySelectorAll("[data-dock-content]"));
      for (const target of targets) if (!next.has(target)) resize?.unobserve(target);
      for (const target of next) if (!targets.has(target)) resize?.observe(target);
      targets = next;
      schedule();
    };
    const mutations = new MutationObserver(collect);
    mutations.observe(content, { childList: true, subtree: true });
    collect();

    const move = ({ clientX, clientY }: PointerEvent) => {
      pointer = { x: clientX, y: clientY };
      updateHover();
    };
    const leave = () => {
      pointer = null;
      updateHover();
    };
    content.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    windowSurface.addEventListener("pointermove", move, { capture: true, passive: true });
    windowSurface.addEventListener("pointerleave", leave);

    return () => {
      mutations.disconnect();
      resize?.disconnect();
      cancelAnimationFrame(frame);
      content.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      windowSurface.removeEventListener("pointermove", move, true);
      windowSurface.removeEventListener("pointerleave", leave);
    };
  }, [workspace]);

  return (
    <nav
      ref={dock}
      aria-label="Main navigation"
      className={cn(
        "absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-line bg-canvas-2 p-1 shadow-float transition-opacity duration-150 motion-reduce:transition-none",
        overContent && !hovered && "pointer-events-none opacity-0 has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100",
      )}
    >
      {children}
    </nav>
  );
}
