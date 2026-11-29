import type { ReactNode, SVGProps } from "react";
const I = ({ children, ...p }: SVGProps<SVGSVGElement> & { children: ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
    {...p}
  >
    {children}
  </svg>
);
type P = SVGProps<SVGSVGElement>;
export const Home = (p: P) => (
  <I {...p}>
    <path d="M4 10.5 12 4l8 6.5V20H4z" />
    <path d="M10 20v-6h4v6" />
  </I>
);
export const Pockets = (p: P) => (
  <I {...p}>
    <path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <path d="M3 11h18" strokeDasharray="2 2.5" />
    <circle cx="16.5" cy="15.5" r="1.2" />
  </I>
);
export const List = (p: P) => (
  <I {...p}>
    <path d="M5 6h14M5 12h14M5 18h9" />
  </I>
);
export const Plus = (p: P) => (
  <I {...p}>
    <path d="M12 5v14M5 12h14" />
  </I>
);
export const Up = (p: P) => (
  <I {...p}>
    <path d="M12 19V6M6 11l6-6 6 6" />
  </I>
);
export const Down = (p: P) => (
  <I {...p}>
    <path d="M12 5v13M6 13l6 6 6-6" />
  </I>
);
export const Swap = (p: P) => (
  <I {...p}>
    <path d="M7 4v14M3 14l4 4 4-4M17 20V6M13 10l4-4 4 4" />
  </I>
);
export const Convert = (p: P) => (
  <I {...p}>
    <path d="M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2" />
    <path d="M20 4v4h-4M4 20v-4h4" />
  </I>
);
export const Gold = (p: P) => (
  <I {...p}>
    <path d="M7 11h10l3 8H4zM9.5 4h5l1.5 7H8z" />
  </I>
);
export const Heart = (p: P) => (
  <I {...p}>
    <path d="M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.4 12 20 12 20z" />
  </I>
);
export const Chart = (p: P) => (
  <I {...p}>
    <path d="M4 20V4M4 20h16M8 16v-4M13 16V8M18 16v-6" />
  </I>
);
export const Shield = (p: P) => (
  <I {...p}>
    <path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z" />
    <path d="m9 12 2 2 4-4" />
  </I>
);
export const Org = (p: P) => (
  <I {...p}>
    <path d="M4 20V8l6-4v16M10 20h10V10l-10-2M14 13h2M14 16h2" />
  </I>
);
export const Gear = (p: P) => (
  <I {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
  </I>
);
export const Bell = (p: P) => (
  <I {...p}>
    <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 21h4" />
  </I>
);
export const Team = (p: P) => (
  <I {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 20c.5-4 2.8-6 6-6s5.5 2 6 6M16 5a3 3 0 0 1 0 6M18 14c1.8.7 2.8 2.7 3 6" />
  </I>
);
export const Menu = (p: P) => (
  <I {...p}>
    <circle cx="5" cy="12" r="1.2" />
    <circle cx="12" cy="12" r="1.2" />
    <circle cx="19" cy="12" r="1.2" />
  </I>
);
export const Close = (p: P) => (
  <I {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </I>
);
export const Check = (p: P) => (
  <I {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </I>
);
export const Flask = (p: P) => (
  <I {...p}>
    <path d="M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 15h9" />
  </I>
);
export const Lock = (p: P) => (
  <I {...p}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </I>
);
export const Back = (p: P) => (
  <I {...p}>
    <path d="m9 5 7 7-7 7" />
  </I>
);
export const Trend = (p: P) => (
  <I {...p}>
    <path d="m4 16 5-5 4 4 7-8M15 7h5v5" />
  </I>
);
export const Cash = (p: P) => (
  <I {...p}>
    <rect x="3" y="6" width="18" height="12" rx="2.5" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6.5 9.5v.01M17.5 14.5v.01" />
  </I>
);
export const Plane = (p: P) => (
  <I {...p}>
    <path d="M21 3 10.5 13.500M21 3l-6.5 18-4-7.500L3 9.500z" />
  </I>
);
export const Gift = (p: P) => (
  <I {...p}>
    <rect x="4" y="10" width="16" height="10" rx="1.5" />
    <path d="M3 7h18v3H3zM12 7v13M12 7S10.5 3 8 3a2 2 0 0 0 0 4zM12 7s1.5-4 4-4a2 2 0 0 1 0 4z" />
  </I>
);
export const Car = (p: P) => (
  <I {...p}>
    <path d="M4 16v-3l2-6h12l2 6v3zM4 13h16M6 16v3M18 16v3" />
    <path d="M7.5 14.500v.01M16.5 14.500v.01" />
  </I>
);
export const Eye = (p: P) => (
  <I {...p}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="2.8" />
  </I>
);
export const EyeOff = (p: P) => (
  <I {...p}>
    <path d="M4 4l16 16M9.5 5.900A9 9 0 0 1 12 5.500c6 0 9.5 6.5 9.5 6.500a15 15 0 0 1-3 3.700M6.3 7.700A15 15 0 0 0 2.5 12S6 18.5 12 18.500a9 9 0 0 0 3.5-.7" />
  </I>
);
export const Dollar = (p: P) => (
  <I {...p}>
    <path d="M12 3v18M16.5 7.500C15.5 6 14 5.5 12 5.500c-2.5 0-4.5 1.2-4.5 3.3 0 4.7 9.5 2 9.5 6.7 0 2-2 3-4.7 3-2.3 0-4-.8-5.3-2.5" />
  </I>
);
export const Coin = (p: P) => (
  <I {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8.5 12h7M12 8.500v7" />
  </I>
);
export const Qr = (p: P) => (
  <I {...p}>
    <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 20h2M18 18h2v2" />
  </I>
);
export const Repeat = (p: P) => (
  <I {...p}>
    <path d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4" />
  </I>
);
export const Finger = (p: P) => (
  <I {...p}>
    <path d="M12 11v3c0 3-.8 5-2 7M8 10a4 4 0 0 1 8 0v4c0 2.5-.3 4.5-1 6M5 15v-5a7 7 0 0 1 12-5M19 9.5V14c0 1.5-.1 2.8-.3 4" />
  </I>
);
export const Calendar = (p: P) => (
  <I {...p}>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M9 3v4M15 3v4M8 14h3M13 14h3M8 17h3" />
  </I>
);
export const Umbrella = (p: P) => (
  <I {...p}>
    <path d="M3 12a9 9 0 0 1 18 0zM12 12v6.5a2 2 0 0 1-4 0M12 3v0" />
  </I>
);
export const Bond = (p: P) => (
  <I {...p}>
    <path d="M6 3h9l4 4v14H6z" />
    <path d="M15 3v4h4M9 12h7M9 15.5h7M9 9h3" />
  </I>
);
export const Bitcoin = (p: P) => (
  <I {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M10 7.5v9M10 8h3a2 2 0 0 1 0 4h-3h3.5a2 2 0 0 1 0 4H10M11.5 6.5v1.5M11.5 16v1.5" />
  </I>
);
