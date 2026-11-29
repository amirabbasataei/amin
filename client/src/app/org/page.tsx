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
  Field,
  inputCls,
} from "@/components/ui";
import { date, rial } from "@/lib/format";

const ahead = (d: number) => new Date(Date.now() + d * 864e5).toISOString();
const plans = [
  {
    n: "نیروگاه خورشیدی",
    src: "امیان",
    raised: 8_400_000_000,
    goal: 10_000_000_000,
    status: "جذب",
    cond: "۱۶٪ تا تکمیل حداقل جذب مانده است",
  },
  {
    n: "ساخت مدرسه‌ی روستایی",
    src: "کریمان",
    raised: 7_450_000_000,
    goal: 12_000_000_000,
    status: "قابل برداشت",
    cond: "",
  },
];
const initial = [
  { n: "مریم صادقی", r: "مدیر", can: "همه‌ی دسترسی‌ها" },
  { n: "حسین نوری", r: "مدیر مالی", can: "برداشت با تأیید مدیر، گزارش" },
  { n: "لیلا موسوی", r: "گزارشگر", can: "فقط ثبت گزارش مصرف" },
];
const log = [
  { w: "حسین نوری", a: "برداشت ۲٬۰۰۰٬۰۰۰٬۰۰۰ ریال به حساب تأییدشده", d: "۱۲ آبان" },
  { w: "لیلا موسوی", a: "ثبت گزارش مصرف: مصالح ساختمانی", d: "۹ آبان" },
];

export default function OrgPage() {
  const [members, setMembers] = useState(initial);
  const [name, setName] = useState("");
  const [role, setRole] = useState("گزارشگر");
  const [published, setPublished] = useState(false);
  return (
    <Page wide>
      <PageHead
        title="حساب سازمانی"
        back="/home"
        sub="نمونه: خیریه‌ی نمونه‌ی مهر"
        action={<Pill tone="good">هویت سازمان تأیید شده</Pill>}
      />
      <Banner tone="warn">
        هشدار سررسید: تا ۱۴ روز دیگر ۹۰۰٬۰۰۰٬۰۰۰ ریال سود باید توزیع شود؛ موجودی جیب سازمان کافی
        است.
      </Banner>
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          <Section title="وجوه جذب‌شده">
            {plans.map((p) => (
              <div key={p.n} className="border-t border-line py-3 first:border-t-0">
                <div className="flex items-baseline justify-between gap-2">
                  <b>{p.n}</b>
                  <span className="text-sm text-muted">{p.src}</span>
                </div>
                <div className="my-1.5 h-2 overflow-hidden rounded-full bg-lapis-soft">
                  <div
                    className="bar-anim h-full bg-lapis"
                    style={{ width: `${(p.raised / p.goal) * 100}%` }}
                  />
                </div>
                <p className="text-sm">
                  {rial(p.raised)} از {rial(p.goal)}
                </p>
                {p.cond ? (
                  <p className="text-[13px] text-warn">چرا هنوز قابل برداشت نیست: {p.cond}</p>
                ) : (
                  <Button className="mt-2" variant="ghost">
                    برداشت به حساب سازمان
                  </Button>
                )}
              </div>
            ))}
          </Section>
          <Section title="تعهدات و بازپرداخت">
            <Sheet>
              <Rows
                rows={[
                  { k: "سررسید بعدی", v: date(ahead(14)) },
                  { k: "سود قابل توزیع", v: rial(900_000_000), strong: true },
                  { k: "تعداد سرمایه‌گذاران", v: "۳۱۲ نفر" },
                ]}
              />
              <Button className="mt-3">توزیع گروهی سود</Button>
            </Sheet>
          </Section>
          <Section title="گزارش مصرف منابع">
            {published ? (
              <Banner tone="good">گزارش برای سرمایه‌گذاران و نیکوکاران منتشر شد.</Banner>
            ) : (
              <Button variant="ghost" onClick={() => setPublished(true)}>
                انتشار گزارش این ماه از قالب آماده
              </Button>
            )}
          </Section>
        </div>
        <div>
          <Section title="اعضا و دسترسی‌ها">
            {members.map((m) => (
              <div key={m.n} className="border-t border-line py-2.5 first:border-t-0">
                <div className="flex justify-between">
                  <b>{m.n}</b>
                  <Pill>{m.r}</Pill>
                </div>
                <p className="text-sm text-muted">{m.can}</p>
              </div>
            ))}
            <form
              className="mt-3 border-t border-line pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim()) return;
                setMembers([
                  ...members,
                  {
                    n: name.trim(),
                    r: role,
                    can:
                      role === "مدیر مالی" ? "برداشت با تأیید مدیر، گزارش" : "فقط ثبت گزارش مصرف",
                  },
                ]);
                setName("");
              }}
            >
              <Field label="افزودن عضو">
                <input
                  className={inputCls}
                  placeholder="نام عضو"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
              <Field label="نقش">
                <select className={inputCls} value={role} onChange={(e) => setRole(e.target.value)}>
                  <option>گزارشگر</option>
                  <option>مدیر مالی</option>
                </select>
              </Field>
              <Button type="submit" variant="ghost" disabled={!name.trim()}>
                افزودن عضو
              </Button>
            </form>
          </Section>
          <Section title="تاریخچه به تفکیک عضو">
            {log.map((l) => (
              <div key={l.a} className="border-t border-line py-2.5 text-sm first:border-t-0">
                <b>{l.w}</b> <span className="text-muted">{l.d}</span>
                <p>{l.a}</p>
              </div>
            ))}
          </Section>
        </div>
      </div>
    </Page>
  );
}
