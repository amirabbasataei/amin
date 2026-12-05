"use client";
import Link from "next/link";
import * as Ic from "@/components/Icons";
import { accountNav, type AccountSurface } from "@/lib/nav";
import { useSession } from "./session";

/** Account links plus sign-out; shared by the header menu, the mobile sheet and the profile page. */
export function AccountLinks({
  surface,
  onPick,
  roomy = false,
  signOutTone = "bad",
}: {
  surface: AccountSurface;
  onPick?: () => void;
  roomy?: boolean;
  signOutTone?: "bad" | "muted";
}) {
  const { signOut, signingOut } = useSession();
  const pad = roomy ? "py-3.5" : "py-3";
  return (
    <ul className="stagger">
      {accountNav(surface).map((i) => (
        <li key={i.href}>
          <Link
            href={i.href}
            onClick={onPick}
            className={`press flex items-center gap-3 rounded-2xl px-2 ${pad} hover:bg-sheet`}
          >
            <i.icon className="text-lapis" />
            <span className="font-medium">{i.label}</span>
          </Link>
        </li>
      ))}
      <li>
        <button
          type="button"
          disabled={signingOut}
          onClick={() => {
            onPick?.();
            signOut();
          }}
          className={`press flex w-full items-center gap-3 rounded-2xl px-2 ${pad} text-start hover:bg-sheet ${signOutTone === "bad" ? "text-bad" : "text-muted"}`}
        >
          <Ic.Close />
          خروج از حساب
        </button>
      </li>
    </ul>
  );
}
