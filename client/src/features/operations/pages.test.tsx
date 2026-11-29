import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Gift from "@/app/(app)/gift/page";
import Topup from "@/app/(app)/topup/page";
import Withdraw from "@/app/(app)/withdraw/page";
import { seedState } from "@/lib/seed";
import { WalletProvider } from "@/lib/store";
import type { WalletState } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const stored = () => JSON.parse(localStorage.getItem("kif-demo-state") ?? "{}") as WalletState;
const page = (ui: React.ReactNode) => render(<WalletProvider>{ui}</WalletProvider>);
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => localStorage.clear());

// These run real pages against the real temporary store: form -> review -> receipt.
describe("operation pages on OperationFlow", () => {
  it("topup: no problems means no review step; the transaction is stored under a UUID key", async () => {
    page(<Topup />);
    type("مبلغ", "5000000");
    await act(async () => click("پرداخت با درگاه"));
    expect(screen.getByRole("heading", { name: "حساب شارژ شد" })).toBeInTheDocument();
    const [tx] = stored().txs;
    expect(tx?.id).toMatch(UUID);
    expect(tx?.type).toBe("topup");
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
    localStorage.setItem("kif-demo-state", JSON.stringify({ ...seedState(), migration: "moving" }));
    page(<Withdraw />);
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
