import { act, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Gift from "@/app/(app)/gift/page";
import Topup from "@/app/(app)/topup/page";
import Withdraw from "@/app/(app)/withdraw/page";
import { seedState } from "@/lib/seed";
import { DemoStoreProvider, useDemoStore } from "@/lib/store";
import type { WalletState } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let held: WalletState | undefined;
const keep = (state: WalletState) => {
  held = state;
};
function Probe({ onState }: { onState: (state: WalletState) => void }) {
  const { state } = useDemoStore();
  useEffect(() => onState(state), [state, onState]);
  return null;
}
const stored = () => {
  if (!held) throw new Error("nothing rendered");
  return held;
};
const page = (ui: React.ReactNode, initial?: Partial<WalletState>) =>
  render(
    <DemoStoreProvider initial={initial}>
      {ui}
      <Probe onState={keep} />
    </DemoStoreProvider>,
  );
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  held = undefined;
  localStorage.clear();
});

// These run real pages against the real temporary store: form -> review -> receipt.
describe("operation pages on OperationFlow", () => {
  it("topup: no problems means no review step; the transaction is kept under a UUID key", async () => {
    page(<Topup />);
    type("مبلغ", "5000000");
    await act(async () => click("پرداخت با درگاه"));
    expect(screen.getByRole("heading", { name: "حساب شارژ شد" })).toBeInTheDocument();
    const [tx] = stored().txs;
    expect(tx?.id).toMatch(UUID);
    expect(tx?.type).toBe("topup");
    expect(tx?.amount).toBe(5_000_000);
  });

  it("nothing of the sample store reaches the browser's storage", async () => {
    page(<Topup />);
    type("مبلغ", "5000000");
    await act(async () => click("پرداخت با درگاه"));
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
  });

  it("topup: below the minimum the button stays disabled", () => {
    page(<Topup />);
    type("مبلغ", "5000");
    expect(screen.getByRole("button", { name: "پرداخت با درگاه" })).toBeDisabled();
    expect(screen.getByText("حداقل شارژ ۱۰٬۰۰۰ ریال است.")).toBeInTheDocument();
  });

  it("withdraw: form, invoice, then a pending receipt; editing starts a new intent", async () => {
    page(<Withdraw />);
    type("مبلغ", "1000000");
    click("ادامه");
    expect(screen.getByRole("heading", { name: "تأیید برداشت" })).toBeInTheDocument();
    expect(screen.getByText("تا ۲۴ ساعت کاری")).toBeInTheDocument();
    click("ویرایش");
    expect(screen.getByRole("button", { name: "ادامه" })).toBeInTheDocument();
    click("ادامه");
    await act(async () => click("تأیید و برداشت"));
    expect(screen.getByRole("heading", { name: "درخواست برداشت ثبت شد" })).toBeInTheDocument();
    // The seed already has older withdrawals; the new one is first.
    const txs = stored().txs;
    expect(txs).toHaveLength(seedState().txs.length + 1);
    expect(txs[0]?.type).toBe("withdraw");
    expect(txs[0]?.id).toMatch(UUID);
  });

  it("withdraw: a group that is being moved stops the page with the translated message", async () => {
    page(<Withdraw />, { migration: "moving" });
    expect(await screen.findByRole("alert")).toHaveTextContent("انتقال گروه شما در جریان است");
    expect(screen.queryByRole("button", { name: "ادامه" })).not.toBeInTheDocument();
  });

  it("gift: the finished card replaces the receipt and shows the new code", async () => {
    page(<Gift />);
    type("مبلغ", "100000");
    fireEvent.change(screen.getByLabelText("برای چه کسی"), { target: { value: "مریم" } });
    click("ادامه");
    expect(screen.getByRole("heading", { name: "تأیید کارت هدیه" })).toBeInTheDocument();
    await act(async () => click("ساختن کارت"));
    expect(screen.getByRole("heading", { level: 1, name: "کارت هدیه آماده است" })).toBeVisible();
    const [gift] = stored().gifts;
    expect(gift?.to).toBe("مریم");
    expect(gift?.id).toMatch(UUID);
    expect(screen.getByRole("button", { name: "کپی کد" })).toBeInTheDocument();
  });
});
