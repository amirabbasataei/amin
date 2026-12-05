import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { AmountInput } from "@/components/ui";
import { transactionsCsv } from "@/features/activity/export-csv";
import { headline } from "@/features/activity/summary";
import { matches, tagsOf } from "@/features/activity/tags";
import { assetGroups } from "@/features/assets/groups";
import { isSampleDataPath } from "@/features/shell/sample-data";
import { safeExternalUrl } from "@/lib/safe-href";
import { createIntentKey } from "@/lib/use-intent-key";
import { ASSETS, GOAL, holding, pocket, transaction } from "@/test/fixtures";
import { makeLookup } from "./hooks";

const lookup = makeLookup(ASSETS, [pocket(), GOAL]);
const move = transaction({
  type: "move",
  entries: [
    { pocketId: pocket().id, assetId: "rial", state: "free", amountMinor: "-700" },
    { pocketId: GOAL.id, assetId: "rial", state: "free", amountMinor: "700" },
  ],
});

describe("transaction display", () => {
  it("shows the net of the customer's entries, and the moved amount when they cancel out", () => {
    expect(headline(transaction())).toEqual({ assetId: "rial", amountMinor: "2500000", sign: 1 });
    expect(headline(move)).toEqual({ assetId: "rial", amountMinor: "700", sign: 0 });
  });

  it("takes the screen's asset when a transaction touches two", () => {
    const convert = transaction({
      type: "convert",
      entries: [
        { pocketId: pocket().id, assetId: "rial", state: "free", amountMinor: "-900" },
        { pocketId: pocket().id, assetId: "usd", state: "free", amountMinor: "150" },
      ],
    });
    expect(headline(convert)).toMatchObject({ assetId: "rial", sign: -1 });
    expect(headline(convert, (id) => id === "usd")).toEqual({
      assetId: "usd",
      amountMinor: "150",
      sign: 1,
    });
  });

  it("tags and searches what is loaded", () => {
    expect(tagsOf(move, lookup)).toEqual(["جابه‌جایی", "ریال", "سفر"]);
    expect(matches(move, lookup, ["سفر"], "kf-7h2k")).toBe(true);
    expect(matches(move, lookup, [], "طلا")).toBe(false);
  });

  it("exports signed plain decimals, with formula-like text neutralized", () => {
    const csv = transactionsCsv([move], makeLookup(ASSETS, [pocket({ name: "=1+1" }), GOAL]));
    expect(csv).toContain('"-700"');
    expect(csv).toContain(`"'=1+1"`);
  });
});

describe("asset cards", () => {
  it("add up the main pocket only, and never invent a value for an unpriced asset", () => {
    const groups = assetGroups(
      [
        holding({ amountMinor: "10", valueMinor: "10" }),
        holding({ id: "h2", state: "blocked", amountMinor: "5", valueMinor: "5" }),
        holding({ id: "h3", pocketId: GOAL.id, amountMinor: "999", valueMinor: "999" }),
        holding({ id: "h4", assetId: "btc", amountMinor: "120000", valueMinor: null }),
      ],
      ASSETS,
      pocket().id,
    );
    expect(groups.find((g) => g.key === "rial")?.amountMinor).toBe("15");
    expect(groups.find((g) => g.key === "crypto")?.amountMinor).toBeNull();
    expect(groups.find((g) => g.key === "gold")).toMatchObject({ amountMinor: "0", decimals: 3 });
  });
});

function Field({ decimals, onValue }: { decimals: number; onValue: (v: string) => void }) {
  const [v, setV] = useState("");
  return (
    <AmountInput
      value={v}
      decimals={decimals}
      unit="گرم"
      quick={[{ label: "همه", v: "2750" }]}
      onChange={(next) => {
        setV(next);
        onValue(next);
      }}
    />
  );
}

describe("AmountInput", () => {
  it("emits minor units while keeping what is half typed on screen", () => {
    const onValue = vi.fn();
    render(<Field decimals={3} onValue={onValue} />);
    const input = screen.getByLabelText("مبلغ");
    fireEvent.change(input, { target: { value: "1." } });
    expect(input).toHaveValue("۱٫");
    expect(onValue).toHaveBeenLastCalledWith("1000");
    fireEvent.change(input, { target: { value: "۱٫۵۰" } });
    expect(input).toHaveValue("۱٫۵۰");
    expect(onValue).toHaveBeenLastCalledWith("1500");
    fireEvent.change(input, { target: { value: "" } });
    expect(onValue).toHaveBeenLastCalledWith("");
  });

  it("takes a quick chip's minor units", () => {
    render(<Field decimals={3} onValue={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "همه" }));
    expect(screen.getByLabelText("مبلغ")).toHaveValue("۲٫۷۵");
  });
});

describe("guards", () => {
  it("keeps an intent's key until the request changes or succeeds", () => {
    let n = 0;
    const intent = createIntentKey(() => `k${++n}`);
    expect(intent.keyFor({ a: 1 })).toBe("k1");
    expect(intent.keyFor({ a: 1 })).toBe("k1");
    expect(intent.keyFor({ a: 2 })).toBe("k2");
    intent.done();
    expect(intent.keyFor({ a: 2 })).toBe("k3");
  });

  it("offers an external link from data only over https", () => {
    expect(safeExternalUrl("https://kyc.example/s/1")).toBe("https://kyc.example/s/1");
    expect(safeExternalUrl("http://localhost:9/x")).toBe("http://localhost:9/x");
    for (const bad of ["http://kyc.example", "javascript:alert(1)", "//x", "https://a:b@x", null]) {
      expect(safeExternalUrl(bad)).toBeNull();
    }
  });

  it("marks exactly the screens that are not on the API yet", () => {
    for (const p of ["/withdraw", "/assets/gold/trade", "/pockets/main/move", "/auto"]) {
      expect(isSampleDataPath(p)).toBe(true);
    }
    const live = ["/home", "/assets/gold", "/pockets", "/activity", "/verify", "/settings"];
    for (const p of [...live, "/topup", "/topup/return"]) {
      expect(isSampleDataPath(p)).toBe(false);
    }
  });
});
