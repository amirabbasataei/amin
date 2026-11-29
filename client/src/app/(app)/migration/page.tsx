"use client";
import { useState } from "react";
import {
  Banner,
  Button,
  Card,
  KeyValueList,
  LinkButton,
  Page,
  PageHead,
  Section,
} from "@/components/ui";
import * as Ic from "@/components/Icons";
import { useWallet } from "@/lib/store";
import { date, faDigits } from "@/lib/format";
import type { MigrationStage } from "@/lib/types";

const steps: { s: MigrationStage; t: string }[] = [
  { s: "linked", t: "اتصال هویت" },
  { s: "display", t: "نمایش دارایی" },
  { s: "scheduled", t: "اعلام زمان انتقال" },
  { s: "moving", t: "انتقال" },
  { s: "verify", t: "تأیید شما" },
  { s: "done", t: "امین مرجع شد" },
];
const compare = [
  { k: "ریال", a: "۵۳٬۵۰۰٬۰۰۰", b: "۵۳٬۵۰۰٬۰۰۰" },
  { k: "توکن نیروگاه خورشیدی (قفل)", a: "۱۴۵", b: "۱۴۵" },
  { k: "توکن کارخانه‌ی لبنیات", a: "۴۰", b: "۴۰" },
  { k: "سود معوق", a: "۶٬۲۳۵٬۰۰۰", b: "۶٬۲۳۵٬۰۰۰" },
];

export default function Migration() {
  const { state, setMigration, addDispute } = useWallet();
  const [sent, setSent] = useState(false);
  const m = state.migration;
  const idx = steps.findIndex((x) => x.s === (m === "rolledback" ? "moving" : m));
  const when = new Date(Date.now() + 9 * 864e5).toISOString();

  return (
    <Page>
      <PageHead
        title="انتقال حساب قبلی"
        back="/home"
        sub="همان دارایی‌ها، با همان شرایط. تا پیش از انتقال همه‌چیز در امیان باقی است."
      />
      <ol className="mb-7">
        {steps.map((x, i) => {
          const done = i < idx || m === "done",
            cur = i === idx && m !== "done";
          return (
            <li key={x.s} className="relative flex items-center gap-3 pb-4 last:pb-0">
              {i < steps.length - 1 && (
                <span
                  className={`absolute start-[13px] top-7 h-[calc(100%-24px)] w-0.5 ${done ? "bg-lapis" : "bg-line"}`}
                />
              )}
              <span
                className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold ${done ? "bg-lapis text-white" : cur ? (m === "rolledback" ? "bg-bad text-white" : "bg-saffron text-ink") : "bg-line text-muted"}`}
              >
                {done ? <Ic.Check width={16} height={16} /> : faDigits(i + 1)}
              </span>
              <span className={cur ? "font-bold" : done ? "" : "text-muted"}>{x.t}</span>
            </li>
          );
        })}
      </ol>

      {(m === "intro" || m === "linked") && (
        <Section>
          <Card>
            <h2 className="mb-1 text-lg font-bold">حساب امیان شما به امین وصل شد</h2>
            <p className="mb-3 text-muted">
              سطح احراز هویت شما منتقل شده و چیزی کم ندارید. دارایی‌ها همچنان در امیان می‌مانند.
            </p>
            <Button onClick={() => setMigration("display")}>دیدن دارایی‌ها در امین</Button>
          </Card>
        </Section>
      )}

      {m === "display" && (
        <Section>
          <Card>
            <h2 className="mb-1 text-lg font-bold">موجودی امیان را در امین می‌بینید</h2>
            <p className="mb-3 text-muted">
              عددها مستقیم از امیان خوانده می‌شوند و مرجع همچنان امیان است. فعلاً پرداخت و برداشت را
              در امیان انجام دهید.
            </p>
            <div className="flex flex-wrap gap-2">
              <LinkButton href="/home">رفتن به خانه</LinkButton>
              <Button variant="ghost" onClick={() => setMigration("scheduled")}>
                دریافت زمان انتقال (نمایشی)
              </Button>
            </div>
          </Card>
        </Section>
      )}

      {m === "scheduled" && (
        <Section>
          <Card>
            <h2 className="mb-2 text-lg font-bold">نوبت انتقال شما</h2>
            <KeyValueList
              rows={[
                { k: "تاریخ", v: date(when), strong: true },
                { k: "بازه", v: "۲ تا ۵ بامداد" },
                { k: "در این بازه بسته است", v: "خرید، برداشت و تبدیل" },
                { k: "سود سررسیدها", v: "زمان انتقال با سررسید سود تداخل ندارد" },
              ]}
            />
            <Button className="mt-3" onClick={() => setMigration("moving")}>
              شروع انتقال (نمایشی)
            </Button>
          </Card>
        </Section>
      )}

      {m === "moving" && (
        <Section>
          <Card>
            <h2 className="mb-1 text-lg font-bold">در حال انتقال</h2>
            <p className="mb-3 text-muted">
              دارایی شما پیش و پس از انتقال مغایرت‌گیری می‌شود. اگر عددی نخواند، انتقال برمی‌گردد و
              هیچ چیزی از دست نمی‌رود.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setMigration("verify")}>پایان موفق (نمایشی)</Button>
              <Button variant="ghost" onClick={() => setMigration("rolledback")}>
                بروز مغایرت (نمایشی)
              </Button>
            </div>
          </Card>
        </Section>
      )}

      {m === "rolledback" && (
        <Section>
          <Banner tone="warn">
            <b>انتقال گروه شما به تعویق افتاد.</b>
            <br />
            همه‌ی دارایی‌تان در امیان است و می‌توانید از همان‌جا استفاده کنید. نوبت جدید را اطلاع
            می‌دهیم.
          </Banner>
          <Button variant="ghost" onClick={() => setMigration("scheduled")}>
            نوبت جدید (نمایشی)
          </Button>
        </Section>
      )}

      {(m === "verify" || m === "done") && (
        <Section title="گزارش مقایسه">
          <Card>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted">
                  <th className="pb-2 text-start font-medium">دارایی</th>
                  <th className="pb-2 text-start font-medium">در امیان</th>
                  <th className="pb-2 text-start font-medium">در امین</th>
                </tr>
              </thead>
              <tbody>
                {compare.map((r) => (
                  <tr key={r.k} className="border-t border-line">
                    <td className="py-2 font-medium">{r.k}</td>
                    <td>{r.a}</td>
                    <td className="font-semibold text-good">{r.b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-sm text-muted">
              تاریخ پایان قفل و سابقه‌ی تراکنش‌ها بدون تغییر منتقل شده. جمع بررسی‌شده با امیان:
              مطابق.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {m === "verify" && (
                <Button onClick={() => setMigration("done")}>همه‌چیز درست است</Button>
              )}
              <Button variant="ghost" onClick={() => window.print()}>
                دانلود رسید
              </Button>
              {sent ? (
                <span className="self-center text-sm text-good">اختلاف شما ثبت شد.</span>
              ) : (
                <Button
                  variant="ghost"
                  onClick={() => {
                    addDispute("اختلاف در گزارش انتقال امیان");
                    setSent(true);
                  }}
                >
                  اعلام اختلاف
                </Button>
              )}
            </div>
          </Card>
        </Section>
      )}
    </Page>
  );
}
