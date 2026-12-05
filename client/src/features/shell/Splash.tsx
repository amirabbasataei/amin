import { Mark } from "@/components/Logo";

/** Shown until the API has said who is signed in. */
export function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="mark-in">
        <Mark size={56} spin />
      </div>
    </div>
  );
}
