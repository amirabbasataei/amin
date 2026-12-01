import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "@/test/axe";
import {
  Button,
  DataTable,
  Dialog,
  ErrorState,
  JalaliDate,
  MaskedValue,
  Money,
  QrCode,
  StatusPill,
  TabPanel,
  Tabs,
  TextField,
  ToastProvider,
  useToast,
} from "./index";

describe("Money", () => {
  it("shows Persian digits, an isolated LTR number and the unit", () => {
    const { container } = render(<Money minor="-1250000" unit="ریال" />);
    expect(container).toHaveTextContent("−۱٬۲۵۰٬۰۰۰ ریال");
    expect(container.querySelector("bdi")).toHaveAttribute("dir", "ltr");
  });

  it("uses the asset's decimals and never a float", () => {
    render(<Money minor="100000001" decimals={8} unit="BTC" />);
    expect(screen.getByText("۱٫۰۰۰۰۰۰۰۱")).toBeInTheDocument();
  });

  it("shows a dash for a bad amount", () => {
    render(<Money minor="12.5" />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});

describe("JalaliDate", () => {
  it("renders the Jalali date in Tehran time with a machine-readable value", () => {
    render(<JalaliDate value="2026-03-21T08:00:00.000Z" style="datetime" />);
    const el = screen.getByText("۱ فروردین ۱۴۰۵، ۱۱:۳۰");
    expect(el.tagName).toBe("TIME");
    expect(el).toHaveAttribute("dateTime", "2026-03-21T08:00:00.000Z");
  });

  it("renders a dash for a missing or invalid value", () => {
    const { rerender } = render(<JalaliDate value={null} />);
    expect(screen.getByText("—")).toBeInTheDocument();
    rerender(<JalaliDate value="nonsense" />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});

describe("StatusPill", () => {
  it("carries a glyph so colour is never the only signal", () => {
    const { container } = render(<StatusPill tone="bad">مسدود</StatusPill>);
    expect(container).toHaveTextContent("✕");
    expect(container.querySelector("[aria-hidden='true']")).toHaveTextContent("✕");
  });
});

describe("MaskedValue", () => {
  it("cannot be revealed without a handler", () => {
    render(<MaskedValue masked="۰۹۱۲•••۴۵۶۷" label="شماره‌ی موبایل" />);
    expect(screen.getByText("۰۹۱۲•••۴۵۶۷")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("asks for a reason, fetches the value and can hide it again", async () => {
    const user = userEvent.setup();
    const onReveal = vi.fn().mockResolvedValue("09121234567");
    render(<MaskedValue masked="۰۹۱۲•••۴۵۶۷" label="شماره‌ی موبایل" onReveal={onReveal} />);

    await user.click(screen.getByRole("button", { name: "نمایش شماره‌ی موبایل" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "نمایش" });
    expect(confirm).toBeDisabled();

    await user.type(within(dialog).getByRole("textbox"), "ab");
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole("textbox"), "cdef");
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    expect(onReveal).toHaveBeenCalledWith("abcdef");
    expect(await screen.findByText("09121234567")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "پنهان‌سازی شماره‌ی موبایل" }));
    expect(screen.queryByText("09121234567")).toBeNull();
    expect(screen.getByText("۰۹۱۲•••۴۵۶۷")).toBeInTheDocument();
  });

  it("shows the error and keeps the value masked when the reveal is refused", async () => {
    const user = userEvent.setup();
    const onReveal = vi.fn().mockRejectedValue(new Error("403"));
    render(
      <MaskedValue
        masked="۰۹۱۲•••۴۵۶۷"
        label="شماره"
        onReveal={onReveal}
        errorMessage={() => "مجوز ندارید"}
      />,
    );
    await user.click(screen.getByRole("button", { name: "نمایش شماره" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "دلیل کافی");
    await user.click(within(dialog).getByRole("button", { name: "نمایش" }));
    expect(await within(dialog).findByText("مجوز ندارید")).toBeInTheDocument();
    expect(screen.getByText("۰۹۱۲•••۴۵۶۷")).toBeInTheDocument();
  });
});

describe("Tabs", () => {
  function Harness() {
    const [tab, setTab] = useState<"a" | "b" | "c">("a");
    return (
      <div dir="rtl" style={{ direction: "rtl" }}>
        <Tabs
          id="t"
          label="بخش‌ها"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "a", label: "الف" },
            { id: "b", label: "ب" },
            { id: "c", label: "پ" },
          ]}
        />
        <TabPanel id="t" tab="a" active={tab === "a"}>
          محتوای الف
        </TabPanel>
        <TabPanel id="t" tab="b" active={tab === "b"}>
          محتوای ب
        </TabPanel>
        <TabPanel id="t" tab="c" active={tab === "c"}>
          محتوای پ
        </TabPanel>
      </div>
    );
  }

  it("wires tabs to panels and shows only the selected panel", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.getByRole("tab", { name: "الف" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("محتوای الف");
    await user.click(screen.getByRole("tab", { name: "ب" }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("محتوای ب");
  });

  it("mirrors the arrow keys for RTL: right goes back, left goes forward", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    screen.getByRole("tab", { name: "الف" }).focus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "ب" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "الف" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "پ" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "الف" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "پ" })).toHaveAttribute("aria-selected", "true");
  });

  it("has no axe violations", async () => {
    const { container } = render(<Harness />);
    await expectNoAxeViolations(container);
  });
});

describe("DataTable", () => {
  const columns = [
    { id: "name", header: "نام", cell: (r: { name: string }) => r.name, sortable: true },
    { id: "n", header: "تعداد", cell: (r: { name: string }) => r.name.length },
  ];

  it("shows rows with a caption and column headers", async () => {
    const { container } = render(
      <DataTable
        caption="فهرست"
        columns={columns}
        rows={[{ name: "علی" }]}
        rowKey={(r) => r.name}
      />,
    );
    expect(screen.getByRole("table", { name: "فهرست" })).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader")).toHaveLength(2);
    expect(screen.getByRole("cell", { name: "علی" })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("shows the empty, loading and error states", () => {
    const { rerender } = render(
      <DataTable
        caption="فهرست"
        columns={columns}
        rows={[]}
        rowKey={(r) => r.name}
        empty="خالی است"
      />,
    );
    expect(screen.getByText("خالی است")).toBeInTheDocument();
    rerender(
      <DataTable
        caption="فهرست"
        columns={columns}
        rows={[]}
        rowKey={(r) => r.name}
        state="loading"
      />,
    );
    expect(document.querySelector("tbody")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText("خالی است")).toBeNull();
    rerender(
      <DataTable
        caption="فهرست"
        columns={columns}
        rows={[]}
        rowKey={(r) => r.name}
        state="error"
        error={<span>خطا رخ داد</span>}
      />,
    );
    expect(screen.getByText("خطا رخ داد")).toBeInTheDocument();
  });

  it("announces the sort and hands the click to the page", async () => {
    const user = userEvent.setup();
    const onSort = vi.fn();
    render(
      <DataTable
        caption="فهرست"
        columns={columns}
        rows={[{ name: "علی" }]}
        rowKey={(r) => r.name}
        sort={{ id: "name", direction: "asc" }}
        onSort={onSort}
      />,
    );
    expect(screen.getByRole("columnheader", { name: /نام/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(screen.getByRole("columnheader", { name: /تعداد/ })).not.toHaveAttribute("aria-sort");
    await user.click(screen.getByRole("button", { name: /نام/ }));
    expect(onSort).toHaveBeenCalledWith("name");
  });
});

describe("Dialog", () => {
  it("mounts its content only while open and closes through the button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = render(
      <Dialog open={false} onClose={onClose} title="عنوان">
        <p>درون دیالوگ</p>
      </Dialog>,
    );
    expect(screen.queryByText("درون دیالوگ")).toBeNull();
    rerender(
      <Dialog open onClose={onClose} title="عنوان">
        <p>درون دیالوگ</p>
      </Dialog>,
    );
    expect(await screen.findByRole("dialog", { name: "عنوان" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "بستن" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("ErrorState", () => {
  it("shows the message and request id, and retries", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<ErrorState message="ارتباط برقرار نشد" requestId="req-42" onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("ارتباط برقرار نشد");
    expect(screen.getByText("req-42")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "تلاش دوباره" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("copies the request id", async () => {
    const user = userEvent.setup();
    render(<ErrorState message="خطا" requestId="req-42" />);
    // userEvent.setup() installs a clipboard stub on navigator
    await user.click(screen.getByRole("button", { name: "کپی شناسه‌ی درخواست" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "کپی شد" })).toBeInTheDocument());
    expect(await navigator.clipboard.readText()).toBe("req-42");
  });
});

describe("Toast", () => {
  function Trigger() {
    const { notify } = useToast();
    return (
      <>
        <Button onClick={() => notify("ذخیره شد", "good")}>موفق</Button>
        <Button onClick={() => notify("شکست خورد", "bad")}>ناموفق</Button>
      </>
    );
  }

  it("announces success politely and failure as an alert", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    await user.click(screen.getByRole("button", { name: "موفق" }));
    expect(screen.getByRole("status")).toHaveTextContent("ذخیره شد");
    await user.click(screen.getByRole("button", { name: "ناموفق" }));
    expect(screen.getByRole("alert")).toHaveTextContent("شکست خورد");
  });
});

describe("Field", () => {
  it("ties label, hint and error to the control", () => {
    render(<TextField label="نام" hint="راهنما" error="الزامی است" />);
    const input = screen.getByLabelText("نام");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("راهنما الزامی است");
  });
});

describe("QrCode", () => {
  it("draws a local SVG with an accessible name and no external image", () => {
    const { container } = render(
      <QrCode value="otpauth://totp/Amin:x?secret=ABC&issuer=Amin" label="کد QR" />,
    );
    const svg = screen.getByRole("img", { name: "کد QR" });
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(container.querySelector("path")?.getAttribute("d")?.length).toBeGreaterThan(100);
    expect(container.querySelector("img")).toBeNull();
  });
});
