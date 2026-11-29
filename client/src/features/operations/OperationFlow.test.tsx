import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui";
import type { Problem } from "@/lib/problem";
import type { Result } from "@/lib/store";
import type { Tx } from "@/lib/types";
import { OperationFlow, type DoneSpec } from "./OperationFlow";
import { accepted } from "./test-fixtures";
import { useOperation } from "./use-operation";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => vi.useRealTimers());

type Submit = (key: string) => Result | Promise<Result>;

function Harness({
  submit = () => accepted(),
  gate,
  problem,
  quoteSeconds,
  done = () => ({ heading: "انجام شد" }),
}: {
  submit?: Submit;
  gate?: Problem;
  problem?: Problem;
  quoteSeconds?: number;
  done?: (tx: Tx) => DoneSpec;
}) {
  const op = useOperation({ quoteSeconds });
  return (
    <OperationFlow
      op={op}
      head={{ title: "عملیات آزمایشی", sub: "توضیح فرم", back: "/home" }}
      gate={gate}
      problem={problem}
      form={() => <Button onClick={op.toReview}>ادامه</Button>}
      invoice={() => ({
        title: "پیش‌فاکتور آزمایشی",
        rows: [{ k: "مبلغ", v: "۱۰۰ ریال" }],
        terms: ["شرط نمونه"],
        confirm: "تأیید نهایی",
        submit,
      })}
      done={(tx) => done(tx)}
    />
  );
}

const review = () => fireEvent.click(screen.getByRole("button", { name: "ادامه" }));
const confirm = () => fireEvent.click(screen.getByRole("button", { name: "تأیید نهایی" }));

describe("OperationFlow states", () => {
  it("form: shows the page head and the form, not the invoice", () => {
    render(<Harness />);
    expect(screen.getByRole("heading", { level: 1, name: "عملیات آزمایشی" })).toBeInTheDocument();
    expect(screen.getByText("توضیح فرم")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "بازگشت" })).toHaveAttribute("href", "/home");
    expect(screen.getByRole("button", { name: "ادامه" })).toBeInTheDocument();
    expect(screen.queryByText("پیش‌فاکتور آزمایشی")).not.toBeInTheDocument();
  });

  it("review: shows the invoice with its rows and terms, and editing goes back to the form", () => {
    render(<Harness />);
    review();
    expect(screen.getByRole("heading", { name: "پیش‌فاکتور آزمایشی" })).toBeInTheDocument();
    expect(screen.getByText("۱۰۰ ریال")).toBeInTheDocument();
    expect(screen.getByText("شرط نمونه")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ادامه" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ویرایش" }));
    expect(screen.getByRole("button", { name: "ادامه" })).toBeInTheDocument();
  });

  it("blocked before the form: shows the three-part message and no way to edit", () => {
    render(<Harness gate={{ code: "FUNDS_FROZEN" }} />);
    const alert = screen.getByRole("alert");
    expect(within(alert).getByRole("heading", { name: "این مبلغ موقتاً مسدود است" })).toBeVisible();
    expect(within(alert).getByText("پول شما الان کجاست")).toBeVisible();
    expect(within(alert).getByText("چه اتفاقی افتاده")).toBeVisible();
    expect(within(alert).getByText("قدم بعدی")).toBeVisible();
    expect(screen.queryByRole("button", { name: "ادامه" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "تغییر اطلاعات" })).not.toBeInTheDocument();
  });

  it("blocked at review: shows the problem with a way back to the form", () => {
    render(<Harness problem={{ code: "BANK_UNVERIFIED" }} />);
    review();
    expect(screen.getByRole("alert")).toHaveTextContent("این حساب بانکی هنوز تأیید نشده");
    expect(screen.getByRole("link", { name: "تأیید حساب" })).toHaveAttribute("href", "/settings");
    expect(screen.queryByText("پیش‌فاکتور آزمایشی")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "تغییر اطلاعات" }));
    expect(screen.getByRole("button", { name: "ادامه" })).toBeInTheDocument();
  });

  it("expired: replaces the invoice when the quote runs out and a new quote restores it", () => {
    vi.useFakeTimers();
    render(<Harness quoteSeconds={60} />);
    review();
    expect(screen.getByRole("heading", { name: "پیش‌فاکتور آزمایشی" })).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(60_000));
    expect(screen.getByRole("heading", { name: "مهلت این نرخ تمام شد" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "تأیید نهایی" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "گرفتن نرخ جدید" }));
    expect(screen.getByRole("heading", { name: "پیش‌فاکتور آزمایشی" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تأیید نهایی" })).toBeInTheDocument();
  });

  it("success: shows the receipt for the accepted transaction", async () => {
    render(<Harness />);
    review();
    await act(async () => confirm());
    expect(screen.getByRole("heading", { name: "انجام شد" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "عملیات آزمایشی" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تمام" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "بازگشت" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "جزئیات و شناسه‌ی پیگیری" }));
    expect(screen.getByText("KF-1234567")).toBeInTheDocument();
  });

  it("pending: the receipt can describe an accepted-but-unsettled transaction", async () => {
    render(
      <Harness
        submit={() => accepted({ status: "pending" })}
        done={(tx) =>
          tx.status === "pending"
            ? { heading: "در انتظار تأیید بانک", note: "دوباره پرداخت نکنید." }
            : { heading: "انجام شد" }
        }
      />,
    );
    review();
    await act(async () => confirm());
    expect(screen.getByRole("heading", { name: "در انتظار تأیید بانک" })).toBeInTheDocument();
    expect(screen.getByText("دوباره پرداخت نکنید.")).toBeInTheDocument();
  });

  it("failed after acceptance: shows the problem instead of a receipt", async () => {
    render(
      <Harness
        submit={() => accepted({ status: "failed" })}
        done={(tx) =>
          tx.status === "failed" ? { problem: { code: "PAYMENT_FAILED" } } : { heading: "انجام شد" }
        }
      />,
    );
    review();
    await act(async () => confirm());
    expect(screen.getByRole("alert")).toHaveTextContent("پرداخت انجام نشد");
    expect(screen.queryByRole("button", { name: "تمام" })).not.toBeInTheDocument();
  });

  it("refused by the server: stays on review with the reason and can go back", async () => {
    render(<Harness submit={() => ({ ok: false, problem: { code: "FUNDS_FROZEN" } })} />);
    review();
    await act(async () => confirm());
    expect(screen.getByRole("alert")).toHaveTextContent("این مبلغ موقتاً مسدود است");
    fireEvent.click(screen.getByRole("button", { name: "تغییر اطلاعات" }));
    expect(screen.getByRole("button", { name: "ادامه" })).toBeInTheDocument();
  });

  it("double click: submits once and disables the button while it is in flight", async () => {
    let finish: (r: Result) => void = () => undefined;
    const submit = vi.fn(() => new Promise<Result>((r) => (finish = r)));
    render(<Harness submit={submit} />);
    review();
    const button = screen.getByRole("button", { name: "تأیید نهایی" });
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "تأیید نهایی" })).toBeDisabled();
    await act(async () => finish(accepted()));
    expect(screen.getByRole("heading", { name: "انجام شد" })).toBeInTheDocument();
  });

  it("custom result: a page can replace the receipt and its head", async () => {
    render(
      <Harness
        done={() => ({
          head: { title: "کارت آماده است", back: "/home" },
          custom: <p>کد هدیه</p>,
        })}
      />,
    );
    review();
    await act(async () => confirm());
    expect(screen.getByRole("heading", { level: 1, name: "کارت آماده است" })).toBeInTheDocument();
    expect(screen.getByText("کد هدیه")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "تمام" })).not.toBeInTheDocument();
  });
});
