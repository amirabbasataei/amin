import { vi } from "vitest";

/** A stand-in for `next/navigation`: `vi.mock("next/navigation", () => navigationMock)` in a test file. */
export const router = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  prefetch: vi.fn(),
};
export const nav = { pathname: "/" };

export const navigationMock = {
  useRouter: () => router,
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
};

export function resetNavigation(pathname = "/") {
  nav.pathname = pathname;
  for (const fn of Object.values(router)) fn.mockReset();
}
