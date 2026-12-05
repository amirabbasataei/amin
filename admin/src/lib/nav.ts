import { t } from "@/copy/fa";

export interface NavItem {
  href: string;
  label: string;
  /** Hidden from staff whose role lacks it. This is only a courtesy: the server enforces every route. */
  permission?: string;
}

/**
 * The sidebar. A screen is added here by the phase that builds it (DEVELOPMENT_PLAN.md section 6.4):
 * users and transactions (13), approvals (14), reconciliation (18), compliance and audit (19), config and
 * reports (27), migration (28), organisations (26). Permission strings come from the role matrix (6.3).
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: t.nav.dashboard },
  { href: "/users", label: t.nav.users, permission: "users.read" },
  { href: "/transactions", label: t.nav.transactions, permission: "tx.read" },
  { href: "/disputes", label: t.nav.disputes, permission: "disputes.read" },
  { href: "/staff", label: t.nav.staff, permission: "staff.manage" },
  { href: "/me", label: t.nav.me },
];

/** The items a member may see, given `permissions` from `GET /admin/me`. */
export function visibleNav(permissions: readonly string[]): NavItem[] {
  return NAV_ITEMS.filter((i) => !i.permission || permissions.includes(i.permission));
}

/** Whether `pathname` belongs to the nav item (the dashboard only matches exactly). */
export function isActive(item: NavItem, pathname: string): boolean {
  return item.href === "/"
    ? pathname === "/"
    : pathname === item.href || pathname.startsWith(`${item.href}/`);
}
