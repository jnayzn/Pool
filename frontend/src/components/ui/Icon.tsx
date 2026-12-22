/** Icônes SVG en ligne (trait 2 px), décoratives par défaut (aria-hidden). */
const PATHS: Record<string, string> = {
  rotate: "M21 12a9 9 0 1 1-3-6.7M21 4v5h-5",
  pause: "M8 5v14M16 5v14",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  reset: "M3 12a9 9 0 1 0 3-6.7M3 4v5h5",
  maximize: "M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5",
  minimize: "M3 8h5V3M21 8h-5V3M3 16h5v5M21 16h-5v5",
  swipe: "M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3",
  cart: "M6 7h12l-1 13H7L6 7zM9 7V5a3 3 0 0 1 6 0v2",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "M6 6l12 12M18 6 6 18",
  check: "M5 12l5 5L20 7",
  heart: "M12 20s-7-4.4-9.3-9A5 5 0 0 1 12 6a5 5 0 0 1 9.3 5C19 15.6 12 20 12 20z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  chevron: "M9 6l6 6-6 6",
  cube: "M12 2 3 7v10l9 5 9-5V7l-9-5zM3 7l9 5 9-5M12 12v10",
  truck: "M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  shield: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3z",
  filter: "M4 5h16l-6 8v5l-4 2v-7L4 5z",
  save: "M5 3h11l3 3v15H5zM8 3v5h8M8 14h8v7H8z",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  undo: "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3",
  redo: "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11",
  box: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  cash: "M2 6h20v12H2zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 9.500v5M18 9.500v5",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  tag: "M3 3h8l10 10-8 8L3 11zM7.5 7.5h.01",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-4-5.7",
  sparkles: "M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM19 15l1 2 2 1-2 1-1 2-1-2-2-1 2-1z",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8h.01",
};

export function Icon({ name, className = "h-5 w-5", title }: { name: keyof typeof PATHS | string; className?: string; title?: string }) {
  const d = PATHS[name] ?? PATHS.info;
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden={title ? undefined : true} role={title ? "img" : undefined}>
      {title && <title>{title}</title>}
      <path d={d} />
    </svg>
  );
}
