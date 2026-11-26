// Minimal, consistent line icons (24px grid, 1.6 stroke). Decorative unless a label is given.
import type { SVGProps } from "react";

const P: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5M5.5 8.8V20h4.8v-5.5h3.4V20h4.8V8.8",
  sparkle: "M12 3.5l1.7 4.6 4.6 1.7-4.6 1.7L12 16.1l-1.7-4.6-4.6-1.7 4.6-1.7zM18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z",
  send: "M4 12 20 4l-4.5 16-3.8-6.7zM11.7 13.3 20 4",
  megaphone: "M4 10v4l3 .5 9 4.5V5L7 9.5zM7 9.5v5M16 9a3 3 0 0 1 0 6M8 14.8l1 4.2h2.5l-.8-3.6",
  calendar: "M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4",
  repeat: "M17 3.5 20 6.5l-3 3M4 11V9.5a3 3 0 0 1 3-3h13M7 20.5 4 17.5l3-3M20 13v1.5a3 3 0 0 1-3 3H4",
  users: "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.8 20c.6-3.3 3.1-5.3 6.2-5.3s5.6 2 6.2 5.3M16 4.8a3.3 3.3 0 0 1 0 6.4M18 14.9c1.8.6 3 2.4 3.3 5.1",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-3.8 3.7-6 7.5-6s6.7 2.2 7.5 6",
  chat: "M4.5 5.5h15v10h-8l-4.5 4v-4h-2.5z",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13.5l1.6 1.2-1.8 3.1-1.9-.7a7 7 0 0 1-1.9 1.1L15 20.5h-3.6l-.3-2.3a7 7 0 0 1-1.9-1.1l-1.9.7-1.8-3.1 1.6-1.2a7 7 0 0 1 0-2.2L5.5 10.1 7.3 7l1.9.7a7 7 0 0 1 1.9-1.1l.3-2.3H15l.3 2.3a7 7 0 0 1 1.9 1.1l1.9-.7 1.8 3.1-1.6 1.2a7 7 0 0 1 .1 2.2z",
  bell: "M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0",
  plus: "M12 5v14M5 12h14",
  mic: "M12 15a3 3 0 0 0 3-3V6.5a3 3 0 0 0-6 0V12a3 3 0 0 0 3 3zM6 11.5a6 6 0 0 0 12 0M12 17.5V21",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  arrowLeft: "M19 12H5M11 6l-6 6 6 6",
  arrowUp: "M12 19V5M6 11l6-6 6 6",
  check: "M5 12.5l4.5 4.5L19 7.5",
  x: "M6 6l12 12M18 6 6 18",
  edit: "M4.5 19.5l1-4 10-10 3 3-10 10zM13.5 7.5l3 3",
  copy: "M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4",
  pause: "M8.5 5.5v13M15.5 5.5v13",
  play: "M7.5 5v14l11-7z",
  more: "M5.5 12h.01M12 12h.01M18.5 12h.01",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20",
  upload: "M12 15.5V4M7 8.5l5-5 5 5M4.5 15.5v4h15v-4",
  chart: "M5 19.5V13M10 19.5V9M15 19.5v-8M20 19.5V5",
  clock: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2",
  tag: "M3.5 12.3V4.5h7.8l9 9-7.8 7.8zM8 9h.01",
  star: "M12 4l2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z",
  alert: "M12 4 21 19.5H3zM12 10v4.5M12 17.2h.01",
  info: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 11v5.5M12 7.8h.01",
  chevronDown: "M6 9.5l6 6 6-6",
  chevronRight: "M9.5 6l6 6-6 6",
  coins: "M12 9.5c4.1 0 7.5-1.3 7.5-3S16.1 3.5 12 3.5 4.5 4.8 4.5 6.5s3.4 3 7.5 3zM4.5 6.5v5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-5M4.5 11.5v5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-5",
  utensils: "M7 3.5V11a2 2 0 0 1-2 2M9 3.5V11a2 2 0 0 0 2-2V3.5M7 13v7.5M17 20.5V3.5c-2.2 1-3.5 3.3-3.5 6.5v3H17",
  bag: "M5.5 8h13l-1 12.5h-11zM9 8V6.5a3 3 0 0 1 6 0V8",
  heart: "M12 19.5s-7.5-4.3-7.5-9.7A4.2 4.2 0 0 1 12 7.5a4.2 4.2 0 0 1 7.5 2.3c0 5.4-7.5 9.7-7.5 9.7z",
  ticket: "M4 7.5h16v3a1.5 1.5 0 0 0 0 3v3H4v-3a1.5 1.5 0 0 0 0-3zM14 7.5v9",
  image: "M4.5 5.5h15v13h-15zM4.5 15.5l4.5-4.5 4 4 2.5-2.5 4 4M15 9.5h.01",
  video: "M4 6.5h11.5v11H4zM15.5 10.5l4.5-3v9l-4.5-3z",
  link: "M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11.5 6.8M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.3-1.3",
  list: "M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01",
  grid: "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z",
  shield: "M12 3.5 19 6v5.5c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6z",
  filter: "M4 5.5h16l-6.2 7.3v5.7l-3.6 2v-7.7z",
  phone: "M7 3.5h10v17H7zM11 17.5h2",
  menu: "M4 7h16M4 12h16M4 17h16",
  bolt: "M13 3 5.5 13.5H12L11 21l7.5-10.5H12z",
  trash: "M5 7h14M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13",
  history: "M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4v3.5H8M12 8v4.5l3 1.8",
  logout: "M14 4.5H5.5v15H14M10 12h10M16.5 8.5 20 12l-3.5 3.5",
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 18, label, ...rest }: { name: IconName; size?: number; label?: string } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={label ? undefined : true}
      role={label ? "img" : undefined}
      aria-label={label}
      focusable="false"
      {...rest}
    >
      <path d={P[name]} />
    </svg>
  );
}
