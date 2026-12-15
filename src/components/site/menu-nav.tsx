"use client";

import { useEffect, useRef, useState } from "react";
import type { MenuSection } from "@/domain/menu-sections";

type NavCategory = { id: string; name: string; section: MenuSection };

/**
 * Sticky, horizontally scrollable menu bar: Food / Drinks first (when the menu has both),
 * then the categories. Highlights the category in view and the part of the menu it belongs to.
 */
export function MenuNav({ categories, sections }: { categories: NavCategory[]; sections: { id: MenuSection; label: string }[] }) {
  const [active, setActive] = useState(categories[0]?.id ?? "");
  const bar = useRef<HTMLDivElement>(null);
  const activeSection = categories.find((c) => c.id === active)?.section;

  useEffect(() => {
    const els = categories.map((c) => document.getElementById(`cat-${c.id}`)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id.slice(4));
      },
      { rootMargin: "-140px 0px -60% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [categories]);

  useEffect(() => {
    // Scroll only the bar horizontally; never move the page.
    const el = bar.current;
    const btn = el?.querySelector<HTMLElement>(`[data-cat="${active}"]`);
    // offsetLeft is measured from the sticky nav, so subtract where the scrolling list starts.
    if (el && btn) el.scrollTo({ left: btn.offsetLeft - el.offsetLeft - el.clientWidth / 2 + btn.clientWidth / 2, behavior: "smooth" });
  }, [active]);

  const showSections = sections.length > 1;

  return (
    <nav aria-label="Menu categories" className="sticky top-[72px] z-[5] -mx-4 flex items-center border-y border-ink-700 bg-ink-950/95 backdrop-blur-md sm:-mx-6 lg:top-[88px] lg:-mx-10">
      {/* Food / Drinks stay pinned at the left; only the category list scrolls sideways. */}
      {showSections && (
        <div className="flex shrink-0 items-center gap-1 border-r border-ink-700 py-2 pl-4 pr-2 sm:pl-6 lg:pl-10 lg:pr-3">
          {sections.map((s) => (
            <a
              key={s.id}
              href={`#menu-${s.id}`}
              aria-current={activeSection === s.id ? "true" : undefined}
              className="border border-ink-600 px-3 py-2 text-[0.75rem] font-semibold uppercase tracking-[0.14em] text-stone transition-colors hover:border-bronze hover:text-bone aria-[current=true]:border-bronze aria-[current=true]:text-bone sm:px-4"
            >
              {s.label}
            </a>
          ))}
        </div>
      )}
      <div ref={bar} className={`flex min-w-0 flex-1 snap-x gap-1 overflow-x-auto py-2 pr-4 [scrollbar-width:none] sm:pr-6 lg:pr-10 ${showSections ? "pl-2" : "pl-4 sm:pl-6 lg:pl-10"}`}>
        {categories.map((c) => (
          <a
            key={c.id}
            href={`#cat-${c.id}`}
            data-cat={c.id}
            aria-current={active === c.id ? "true" : undefined}
            className="shrink-0 snap-start px-4 py-2.5 text-[0.75rem] font-medium uppercase tracking-[0.16em] text-mute transition-colors hover:text-bone aria-[current=true]:bg-ink-800 aria-[current=true]:text-bone"
          >
            {c.name}
          </a>
        ))}
      </div>
    </nav>
  );
}
