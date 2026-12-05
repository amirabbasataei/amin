"use client";
/**
 * Temporary in-memory stand-in for the operations that are not on the API yet (DEVELOPMENT_PLAN.md
 * Phase 12). Reading the customer's own wallet, pockets, activity, identity and banks is the API's job; only
 * the screens listed in `features/shell/sample-data.ts` still use this, with sample data, and say so.
 * Nothing is stored in the browser: a reload starts again from the sample. Each phase that connects a screen
 * deletes its methods here, and Phase 29 deletes the file.
 *
 * @deprecated temp
 */
import {
  createContext,
  useCallback,
  useContext,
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
import { faDigits, fa, rial } from "./format";
import { newIdempotencyKey } from "./idempotency";
import type { Problem } from "./problem";
import type {
  Asset,
  BalanceState,
  Holding,
  MigrationStage,
  Schedule,
  Tx,
  WalletState,
} from "./types";

const newRef = () =>
  `KF-${faDigits(Math.floor(1e6 + Math.random() * 9e6)).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))}`;
const now = () => new Date().toISOString();

export const valueOf = (h: Holding) => h.amount * asset(h.assetId).priceRial;

export const sourcesOf = (s: WalletState) =>
  s.holdings.filter(
    (h) =>
      h.assetId === "rial" &&
      (h.state === "free" || h.state === "claimable") &&
      h.amount > 0 &&
      !isPocketLocked(s, h.pocketId),
  );

/** Until when the pocket is locked, or undefined when it is open. */
export function lockedUntilOf(s: WalletState, pocketId: string): string | undefined {
  const u = s.pockets.find((p) => p.id === pocketId)?.lockedUntil;
  return u && new Date(u).getTime() > Date.now() ? u : undefined;
}

export const isPocketLocked = (s: WalletState, pocketId: string) =>
  lockedUntilOf(s, pocketId) !== undefined;

/** مبلغی که با گرد کردن به جیب مقصد می‌رود */
export function roundUpOf(s: WalletState, paid: number) {
  if (!s.roundUp.on || !s.pockets.some((p) => p.id === s.roundUp.pocketId)) return 0;
  const rest = paid % s.roundUp.step;
  return rest ? s.roundUp.step - rest : 0;
}

export const isReadOnly = (m: MigrationStage) => m !== "done";

export type Check = { ok: true } | { ok: false; problem: Problem };
const refuse = (problem: Problem): Check => ({ ok: false, problem });
export const problemOf = (c: Check): Problem | null => (c.ok ? null : c.problem);

interface CheckInput {
  op:
    | "topup"
    | "withdraw"
    | "move"
    | "convert"
    | "trade"
    | "gold"
    | "invest"
    | "give"
    | "pay"
    | "gift";
  amountRial?: number;
  asset?: Asset;
  holding?: Holding;
  bankId?: string;
  available?: number;
}

/**
 * موتور قوانین: پیش از ثبت هر عملیات. فقط کد خطا و پارامتر برمی‌گرداند؛
 * متن فارسی در features/operations/problem-messages.ts است.
 */
export function check(s: WalletState, i: CheckInput): Check {
  const a = i.asset ?? (i.holding ? asset(i.holding.assetId) : asset("rial"));
  const amt = i.amountRial ?? 0;

  if (s.migration === "moving")
    return refuse({ code: "ACCOUNT_READ_ONLY", params: { stage: "moving" } });
  if (isReadOnly(s.migration))
    return refuse({ code: "ACCOUNT_READ_ONLY", params: { stage: "unmoved" } });
  if (i.holding?.state === "blocked") return refuse({ code: "FUNDS_FROZEN" });
  const lockedUntil = i.holding ? lockedUntilOf(s, i.holding.pocketId) : undefined;
  if (lockedUntil) return refuse({ code: "POCKET_LOCKED", params: { until: lockedUntil } });
  if (s.kyc < a.rules.minKyc)
    return refuse({ code: "KYC_REQUIRED", params: { required: a.rules.minKyc, current: s.kyc } });

  const lim = LIMITS[s.kyc];
  if (i.op === "withdraw") {
    if (i.bankId) {
      const b = s.banks.find((x) => x.id === i.bankId);
      if (b && !b.verified) return refuse({ code: "BANK_UNVERIFIED" });
    }
    const left = lim.withdraw - s.usedToday.withdraw;
    if (amt > left)
      return refuse({ code: "DAILY_LIMIT", params: { scope: "withdraw", left, kyc: s.kyc } });
  } else if (i.op !== "move") {
    const left = lim.tx - s.usedToday.tx;
    if (amt > left)
      return refuse({ code: "DAILY_LIMIT", params: { scope: "tx", left, kyc: s.kyc } });
  }

  if (i.op === "move" && i.holding) {
    if (!a.rules.transferable)
      return refuse({
        code: "ASSET_RULE",
        params: { reason: "not_transferable", detail: a.rules.noWithdrawReason },
      });
    if (i.holding.state === "pending" || i.holding.state === "pledged")
      return refuse({ code: "ASSET_RULE", params: { reason: "settling" } });
  }
  if (i.op === "convert" && i.holding) {
    if (a.rules.convertTo.length === 0)
      return refuse({
        code: "ASSET_RULE",
        params: {
          reason: "not_convertible",
          detail: a.rules.noWithdrawReason,
          unlockAt: i.holding.unlockAt,
        },
      });
    if (i.holding.state === "locked")
      return refuse({
        code: "ASSET_RULE",
        params: { reason: "locked", unlockAt: i.holding.unlockAt },
      });
  }
  if (i.available !== undefined && amt > i.available)
    return refuse({ code: "INSUFFICIENT_FUNDS", params: { available: i.available } });
  return { ok: true };
}
export type Result = { ok: true; tx: Tx } | { ok: false; problem: Problem };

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

export interface DemoStore {
  state: WalletState;
  /** @deprecated temp: Phase 15 (top-up). */
  topup: (key: string, amount: number) => Result;
  /** @deprecated temp: Phase 17 (withdrawals). */
  withdraw: (key: string, holdingId: string, amount: number, bankId: string) => Result;
  /** @deprecated temp: Phase 16 (transfers). */
  move: (key: string, holdingId: string, toPocketId: string, amount: number) => Result;
  /** @deprecated temp: Phase 16 (conversions). */
  convert: (
    key: string,
    holdingId: string,
    toAssetId: string,
    amount: number,
    toPocketId?: string,
  ) => Result;
  /** @deprecated temp: Phase 20 (gold). */
  goldBuy: (key: string, holdingId: string, rialAmount: number) => Result;
  /** @deprecated temp: Phase 20 (gold). */
  goldSell: (key: string, grams: number) => Result;
  /** @deprecated temp: Phase 21 (investments). */
  invest: (key: string, projectId: string, rialAmount: number, holdingId: string) => Result;
  /** @deprecated temp: Phase 22 (donations). */
  give: (
    key: string,
    planId: string,
    kind: "donate" | "waqf",
    rialAmount: number,
    holdingId: string,
  ) => Result;
  /** @deprecated temp: Phase 28 (migration). */
  setMigration: (m: MigrationStage) => void;
  /** @deprecated temp: Phase 25 (automations). */
  setRoundUp: (p: Partial<WalletState["roundUp"]>) => void;
  /** @deprecated temp: Phase 25 (automations). */
  setSplit: (p: WalletState["split"]) => void;
  /** @deprecated temp: Phase 21 (profits). */
  splitNow: (key: string, holdingId: string) => Result;
  /** @deprecated temp: Phase 25 (automations). */
  addSchedule: (x: Omit<Schedule, "id" | "paused">) => void;
  /** @deprecated temp: Phase 25 (automations). */
  toggleSchedule: (id: string) => void;
  /** @deprecated temp: Phase 25 (automations). */
  removeSchedule: (id: string) => void;
  /** @deprecated temp: Phase 25 (automations). */
  runSchedule: (id: string) => Result;
  /** @deprecated temp: Phase 23 (QR payments). */
  payQr: (key: string, merchantId: string, amount: number, holdingId: string) => Result;
  /** @deprecated temp: Phase 23 (gifts). */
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
  /** @deprecated temp: Phase 23 (gifts). */
  redeemGift: (code: string) => Result;
}

const Ctx = createContext<DemoStore | null>(null);

/** `initial` is for tests that need the sample in a particular state. */
export function DemoStoreProvider({
  children,
  initial,
}: {
  children: ReactNode;
  initial?: Partial<WalletState>;
}) {
  const [state, setState] = useState<WalletState>(() => ({ ...seedState(), ...initial }));
  const ref = useRef(state);

  const commit = useCallback((next: WalletState) => {
    ref.current = next;
    setState(next);
  }, []);

  const api = useMemo<Omit<DemoStore, "state">>(() => {
    /** ثبت اتمی با کلید یکتا: کلید تکراری، همان تراکنش قبلی را برمی‌گرداند */
    const post = (
      key: string,
      build: (s: WalletState) => {
        holdings: Holding[];
        tx: Omit<Tx, "id" | "ref" | "at">;
        used?: Partial<WalletState["usedToday"]>;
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
      });
      return { ok: true, tx };
    };
    const hold = (s: WalletState, id: string) => s.holdings.find((h) => h.id === id)!;
    const pName = (s: WalletState, id: string) => s.pockets.find((p) => p.id === id)?.name ?? "";

    return {
      topup: (key, amount) =>
        post(key, (s) => {
          let note: string | undefined;
          let base = s.holdings;
          let rest = amount;
          if (s.split.on) {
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
          return {
            holdings: credit(base, "main", "rial", "free", rest),
            used: { tx: amount },
            tx: {
              type: "topup",
              title: "شارژ با درگاه",
              sign: 1,
              amount,
              assetId: "rial",
              fee: 0,
              status: "done",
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
          return {
            holdings: debit(s.holdings, holdingId, amount + WITHDRAW_FEE),
            used: { withdraw: amount },
            tx: {
              type: "withdraw",
              title: `برداشت به ${b.bank}`,
              sign: -1,
              amount,
              assetId: "rial",
              fee: WITHDRAW_FEE,
              status: "pending",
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
          schedules: [...ref.current.schedules, { ...x, id: newIdempotencyKey(), paused: false }],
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
          return {
            ok: false,
            problem: { code: "INSUFFICIENT_FUNDS", params: { available: src?.amount ?? 0 } },
          };
        }
        const days = sch.every === "week" ? 7 : 30;
        const key = newIdempotencyKey();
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
        if (!g) return { ok: false, problem: { code: "GIFT_CODE_INVALID" } };
        if (g.redeemed) return { ok: false, problem: { code: "GIFT_CODE_USED" } };
        const key = newIdempotencyKey();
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
      setMigration: (migration) => commit({ ...ref.current, migration }),
    };
  }, [commit]);

  const value = useMemo(() => ({ ...api, state }), [api, state]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** @deprecated temp */
export function useDemoStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDemoStore must be used inside DemoStoreProvider");
  return v;
}

export { ASSETS };
