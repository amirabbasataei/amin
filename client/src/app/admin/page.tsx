"use client";
import { useState } from "react";
import {
  Banner,
  Button,
  Page,
  PageHead,
  Pill,
  Rows,
  Section,
  Sheet,
  TxPill,
  inputCls,
} from "@/components/ui";
import { totals, useWallet } from "@/lib/store";
import { rial } from "@/lib/format";

const tabs = [
  ["support", "پشتیبانی"],
  ["finance", "مالی و عملیات"],
  ["compliance", "انطباق و حسابرسی"],
  ["mgmt", "مدیریت"],
] as const;
type T = (typeof tabs)[number][0];

const recon = [
  { s: "بانک نمونه", diff: 0 },
  { s: "درگاه پرداخت", diff: 5_000_000 },
  { s: "امیان", diff: 0 },
  { s: "کریمان", diff: 0 },
];
const flagged = [
  { u: "KF-31877", why: "۱۲ شارژ زیر سقف در یک روز", amt: 980_000_000 },
  { u: "KF-20956", why: "برداشت بلافاصله پس از شارژ", amt: 440_000_000 },
];
const kpi = [
  { k: "کاربران فعال", v: "نمونه: ۱۲٬۴۸۰" },
  { k: "حجم تراکنش امروز", v: "نمونه: ۸۶ میلیارد ریال" },
  { k: "درآمد کارمزد امروز", v: "نمونه: ۳۹۰ میلیون ریال" },
  { k: "مهاجرت از امیان", v: "نمونه: ۳۸٪ از هدف ۶۰٪" },
  { k: "چندمحصولی", v: "نمونه: ۷٪ از هدف ۱۵٪" },
  { k: "نرخ تراکنش موفق", v: "نمونه: ۹۹٫۲٪" },
];

export default function Admin() {
  const { state, decide } = useWallet();
  const [tab, setTab] = useState<T>("support");
  const [q, setQ] = useState("");
  const [frozen, setFrozen] = useState<string[]>([]);
  const found = q
    ? state.txs.find((t) => t.ref.toLowerCase() === q.trim().toLowerCase())
    : undefined;
  const approvals = (
    <Section title="در انتظار تأیید دونفره">
      {state.approvals.map((a) => (
        <div
          key={a.id}
          className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3 first:border-t-0"
        >
          <div>
            <b>{a.title}</b>
            <p className="text-sm">{a.detail}</p>
            <p className="text-[13px] text-muted">ثبت‌کننده: {a.maker}</p>
          </div>
          {a.status === "waiting" ? (
            <div className="flex gap-2">
              <Button onClick={() => decide(a.id, true)}>تأیید</Button>
              <Button variant="ghost" onClick={() => decide(a.id, false)}>
                رد
              </Button>
            </div>
          ) : (
            <Pill tone={a.status === "approved" ? "good" : "bad"}>
              {a.status === "approved" ? "تأیید شد" : "رد شد"}
            </Pill>
          )}
        </div>
      ))}
    </Section>
  );

  return (
    <Page wide>
      <PageHead
        title="پنل تیم‌های داخلی"
        back="/home"
        sub="بدون دسترسی مستقیم به دفتر کل؛ هر اقدام در لاگ غیرقابل‌تغییر ثبت می‌شود."
      />
      <div className="mb-6 flex flex-wrap gap-1 border-b border-line" role="tablist">
        {tabs.map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`-mb-px min-h-11 border-b-2 px-3 text-sm ${tab === k ? "border-lapis font-bold text-lapis" : "border-transparent text-muted"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === "support" && (
        <div className="max-w-2xl">
          <Section title="جست‌وجوی تراکنش">
            <input
              aria-label="شناسه‌ی پیگیری"
              className={inputCls}
              dir="ltr"
              placeholder="KF-8841031"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q && !found && (
              <p className="mt-2 text-sm text-muted">تراکنشی با این شناسه پیدا نشد.</p>
            )}
            {found && (
              <Sheet className="mt-3">
                <div className="mb-1 flex justify-between">
                  <b>{found.title}</b>
                  <TxPill s={found.status} />
                </div>
                <Rows
                  rows={[
                    { k: "مقدار", v: rial(found.amount) },
                    { k: "کاربر", v: state.userId },
                    { k: "قانون اعمال‌شده", v: found.ruleNote ?? "قانون پیش‌فرض دارایی" },
                  ]}
                />
              </Sheet>
            )}
          </Section>
          <Section title="پرونده‌های باز">
            {state.disputes.length === 0 ? (
              <p className="text-muted">پرونده‌ی بازی نیست.</p>
            ) : (
              state.disputes.map((d) => (
                <div
                  key={d.id}
                  className="flex justify-between border-t border-line py-2.5 first:border-t-0"
                >
                  <span>{d.subject}</span>
                  <Pill tone="warn">{d.status}</Pill>
                </div>
              ))
            )}
          </Section>
        </div>
      )}

      {tab === "finance" && (
        <div className="grid gap-8 md:grid-cols-2">
          <Section title="مغایرت‌گیری امروز">
            {recon.map((r) => (
              <div
                key={r.s}
                className="flex items-center justify-between border-t border-line py-2.5 first:border-t-0"
              >
                <span>{r.s}</span>
                {r.diff ? (
                  <Pill tone="bad">مغایرت {rial(r.diff)}</Pill>
                ) : (
                  <Pill tone="good">مطابق</Pill>
                )}
              </div>
            ))}
          </Section>
          {approvals}
        </div>
      )}

      {tab === "compliance" && (
        <div className="max-w-2xl">
          <Section title="تراکنش‌های مشکوک">
            {flagged.map((f) => (
              <div
                key={f.u}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3 first:border-t-0"
              >
                <div>
                  <b dir="ltr">{f.u}</b>
                  <p className="text-sm">{f.why}</p>
                  <p className="text-[13px] text-muted">{rial(f.amt)}</p>
                </div>
                {frozen.includes(f.u) ? (
                  <Pill tone="bad">مسدود، دلیل ثبت شد</Pill>
                ) : (
                  <Button variant="ghost" onClick={() => setFrozen([...frozen, f.u])}>
                    مسدودسازی موجودی
                  </Button>
                )}
              </div>
            ))}
          </Section>
          <Banner>
            به کاربر فقط پیام «این مبلغ موقتاً مسدود است» نمایش داده می‌شود و جزئیات انطباق افشا
            نمی‌شود.
          </Banner>
        </div>
      )}

      {tab === "mgmt" && (
        <div className="grid gap-8 md:grid-cols-2">
          <Section title="شاخص‌ها">
            <Banner tone="warn">اعداد نمونه‌اند.</Banner>
            <Rows
              rows={[
                { k: "دارایی این کاربر نمونه", v: rial(totals(state.holdings).total) },
                ...kpi,
              ]}
            />
          </Section>
          {approvals}
        </div>
      )}
    </Page>
  );
}
