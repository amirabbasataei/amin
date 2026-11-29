"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { asset } from "@/lib/seed";
import { safeHref } from "@/lib/safe-href";
import { dateTime, fa, parseAmount, rial, tomanHint } from "@/lib/format";
import { type Block, sourcesOf, useWallet } from "@/lib/store";
import type { BalanceState, Holding, Tx } from "@/lib/types";
import * as Ic from "./Icons";

export const STATE_LABEL: Record<BalanceState, string> = {
  free: "آزاد",
  blocked: "مسدود",
  locked: "قفل‌شده",
  pending: "در انتظار تسویه",
  pledged: "وثیقه‌شده",
  claimable: "قابل‌برداشت",
};

const btn = {
  primary: "bg-lapis text-white hover:bg-lapis-deep",
  ghost: "bg-lapis-soft text-lapis-deep hover:bg-line",
  danger: "bg-bad text-white",
};
const btnBase =
  "press inline-flex min-h-13 items-center justify-center gap-2 rounded-full px-6 py-2 text-[15px] font-semibold disabled:cursor-not-allowed disabled:opacity-35";

export function Button({
  variant = "primary",
  className = "",
  ...p
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof btn }) {
  return <button type="button" {...p} className={`${btnBase} ${btn[variant]} ${className}`} />;
}
export function LinkBtn({
  variant = "primary",
  className = "",
  ...p
}: React.ComponentProps<typeof Link> & { variant?: keyof typeof btn }) {
  return <Link {...p} className={`${btnBase} ${btn[variant]} ${className}`} />;
}

export function PageHead({
  title,
  sub,
  back,
  action,
}: {
  title: string;
  sub?: string;
  back?: string;
  action?: ReactNode;
}) {
  return (
    <header className="mb-7">
      {back && (
        <Link
          href={back}
          aria-label="بازگشت"
          className="press mb-3 -ms-2 grid size-11 place-items-center rounded-full text-ink hover:bg-lapis-soft"
        >
          <Ic.Back />
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-extrabold leading-tight">{title}</h1>
        {action}
      </div>
      {sub && <p className="mt-1.5 text-muted">{sub}</p>}
    </header>
  );
}

export function Section({
  title,
  action,
  children,
  className = "",
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`mb-8 ${className}`}>
      {title && (
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export const Sheet = ({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) => <div className={`rounded-3xl bg-sheet p-5 ${className}`}>{children}</div>;

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="mb-4 block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[13px] text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "min-h-13 w-full rounded-2xl border border-line bg-white px-4 text-[16px] text-ink placeholder:text-muted/60 focus:border-lapis";

export function AmountInput({
  value,
  onChange,
  unit = "ریال",
  decimals = 0,
  quick,
}: {
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  decimals?: number;
  quick?: { label: string; v: number }[];
}) {
  const n = parseAmount(value);
  return (
    <div className="py-2 text-center">
      <div className="flex items-baseline justify-center gap-2 border-b-2 border-line pb-2 focus-within:border-lapis">
        <input
          aria-label="مبلغ"
          className="w-full min-w-0 bg-transparent text-center text-[38px] font-extrabold text-ink outline-none placeholder:text-line"
          inputMode="decimal"
          value={value}
          placeholder="۰"
          onChange={(e) => {
            const raw = parseAmount(e.target.value);
            const trailing = /[.٫]\d*$/.test(e.target.value) && decimals > 0;
            onChange(!e.target.value ? "" : trailing ? e.target.value : fa(raw, decimals));
          }}
        />
        <span className="shrink-0 text-sm text-muted">{unit}</span>
      </div>
      <p className="mt-1.5 h-5 text-[13px] text-muted">
        {unit === "ریال" && n > 0 ? `معادل ${tomanHint(n)}` : ""}
      </p>
      {quick && (
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              className="press rounded-full bg-lapis-soft px-4 py-1.5 text-[13px] font-semibold text-lapis-deep"
              onClick={() => onChange(fa(q.v, decimals))}
            >
              {q.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function SourcePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { state } = useWallet();
  const [open, setOpen] = useState(false);
  const list = sourcesOf(state);
  const cur = list.find((h) => h.id === value);
  const name = (h: Holding) =>
    h.state === "claimable" ? "سود آماده" : state.pockets.find((p) => p.id === h.pocketId)?.name;
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press flex w-full items-center justify-between rounded-2xl bg-white px-4 py-3 text-start"
      >
        <span className="font-semibold">{cur ? name(cur) : "انتخاب کنید"}</span>
        <span className="text-sm text-muted">{cur ? rial(cur.amount) : ""}</span>
      </button>
    );
  return (
    <div className="stagger space-y-1">
      {list.map((h) => (
        <button
          key={h.id}
          type="button"
          onClick={() => {
            onChange(h.id);
            setOpen(false);
          }}
          className={`press flex w-full items-center justify-between rounded-2xl px-4 py-3 text-start ${h.id === value ? "bg-lapis text-white" : "bg-white"}`}
        >
          <span className="font-semibold">{name(h)}</span>
          <span className="text-sm">{rial(h.amount)}</span>
        </button>
      ))}
    </div>
  );
}

type Tone = "info" | "warn" | "bad" | "good";
const tones: Record<Tone, string> = {
  info: "bg-lapis-soft text-lapis-deep",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  good: "bg-good-soft text-good",
};
export function Banner({
  tone = "info",
  children,
  action,
}: {
  tone?: Tone;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      className={`mb-4 flex flex-wrap items-center justify-between gap-3 sheet-in rounded-2xl px-4 py-3 text-sm ${tones[tone]}`}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}
export const Pill = ({ tone = "info", children }: { tone?: Tone; children: ReactNode }) => (
  <span
    className={`inline-block whitespace-nowrap rounded-full px-2.5 text-[12.5px] font-semibold leading-6 ${tones[tone]}`}
  >
    {children}
  </span>
);

/** قالب ثابت خطا در سفر مشتری: پول کجاست، چه شده، قدم بعدی */
export function Blocker({ block, onBack }: { block: Block; onBack?: () => void }) {
  return (
    <div className="sheet-in rounded-3xl bg-sheet p-5" role="alert">
      <h2 className="mb-2 text-xl font-extrabold">{block.title}</h2>
      <dl className="text-[15px]">
        <div className="border-t border-line py-2.5">
          <dt className="text-sm text-muted">پول شما الان کجاست</dt>
          <dd className="font-medium">{block.where}</dd>
        </div>
        <div className="border-t border-line py-2.5">
          <dt className="text-sm text-muted">چه اتفاقی افتاده</dt>
          <dd className="font-medium">{block.what}</dd>
        </div>
        <div className="border-t border-line py-2.5">
          <dt className="text-sm text-muted">قدم بعدی</dt>
          <dd className="font-medium">{block.next}</dd>
        </div>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        {block.action && <LinkBtn href={safeHref(block.action.href)}>{block.action.label}</LinkBtn>}
        {onBack && (
          <Button variant="ghost" onClick={onBack}>
            تغییر اطلاعات
          </Button>
        )}
      </div>
    </div>
  );
}

export function Rows({ rows }: { rows: { k: string; v: ReactNode; strong?: boolean }[] }) {
  return (
    <dl>
      {rows.map((r, i) => (
        <div
          key={r.k}
          className={`flex items-baseline justify-between gap-4 py-2.5 ${i ? "border-t border-line" : ""}`}
        >
          <dt className="text-sm text-muted">{r.k}</dt>
          <dd className={`text-left ${r.strong ? "text-lg font-bold" : "font-medium"}`}>{r.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** پیش‌فاکتور: همه‌ی شرایط پیش از تأیید دیده می‌شود */
export function Invoice({
  title,
  rows,
  terms,
  confirm,
  onConfirm,
  onBack,
}: {
  title: string;
  rows: { k: string; v: ReactNode; strong?: boolean }[];
  terms?: string[];
  confirm: string;
  onConfirm: () => void;
  onBack: () => void;
}) {
  return (
    <Sheet className="sheet-in">
      <h2 className="mb-2 text-lg font-bold">{title}</h2>
      <Rows rows={rows} />
      {terms && terms.length > 0 && (
        <ul className="mt-3 rounded-2xl bg-white p-4 text-sm leading-7">
          {terms.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={onConfirm} className="flex-1">
          {confirm}
        </Button>
        <Button variant="ghost" onClick={onBack}>
          ویرایش
        </Button>
      </div>
    </Sheet>
  );
}

const TX_STATUS: Record<Tx["status"], { label: string; tone: Tone }> = {
  done: { label: "انجام شد", tone: "good" },
  pending: { label: "در انتظار تأیید", tone: "warn" },
  failed: { label: "ناموفق", tone: "bad" },
  returned: { label: "برگشت‌خورده", tone: "bad" },
};
export const TxPill = ({ s }: { s: Tx["status"] }) => (
  <Pill tone={TX_STATUS[s].tone}>{TX_STATUS[s].label}</Pill>
);

export const txAmount = (t: Tx) => {
  const a = asset(t.assetId);
  return `${t.sign > 0 ? "+" : t.sign < 0 ? "−" : ""}${fa(t.amount, a.decimals)} ${a.unit}`;
};

/** شمسه‌ای که کشیده می‌شود: نشان موفقیت */
export function Success({ tone = "good" }: { tone?: "good" | "wait" | "bad" }) {
  return (
    <svg
      className={`success success-${tone} mx-auto`}
      width="112"
      height="112"
      viewBox="0 0 40 40"
      aria-hidden
    >
      <rect className="draw" pathLength={1} x="8" y="8" width="24" height="24" rx="2" />
      <rect
        className="draw draw-2"
        pathLength={1}
        x="8"
        y="8"
        width="24"
        height="24"
        rx="2"
        transform="rotate(45 20 20)"
      />
      {tone === "good" && (
        <path className="draw draw-3" pathLength={1} d="m14 20.5 4.2 4.2 8-8.5" />
      )}
      {tone === "wait" && <path className="draw draw-3" pathLength={1} d="M20 13.5v7l4 2.5" />}
    </svg>
  );
}

export function Receipt({
  tx,
  heading,
  note,
  extra,
}: {
  tx: Tx;
  heading: string;
  note?: string;
  extra?: ReactNode;
}) {
  const router = useRouter();
  const [more, setMore] = useState(false);
  const a = asset(tx.assetId);
  return (
    <div className="pt-6 text-center">
      <Success tone={tx.status === "pending" ? "wait" : "good"} />
      <div className="stagger mt-4">
        <h2 className="text-2xl font-extrabold">{heading}</h2>
        <p className="mt-1 text-xl font-bold text-lapis">
          {fa(tx.amount, a.decimals)} {a.unit}
        </p>
        {note && <p className="mx-auto mt-2 max-w-sm text-muted">{note}</p>}
        {extra}
        <Button className="mt-6 w-full" onClick={() => router.push("/home")}>
          تمام
        </Button>
        <button
          type="button"
          className="mt-3 text-sm text-muted"
          aria-expanded={more}
          onClick={() => setMore(!more)}
        >
          {more ? "بستن جزئیات" : "جزئیات و شناسه‌ی پیگیری"}
        </button>
      </div>
      {more && (
        <Sheet className="sheet-in mt-3 text-start">
          <Rows
            rows={[
              ...(tx.fee ? [{ k: "کارمزد", v: rial(tx.fee) }] : []),
              ...(tx.net ? [{ k: "مبلغ خالص رسیده به طرح", v: rial(tx.net) }] : []),
              ...(tx.calc ? [{ k: "محاسبه", v: tx.calc }] : []),
              ...(tx.ruleNote ? [{ k: "شرط", v: tx.ruleNote }] : []),
              { k: "زمان", v: dateTime(tx.at) },
              { k: "شناسه‌ی پیگیری", v: <span dir="ltr">{tx.ref}</span> },
            ]}
          />
        </Sheet>
      )}
    </div>
  );
}

/** شمارش عدد از صفر: فقط یک بار و هنگام باز شدن */
export function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setV(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(target * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function StateBar({
  holdings,
  dark = false,
  height = 8,
}: {
  holdings: Holding[];
  dark?: boolean;
  height?: number;
}) {
  const by = new Map<BalanceState, number>();
  for (const h of holdings)
    by.set(h.state, (by.get(h.state) ?? 0) + h.amount * asset(h.assetId).priceRial);
  const sum = [...by.values()].reduce((a, b) => a + b, 0);
  if (!sum)
    return (
      <div style={{ height }} className={`rounded-full ${dark ? "bg-white/20" : "bg-line"}`} />
    );
  return (
    <div
      className={`flex gap-0.5 overflow-hidden rounded-full ${dark ? "bar-dark" : ""}`}
      style={{ height }}
      role="img"
      aria-label={[...by].map(([s, v]) => `${STATE_LABEL[s]}: ${rial(v)}`).join("، ")}
    >
      {[...by].map(([s, v]) => (
        <div
          key={s}
          className={`st st-${s}`}
          style={{ width: `${(v / sum) * 100}%`, minWidth: 5 }}
        />
      ))}
    </div>
  );
}

export function StateLegend({ holdings }: { holdings: Holding[] }) {
  const states = [...new Set(holdings.map((h) => h.state))];
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
      {states.map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <span className={`st st-${s} inline-block h-3 w-5 rounded-sm`} />
          {STATE_LABEL[s]}
        </li>
      ))}
    </ul>
  );
}

const TX_ICON: Record<
  Tx["type"],
  { i: React.ComponentType<React.SVGProps<SVGSVGElement>>; c: string }
> = {
  topup: { i: Ic.Plus, c: "#1c39bb" },
  withdraw: { i: Ic.Up, c: "#10247f" },
  invest: { i: Ic.Trend, c: "#4f2a8f" },
  donate: { i: Ic.Heart, c: "#a81e45" },
  waqf: { i: Ic.Heart, c: "#a81e45" },
  profit: { i: Ic.Coin, c: "#256b45" },
  move: { i: Ic.Swap, c: "#0a6f7a" },
  convert: { i: Ic.Convert, c: "#0a6f7a" },
  gold_buy: { i: Ic.Gold, c: "#8f5200" },
  gold_sell: { i: Ic.Gold, c: "#8f5200" },
  migration: { i: Ic.Convert, c: "#10247f" },
  refund: { i: Ic.Down, c: "#256b45" },
  qr: { i: Ic.Qr, c: "#1c39bb" },
  gift: { i: Ic.Gift, c: "#a81e45" },
};

/** مبلغ تراکنش از دید یک دارایی؛ برای طرف دیگر معامله علامت برعکس می‌شود */
export function txAmountFor(t: Tx, view?: string) {
  if (
    view &&
    t.rel &&
    t.relAmount !== undefined &&
    (t.rel === view || (view === "crypto" && asset(t.rel).kind === "crypto")) &&
    t.assetId !== view
  ) {
    const a = asset(t.rel);
    const sign = t.sign === 0 ? 1 : -t.sign;
    return { text: `${sign > 0 ? "+" : "−"}${fa(t.relAmount, a.decimals)} ${a.unit}`, sign };
  }
  return { text: txAmount(t), sign: t.sign };
}

export function TxRow({ t, view, tags }: { t: Tx; view?: string; tags?: string[] }) {
  const { i: I, c } = TX_ICON[t.type];
  const amt = txAmountFor(t, view);
  return (
    <Link
      href={`/activity/${t.id}`}
      className="press flex items-center justify-between gap-3 rounded-2xl px-1 py-2.5 hover:bg-sheet"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span
          className="grid size-11 shrink-0 place-items-center rounded-full"
          style={{ color: c, background: `${c}18` }}
        >
          <I />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{t.title}</span>
          <span className="block text-[13px] leading-5 text-muted">{dateTime(t.at)}</span>
          {tags && (
            <span className="mt-1 flex flex-wrap gap-1">
              {tags.map((x) => (
                <span
                  key={x}
                  className="rounded-full bg-lapis-soft px-2 text-[11px] leading-5 text-lapis-deep"
                >
                  #{x}
                </span>
              ))}
            </span>
          )}
        </span>
      </span>
      <span className="shrink-0 text-left">
        <span className={`block font-bold ${amt.sign > 0 ? "text-good" : ""}`} dir="rtl">
          {amt.text}
        </span>
        {t.status !== "done" && <TxPill s={t.status} />}
      </span>
    </Link>
  );
}

export function Empty({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="rounded-3xl bg-sheet p-8 text-center text-muted">
      <p className="mb-3">{title}</p>
      {action}
    </div>
  );
}

export const Page = ({ children, wide = false }: { children: ReactNode; wide?: boolean }) => (
  <main className={`mx-auto w-full px-5 py-6 md:py-10 ${wide ? "max-w-4xl" : "max-w-md"}`}>
    {children}
  </main>
);

/** خواندن پارامتر آدرس بدون نیاز به Suspense */
export function useQueryParam(name: string) {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => {
    setV(new URLSearchParams(window.location.search).get(name));
  }, [name]);
  return v;
}

/** منبع پیش‌فرض: اگر از پیشنهاد سود آمده باشد، موجودی قابل‌برداشت */
export function useDefaultSource() {
  const { state } = useWallet();
  const from = useQueryParam("from");
  const [id, setId] = useState("");
  useEffect(() => {
    const list = sourcesOf(state);
    const pick =
      from === "claimable"
        ? list.find((h) => h.state === "claimable")
        : [...list].sort((a, b) => b.amount - a.amount)[0];
    setId((cur) =>
      cur && list.some((h) => h.id === cur) && from !== "claimable" ? cur : (pick?.id ?? ""),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);
  return [id, setId] as const;
}
