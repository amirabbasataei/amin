"use client";
/**
 * لایه‌ی داده‌ی نسخه‌ی نمایشی: هسته‌ی امین را در مرورگر شبیه‌سازی می‌کند.
 * هر عملیات قبل از ثبت از check می‌گذرد و با کلید یکتا ثبت می‌شود تا تکراری نشود.
 * برای اتصال به بک‌اند، همین قرارداد WalletApi با فراخوانی HTTP جایگزین می‌شود.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ASSETS,
  CONVERT_FEE_PCT,
  LIMITS,
  MERCHANTS,
  PLANS,
  PROJECTS,
  WITHDRAW_FEE,
  asset,
  seedState,
} from "./seed";
import { date, faDigits, fa, rial } from "./format";
import type {
  Asset,
  BalanceState,
  Holding,
  KycLevel,
  MigrationStage,
  Scenario,
  Schedule,
  Tx,
  WalletState,
} from "./types";

const KEY = "kif-demo-state";

export const newKey = () =>
  `tx_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const newRef = () =>
  `KF-${faDigits(Math.floor(1e6 + Math.random() * 9e6)).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))}`;
const now = () => new Date().toISOString();

export const valueOf = (h: Holding) => h.amount * asset(h.assetId).priceRial;

export function totals(holdings: Holding[]) {
  let total = 0,
    withdrawable = 0,
    giving = 0;
  for (const h of holdings) {
    const a = asset(h.assetId);
    const v = valueOf(h);
    if (a.countsInTotal) total += v;
    else giving += v;
    if (a.kind === "rial" && (h.state === "free" || h.state === "claimable"))
      withdrawable += h.amount;
  }
  return { total, withdrawable, giving };
}

export const sourcesOf = (s: WalletState) =>
  s.holdings.filter(
    (h) =>
      h.assetId === "rial" &&
      (h.state === "free" || h.state === "claimable") &&
      h.amount > 0 &&
      !isPocketLocked(s, h.pocketId),
  );

export function isPocketLocked(s: WalletState, pocketId: string) {
  const u = s.pockets.find((p) => p.id === pocketId)?.lockedUntil;
  return !!u && new Date(u).getTime() > Date.now();
}

/** مبلغی که با گرد کردن به جیب مقصد می‌رود */
export function roundUpOf(s: WalletState, paid: number) {
  if (!s.roundUp.on || !s.pockets.some((p) => p.id === s.roundUp.pocketId)) return 0;
  const rest = paid % s.roundUp.step;
  return rest ? s.roundUp.step - rest : 0;
}

export const isReadOnly = (m: MigrationStage) => m !== "done";

export interface Block {
  ok: false;
  kind: "kyc" | "rule" | "limit" | "bank" | "frozen" | "readonly" | "funds" | "down";
  title: string;
  where: string;
  what: string;
  next: string;
  action?: { label: string; href: string };
}
export type Check = { ok: true } | Block;

interface CheckInput {
  op: "topup" | "withdraw" | "move" | "convert" | "gold" | "invest" | "give" | "pay" | "gift";
  amountRial?: number;
  asset?: Asset;
  holding?: Holding;
  bankId?: string;
  available?: number;
}

/** موتور قوانین: پیش از ثبت هر عملیات. متن‌ها همان قالب سه‌گانه‌ی سفر مشتری است. */
export function check(s: WalletState, i: CheckInput): Check {
  const a = i.asset ?? (i.holding ? asset(i.holding.assetId) : asset("rial"));
  const amt = i.amountRial ?? 0;
  const where = "موجودی شما بدون تغییر در حساب شماست.";

  if (s.migration === "moving")
    return {
      ok: false,
      kind: "readonly",
      title: "انتقال گروه شما در جریان است",
      where: "دارایی شما در حال انتقال و مغایرت‌گیری است و چیزی از آن کم نمی‌شود.",
      what: "در این بازه عملیات مالی موقتاً بسته است.",
      next: "پس از پایان انتقال، گزارش مقایسه را می‌بینید.",
      action: { label: "دیدن وضعیت انتقال", href: "/migration" },
    };
  if (isReadOnly(s.migration))
    return {
      ok: false,
      kind: "readonly",
      title: "حساب شما هنوز منتقل نشده",
      where: "موجودی شما فعلاً در حساب قبلی‌تان است.",
      what: "امین تا زمان انتقال گروه شما فقط موجودی را نمایش می‌دهد.",
      next: "تا آن زمان از حساب قبلی استفاده کنید.",
      action: { label: "زمان انتقال من", href: "/migration" },
    };
  if ((i.op === "invest" && s.scenario.amianDown) || (i.op === "give" && s.scenario.qatrehDown))
    return {
      ok: false,
      kind: "down",
      title: `${i.op === "invest" ? "سرمایه‌گذاری" : "کمک و وقف"} موقتاً در دسترس نیست`,
      where,
      what: "این بخش موقتاً پاسخ نمی‌دهد؛ بقیه‌ی امین عادی کار می‌کند.",
      next: "کمی بعد دوباره امتحان کنید.",
    };
  if (s.scenario.frozen && i.op !== "topup")
    return {
      ok: false,
      kind: "frozen",
      title: "این مبلغ موقتاً مسدود است",
      where: "موجودی شما در کیف اصلی باقی است و کم نشده.",
      what: "برای این موجودی یک بررسی باز است.",
      next: "با پشتیبانی تماس بگیرید: ۰۲۱-۹۱۰۰۰۰۰۰",
      action: { label: "ثبت درخواست پیگیری", href: "/activity" },
    };
  if (i.holding?.state === "blocked")
    return {
      ok: false,
      kind: "frozen",
      title: "این مبلغ موقتاً مسدود است",
      where: "موجودی در همین جیب باقی است.",
      what: "برای این موجودی یک بررسی باز است.",
      next: "با پشتیبانی تماس بگیرید: ۰۲۱-۹۱۰۰۰۰۰۰",
    };
  if (i.holding && isPocketLocked(s, i.holding.pocketId)) {
    const until = s.pockets.find((p) => p.id === i.holding!.pocketId)!.lockedUntil!;
    return {
      ok: false,
      kind: "rule",
      title: "این جیب قفل است",
      where: "پول شما امن در همین جیب است.",
      what: `این جیب را خودتان تا ${date(until)} قفل کرده‌اید.`,
      next: "بعد از این تاریخ آزاد می‌شود. واریز به جیب همچنان ممکن است.",
    };
  }
  if (s.kyc < a.rules.minKyc)
    return {
      ok: false,
      kind: "kyc",
      title: `این عملیات به سطح «${LIMITS[a.rules.minKyc].label}» نیاز دارد`,
      where,
      what: `سطح فعلی شما «${LIMITS[s.kyc].label}» است.`,
      next: `${LIMITS[a.rules.minKyc].needs}؛ ${LIMITS[a.rules.minKyc].eta}.`,
      action: { label: "تکمیل احراز هویت", href: "/verify" },
    };

  const lim = LIMITS[s.kyc];
  if (i.op === "withdraw") {
    if (i.bankId) {
      const b = s.banks.find((x) => x.id === i.bankId);
      if (b && !b.verified)
        return {
          ok: false,
          kind: "bank",
          title: "این حساب بانکی هنوز تأیید نشده",
          where,
          what: "برداشت فقط به حساب تأییدشده به نام خودتان ممکن است.",
          next: "حساب را تأیید کنید؛ معمولاً چند ثانیه طول می‌کشد.",
          action: { label: "تأیید حساب", href: "/settings" },
        };
    }
    const left = lim.withdraw - s.usedToday.withdraw;
    if (amt > left)
      return {
        ok: false,
        kind: "limit",
        title: "سقف برداشت امروز پر می‌شود",
        where,
        what: `از سقف برداشت امروز ${rial(left)} مانده است.`,
        next:
          s.kyc < 3
            ? "مبلغ را کم کنید یا با تکمیل احراز، سقف را بالا ببرید."
            : "مبلغ را کم کنید یا فردا ادامه دهید.",
        action: s.kyc < 3 ? { label: "افزایش سقف", href: "/verify" } : undefined,
      };
  } else if (i.op !== "move") {
    const left = lim.tx - s.usedToday.tx;
    if (amt > left)
      return {
        ok: false,
        kind: "limit",
        title: "سقف تراکنش امروز پر می‌شود",
        where,
        what: `از سقف تراکنش امروز ${rial(left)} مانده است.`,
        next:
          s.kyc < 3
            ? "مبلغ را کم کنید یا با تکمیل احراز، سقف را بالا ببرید."
            : "مبلغ را کم کنید یا فردا ادامه دهید.",
        action: s.kyc < 3 ? { label: "افزایش سقف", href: "/verify" } : undefined,
      };
  }

  if (i.op === "move" && i.holding) {
    if (!a.rules.transferable)
      return {
        ok: false,
        kind: "rule",
        title: "این دارایی جابه‌جا نمی‌شود",
        where,
        what: a.rules.noWithdrawReason ?? "قانون این دارایی اجازه‌ی جابه‌جایی نمی‌دهد.",
        next: "این دارایی در جیب کریمان می‌ماند و گزارش اثرش را همان‌جا می‌بینید.",
      };
    if (i.holding.state === "pending" || i.holding.state === "pledged")
      return {
        ok: false,
        kind: "rule",
        title: "این موجودی فعلاً جابه‌جا نمی‌شود",
        where,
        what: "موجودی در انتظار تسویه یا وثیقه‌شده قابل جابه‌جایی نیست.",
        next: "پس از آزاد شدن دوباره امتحان کنید.",
      };
  }
  if (i.available !== undefined && amt > i.available)
    return {
      ok: false,
      kind: "funds",
      title: "موجودی این جیب کافی نیست",
      where,
      what: `موجودی قابل‌استفاده ${rial(i.available)} است.`,
      next: "مبلغ را کم کنید یا حساب را شارژ کنید.",
      action: { label: "شارژ حساب", href: "/topup" },
    };
  return { ok: true };
}

export type Result = { ok: true; tx: Tx } | { ok: false; message: string };

function credit(
  list: Holding[],
  pocketId: string,
  assetId: string,
  state: BalanceState,
  amount: number,
  unlockAt?: string,
  note?: string,
): Holding[] {
  const ex = list.find(
    (h) =>
      h.pocketId === pocketId &&
      h.assetId === assetId &&
      h.state === state &&
      h.unlockAt === unlockAt,
  );
  if (ex) return list.map((h) => (h === ex ? { ...h, amount: h.amount + amount } : h));
  return [
    ...list,
    {
      id: `h_${Math.random().toString(36).slice(2, 9)}`,
      pocketId,
      assetId,
      state,
      amount,
      unlockAt,
      note,
    },
  ];
}
function roundInto(s: WalletState, hs: Holding[], holdingId: string, paid: number) {
  const diff = roundUpOf(s, paid);
  const h = hs.find((x) => x.id === holdingId);
  if (!diff || !h || h.amount < diff || h.pocketId === s.roundUp.pocketId)
    return { holdings: hs, note: undefined };
  const to = s.pockets.find((p) => p.id === s.roundUp.pocketId)!;
  return {
    holdings: credit(debit(hs, holdingId, diff), to.id, "rial", "free", diff),
    note: `${rial(diff)} گرد شد و به ${to.name} رفت`,
  };
}

function debit(list: Holding[], holdingId: string, amount: number): Holding[] {
  return list
    .map((h) => (h.id === holdingId ? { ...h, amount: h.amount - amount } : h))
    .filter((h) => h.amount > 1e-9);
}

export interface WalletApi {
  state: WalletState;
  ready: boolean;
  signIn: (viaAmian?: boolean) => void;
  signOut: () => void;
  reset: () => void;
  topup: (key: string, amount: number) => Result;
  withdraw: (key: string, holdingId: string, amount: number, bankId: string) => Result;
  move: (key: string, holdingId: string, toPocketId: string, amount: number) => Result;
  convert: (
    key: string,
    holdingId: string,
    toAssetId: string,
    amount: number,
    toPocketId?: string,
  ) => Result;
  goldBuy: (key: string, holdingId: string, rialAmount: number) => Result;
  goldSell: (key: string, grams: number) => Result;
  invest: (key: string, projectId: string, rialAmount: number, holdingId: string) => Result;
  give: (
    key: string,
    planId: string,
    kind: "donate" | "waqf",
    rialAmount: number,
    holdingId: string,
  ) => Result;
  createPocket: (
    name: string,
    goal?: number,
    color?: string,
    icon?: string,
    lockedUntil?: string,
  ) => void;
  settlePending: () => void;
  setKyc: (k: KycLevel) => void;
  verifyBank: (id: string) => void;
  addBank: (bank: string, iban: string) => void;
  setScenario: (p: Partial<Scenario>) => void;
  setMigration: (m: MigrationStage) => void;
  markRead: () => void;
  decide: (id: string, ok: boolean) => void;
  setRoundUp: (p: Partial<WalletState["roundUp"]>) => void;
  setSplit: (p: WalletState["split"]) => void;
  splitNow: (key: string, holdingId: string) => Result;
  addSchedule: (x: Omit<Schedule, "id" | "paused">) => void;
  toggleSchedule: (id: string) => void;
  removeSchedule: (id: string) => void;
  runSchedule: (id: string) => Result;
  lockPocket: (id: string, until: string) => void;
  payQr: (key: string, merchantId: string, amount: number, holdingId: string) => Result;
  sendGift: (
    key: string,
    g: {
      amount: number;
      assetId: string;
      to: string;
      message: string;
      color: string;
      holdingId: string;
    },
  ) => Result;
  redeemGift: (code: string) => Result;
  setPasskey: (id: string | null) => void;
  addDispute: (subject: string) => void;
}

const Ctx = createContext<WalletApi | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WalletState>(seedState);
  const [ready, setReady] = useState(false);
  const ref = useRef(state);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as WalletState;
        if (parsed.version === seedState().version) {
          ref.current = parsed;
          setState(parsed);
        }
      }
    } catch {
      /* حافظه‌ی مرورگر در دسترس نیست؛ با داده‌ی اولیه ادامه می‌دهیم */
    }
    setReady(true);
  }, []);

  const commit = useCallback((next: WalletState) => {
    ref.current = next;
    setState(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* نادیده */
    }
  }, []);

  const api = useMemo<Omit<WalletApi, "state" | "ready">>(() => {
    /** ثبت اتمی با کلید یکتا: کلید تکراری، همان تراکنش قبلی را برمی‌گرداند */
    const post = (
      key: string,
      build: (s: WalletState) => {
        holdings: Holding[];
        tx: Omit<Tx, "id" | "ref" | "at">;
        used?: Partial<WalletState["usedToday"]>;
        notice?: string;
        extra?: Partial<WalletState>;
      },
    ): Result => {
      const s = ref.current;
      if (s.usedKeys.includes(key)) {
        const prev = s.txs.find((t) => t.id === key);
        if (prev) return { ok: true, tx: prev };
      }
      const r = build(s);
      const tx: Tx = { ...r.tx, id: key, ref: newRef(), at: now() };
      commit({
        ...s,
        ...r.extra,
        holdings: r.holdings,
        txs: [tx, ...s.txs],
        usedKeys: [...s.usedKeys, key],
        usedToday: {
          tx: s.usedToday.tx + (r.used?.tx ?? 0),
          withdraw: s.usedToday.withdraw + (r.used?.withdraw ?? 0),
        },
        notices: r.notice
          ? [
              {
                id: key,
                title: r.notice,
                body: tx.title,
                at: tx.at,
                read: false,
                href: `/activity/${key}`,
              },
              ...s.notices,
            ]
          : s.notices,
      });
      return { ok: true, tx };
    };
    const hold = (s: WalletState, id: string) => s.holdings.find((h) => h.id === id)!;
    const pName = (s: WalletState, id: string) => s.pockets.find((p) => p.id === id)?.name ?? "";

    return {
      signIn: (viaAmian) =>
        commit({
          ...ref.current,
          signedIn: true,
          migration: viaAmian ? "linked" : ref.current.migration,
        }),
      signOut: () => commit({ ...ref.current, signedIn: false }),
      reset: () => commit({ ...seedState(), signedIn: true }),
      topup: (key, amount) =>
        post(key, (s) => {
          const g = s.scenario.gateway;
          let note: string | undefined;
          let base = s.holdings;
          let rest = amount;
          if (g === "ok" && s.split.on) {
            const names: string[] = [];
            for (const part of s.split.parts) {
              const v = Math.floor((amount * part.pct) / 100);
              if (v > 0 && s.pockets.some((p) => p.id === part.pocketId)) {
                base = credit(base, part.pocketId, "rial", "free", v);
                rest -= v;
                names.push(`${fa(part.pct)}٪ به ${pName(s, part.pocketId)}`);
              }
            }
            if (names.length) note = `تقسیم شد: ${names.join("، ")}`;
          }
          const holdings =
            g === "ok"
              ? credit(base, "main", "rial", "free", rest)
              : g === "pending"
                ? credit(
                    s.holdings,
                    "main",
                    "rial",
                    "pending",
                    amount,
                    undefined,
                    "شارژ درگاه، منتظر تأیید بانک",
                  )
                : s.holdings;
          return {
            holdings,
            used: { tx: g === "fail" ? 0 : amount },
            tx: {
              type: "topup",
              title: "شارژ با درگاه",
              sign: 1,
              amount,
              assetId: "rial",
              fee: 0,
              status: g === "ok" ? "done" : g === "pending" ? "pending" : "failed",
              product: "kif",
              pocketName: "کیف اصلی",
              calc: note,
            },
          };
        }),
      withdraw: (key, holdingId, amount, bankId) =>
        post(key, (s) => {
          const h = hold(s, holdingId);
          const b = s.banks.find((x) => x.id === bankId)!;
          const bounced = s.scenario.bounceWithdraw;
          return {
            holdings: bounced ? s.holdings : debit(s.holdings, holdingId, amount + WITHDRAW_FEE),
            used: { withdraw: bounced ? 0 : amount },
            notice: bounced ? "برداشت ناموفق؛ مبلغ به حساب شما برگشت" : undefined,
            tx: {
              type: "withdraw",
              title: `برداشت به ${b.bank}`,
              detail: bounced ? "برداشت ناموفق؛ مبلغ به حساب شما برگشت" : undefined,
              sign: -1,
              amount,
              assetId: "rial",
              fee: bounced ? 0 : WITHDRAW_FEE,
              status: bounced ? "returned" : "pending",
              product: "kif",
              pocketName: pName(s, h.pocketId),
            },
          };
        }),
      move: (key, holdingId, toPocketId, amount) =>
        post(key, (s) => {
          const h = hold(s, holdingId);
          const a = asset(h.assetId);
          return {
            holdings: credit(
              debit(s.holdings, holdingId, amount),
              toPocketId,
              h.assetId,
              h.state,
              amount,
              h.unlockAt,
              h.note,
            ),
            tx: {
              type: "move",
              title: `جابه‌جایی به ${pName(s, toPocketId)}`,
              detail: `از ${pName(s, h.pocketId)}`,
              sign: 0,
              amount,
              assetId: a.id,
              fee: 0,
              status: "done",
              product: "kif",
              pocketName: pName(s, toPocketId),
              pockets: [pName(s, h.pocketId), pName(s, toPocketId)],
              ruleNote: h.state === "locked" ? "وضعیت قفل همراه دارایی منتقل شد" : undefined,
            },
          };
        }),
      convert: (key, holdingId, toAssetId, amount, toPocketId) =>
        post(key, (s) => {
          const h = hold(s, holdingId);
          const dest = toPocketId ?? h.pocketId;
          const from = asset(h.assetId),
            to = asset(toAssetId);
          const gross = amount * from.priceRial;
          const fee = Math.round((gross * CONVERT_FEE_PCT) / 100);
          const got = (gross - fee) / to.priceRial;
          const title =
            from.kind === "rial"
              ? `خرید ${to.short}`
              : to.kind === "rial"
                ? `فروش ${from.short}`
                : `تبدیل ${from.short} به ${to.short}`;
          return {
            used: { tx: gross },
            holdings: credit(debit(s.holdings, holdingId, amount), dest, toAssetId, "free", got),
            tx: {
              type: "convert",
              title,
              sign: -1,
              amount,
              assetId: from.id,
              fee,
              status: "done",
              product: from.product,
              pocketName: pName(s, dest),
              pockets: [...new Set([pName(s, h.pocketId), pName(s, dest)])],
              rel: to.id,
              relAmount: got,
              calc: `دریافتی: ${fa(got, to.decimals)} ${to.unit}`,
            },
          };
        }),
      goldBuy: (key, holdingId, r) =>
        post(key, (s) => {
          const g = asset("gold");
          const fee = Math.round((r * g.rules.feePct) / 100);
          const grams = r / g.priceRial;
          const rd = roundInto(
            s,
            credit(debit(s.holdings, holdingId, r + fee), "main", "gold", "free", grams),
            holdingId,
            r + fee,
          );
          return {
            used: { tx: r },
            holdings: rd.holdings,
            tx: {
              calc: rd.note,
              type: "gold_buy",
              title: `خرید ${fa(grams, 3)} گرم طلا`,
              rel: "gold",
              relAmount: grams,
              sign: -1,
              amount: r,
              assetId: "rial",
              fee,
              status: "done",
              product: "gold",
              pocketName: "کیف اصلی",
            },
          };
        }),
      goldSell: (key, grams) =>
        post(key, (s) => {
          const g = asset("gold");
          const h = s.holdings.find((x) => x.assetId === "gold" && x.state === "free")!;
          const gross = grams * g.priceRial;
          const fee = Math.round((gross * g.rules.feePct) / 100);
          return {
            used: { tx: gross },
            holdings: credit(
              debit(s.holdings, h.id, grams),
              "main",
              "rial",
              "free",
              gross - fee,
              undefined,
              "حاصل فروش طلا",
            ),
            tx: {
              type: "gold_sell",
              title: `فروش ${fa(grams, 3)} گرم طلا`,
              rel: "gold",
              relAmount: grams,
              sign: 1,
              amount: gross - fee,
              assetId: "rial",
              fee,
              status: "done",
              product: "gold",
              pocketName: "کیف اصلی",
            },
          };
        }),
      invest: (key, pid, r, holdingId) =>
        post(key, (s) => {
          const p = PROJECTS.find((x) => x.id === pid)!;
          const a = asset(p.assetId);
          const fee = Math.round((r * a.rules.feePct) / 100);
          const unlock = new Date(Date.now() + a.rules.lockDays * 864e5).toISOString();
          const rd = roundInto(
            s,
            credit(
              debit(s.holdings, holdingId, r + fee),
              "amian",
              a.id,
              "locked",
              r / a.priceRial,
              unlock,
              `دوره‌ی قفل ${p.name}`,
            ),
            holdingId,
            r + fee,
          );
          return {
            used: { tx: r },
            holdings: rd.holdings,
            tx: {
              calc: rd.note,
              type: "invest",
              title: `سرمایه‌گذاری در ${p.name}`,
              sign: -1,
              amount: r,
              assetId: "rial",
              fee,
              status: "done",
              product: "amian",
              pocketName: "جمع‌سپاری امیان",
              ruleNote: `دوره‌ی قفل: ${fa(a.rules.lockDays)} روز`,
            },
          };
        }),
      give: (key, planId, kind, r, holdingId) =>
        post(key, (s) => {
          const p = PLANS.find((x) => x.id === planId)!;
          const a = asset(kind === "waqf" ? "qtr-waqf" : "qtr-charity");
          const fee = Math.round((r * a.rules.feePct) / 100);
          return {
            used: { tx: r },
            holdings: credit(
              debit(s.holdings, holdingId, r),
              "qatreh",
              a.id,
              "free",
              r / a.priceRial,
            ),
            tx: {
              type: kind,
              title: `${kind === "waqf" ? "وقف" : "کمک"} برای ${p.name}`,
              sign: -1,
              amount: r,
              assetId: "rial",
              fee,
              net: r - fee,
              status: "done",
              product: "qatreh",
              pocketName: "کریمان",
            },
          };
        }),
      setRoundUp: (p) => commit({ ...ref.current, roundUp: { ...ref.current.roundUp, ...p } }),
      setSplit: (split) => commit({ ...ref.current, split }),
      splitNow: (key, holdingId) =>
        post(key, (s) => {
          const h = hold(s, holdingId);
          let base = debit(s.holdings, holdingId, h.amount);
          let rest = h.amount;
          for (const part of s.split.parts) {
            const v = Math.floor((h.amount * part.pct) / 100);
            if (v > 0) {
              base = credit(base, part.pocketId, "rial", "free", v);
              rest -= v;
            }
          }
          base = credit(base, "main", "rial", "free", rest);
          return {
            holdings: base,
            tx: {
              type: "move",
              title: "تقسیم سود بین جیب‌ها",
              sign: 0,
              amount: h.amount,
              assetId: "rial",
              fee: 0,
              status: "done",
              product: "kif",
              pocketName: "کیف اصلی",
            },
          };
        }),
      addSchedule: (x) =>
        commit({
          ...ref.current,
          schedules: [...ref.current.schedules, { ...x, id: newKey(), paused: false }],
        }),
      toggleSchedule: (id) =>
        commit({
          ...ref.current,
          schedules: ref.current.schedules.map((x) =>
            x.id === id ? { ...x, paused: !x.paused } : x,
          ),
        }),
      removeSchedule: (id) =>
        commit({ ...ref.current, schedules: ref.current.schedules.filter((x) => x.id !== id) }),
      runSchedule: (id) => {
        const s = ref.current;
        const sch = s.schedules.find((x) => x.id === id)!;
        const src = [...sourcesOf(s)]
          .filter((h) => h.pocketId !== sch.pocketId)
          .sort((a, b) => b.amount - a.amount)[0];
        if (!src || src.amount < sch.amount) {
          commit({
            ...s,
            notices: [
              {
                id: newKey(),
                title: "پرداخت خودکار انجام نشد",
                body: `موجودی برای «${sch.title}» کافی نبود.`,
                at: now(),
                read: false,
                href: "/topup",
              },
              ...s.notices,
            ],
          });
          return { ok: false, message: "موجودی کافی نیست." };
        }
        const days = sch.every === "week" ? 7 : 30;
        const key = newKey();
        return post(key, (st) => {
          const schedules = st.schedules.map((x) =>
            x.id === id
              ? { ...x, next: new Date(new Date(x.next).getTime() + days * 864e5).toISOString() }
              : x,
          );
          if (sch.kind === "pocket")
            return {
              extra: { schedules },
              holdings: credit(
                debit(st.holdings, src.id, sch.amount),
                sch.pocketId!,
                "rial",
                "free",
                sch.amount,
              ),
              tx: {
                type: "move",
                title: sch.title,
                sign: 0,
                amount: sch.amount,
                assetId: "rial",
                fee: 0,
                status: "done",
                product: "kif",
                pocketName: pName(st, sch.pocketId!),
              },
            };
          const a = asset("qtr-charity");
          const fee = Math.round((sch.amount * a.rules.feePct) / 100);
          return {
            extra: { schedules },
            used: { tx: sch.amount },
            holdings: credit(
              debit(st.holdings, src.id, sch.amount),
              "qatreh",
              a.id,
              "free",
              sch.amount / a.priceRial,
            ),
            tx: {
              type: "donate",
              title: sch.title,
              sign: -1,
              amount: sch.amount,
              assetId: "rial",
              fee,
              net: sch.amount - fee,
              status: "done",
              product: "qatreh",
              pocketName: "کریمان",
            },
          };
        });
      },
      lockPocket: (id, until) =>
        commit({
          ...ref.current,
          pockets: ref.current.pockets.map((p) => (p.id === id ? { ...p, lockedUntil: until } : p)),
        }),
      payQr: (key, mid, amount, holdingId) =>
        post(key, (s) => {
          const m = MERCHANTS.find((x) => x.id === mid)!;
          const rd = roundInto(s, debit(s.holdings, holdingId, amount), holdingId, amount);
          return {
            used: { tx: amount },
            holdings: rd.holdings,
            tx: {
              type: "qr",
              title: `پرداخت به ${m.name}`,
              sign: -1,
              amount,
              assetId: "rial",
              fee: 0,
              status: "done",
              product: "kif",
              pocketName: pName(s, hold(s, holdingId).pocketId),
              calc: rd.note,
            },
          };
        }),
      sendGift: (key, g) =>
        post(key, (s) => {
          const a = asset(g.assetId);
          const code = `AMN-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
          return {
            used: { tx: g.amount * a.priceRial },
            extra: {
              gifts: [
                {
                  id: key,
                  code,
                  amount: g.amount,
                  assetId: g.assetId,
                  to: g.to,
                  message: g.message,
                  color: g.color,
                  redeemed: false,
                  at: now(),
                },
                ...s.gifts,
              ],
            },
            holdings: debit(s.holdings, g.holdingId, g.amount),
            tx: {
              type: "gift",
              title: `کارت هدیه برای ${g.to}`,
              sign: -1,
              amount: g.amount,
              assetId: g.assetId,
              fee: 0,
              status: "done",
              product: "kif",
              pocketName: pName(s, hold(s, g.holdingId).pocketId),
            },
          };
        }),
      redeemGift: (raw) => {
        const s = ref.current;
        const code = raw.trim().toUpperCase();
        const g = s.gifts.find((x) => x.code === code);
        if (!g) return { ok: false, message: "این کد پیدا نشد. کد را دوباره بررسی کنید." };
        if (g.redeemed) return { ok: false, message: "این کارت هدیه قبلاً استفاده شده است." };
        const key = newKey();
        return post(key, (st) => ({
          extra: { gifts: st.gifts.map((x) => (x.code === code ? { ...x, redeemed: true } : x)) },
          holdings: credit(st.holdings, "main", g.assetId, "free", g.amount),
          tx: {
            type: "gift",
            title: "دریافت کارت هدیه",
            sign: 1,
            amount: g.amount,
            assetId: g.assetId,
            fee: 0,
            status: "done",
            product: "kif",
            pocketName: "کیف اصلی",
          },
        }));
      },
      setPasskey: (passkeyId) => commit({ ...ref.current, passkeyId }),
      createPocket: (name, goal, color = "firoozeh", icon = "gift", lockedUntil) =>
        commit({
          ...ref.current,
          pockets: [
            ...ref.current.pockets,
            {
              id: `g_${Date.now().toString(36)}`,
              name,
              type: "goal",
              product: "kif",
              goalRial: goal,
              color,
              icon,
              lockedUntil,
              chainAddresses: [],
            },
          ],
        }),
      settlePending: () => {
        const s = ref.current;
        let holdings = s.holdings;
        for (const h of s.holdings.filter((x) => x.state === "pending" && x.assetId === "rial"))
          holdings = credit(debit(holdings, h.id, h.amount), h.pocketId, "rial", "free", h.amount);
        commit({
          ...s,
          holdings,
          txs: s.txs.map((t) =>
            t.type === "topup" && t.status === "pending" ? { ...t, status: "done" } : t,
          ),
        });
      },
      setKyc: (kyc) => commit({ ...ref.current, kyc }),
      verifyBank: (id) =>
        commit({
          ...ref.current,
          banks: ref.current.banks.map((b) => (b.id === id ? { ...b, verified: true } : b)),
        }),
      addBank: (bank, iban) =>
        commit({
          ...ref.current,
          banks: [
            ...ref.current.banks,
            {
              id: `b_${Date.now().toString(36)}`,
              bank,
              iban,
              owner: ref.current.userName,
              verified: false,
            },
          ],
        }),
      setScenario: (p) => {
        const s = ref.current;
        let holdings = s.holdings;
        if (p.frozen !== undefined && p.frozen !== s.scenario.frozen) {
          holdings = holdings.map((h) =>
            h.pocketId === "main" &&
            h.assetId === "rial" &&
            h.state === (p.frozen ? "free" : "blocked")
              ? { ...h, state: p.frozen ? "blocked" : "free" }
              : h,
          );
        }
        commit({ ...s, holdings, scenario: { ...s.scenario, ...p } });
      },
      setMigration: (migration) => commit({ ...ref.current, migration }),
      markRead: () =>
        commit({ ...ref.current, notices: ref.current.notices.map((n) => ({ ...n, read: true })) }),
      decide: (id, ok) =>
        commit({
          ...ref.current,
          approvals: ref.current.approvals.map((a) =>
            a.id === id ? { ...a, status: ok ? "approved" : "rejected", checker: "شما" } : a,
          ),
        }),
      addDispute: (subject) =>
        commit({
          ...ref.current,
          disputes: [
            { id: newKey(), subject, at: now(), status: "در حال بررسی" },
            ...ref.current.disputes,
          ],
        }),
    };
  }, [commit]);

  const value = useMemo(() => ({ ...api, state, ready }), [api, state, ready]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet must be used inside WalletProvider");
  return v;
}

export { ASSETS };
