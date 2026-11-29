import { Mark } from "@/components/Logo";

/** Shown until the stored state has loaded. */
export function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="mark-in">
        <Mark size={56} spin />
      </div>
    </div>
  );
}
