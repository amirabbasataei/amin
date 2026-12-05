import { Inject, Injectable } from "@nestjs/common";
import { CatalogService } from "../catalog/catalog.service";
import type { AuthContext } from "../identity/current-user";
import { Db, type Queryable } from "../platform/db/db";
import { holdingActions, pocketActions } from "../policy/allowed-actions";
import { PolicyService } from "../policy/policy.service";
import type { BalanceState, PolicyContext } from "../policy/policy.types";
import { DEFAULT_POCKETS } from "./default-pockets";
import { rialValueOf } from "./valuation";

export interface HoldingRow {
  id: string;
  pocket_id: string;
  asset_id: string;
  state: BalanceState;
  balance: string;
  unlock_at: Date | null;
}

export interface PocketRow {
  id: string;
  kind: "system" | "goal" | "org";
  code: string | null;
  product: "kif" | "amian" | "qatreh" | "gold";
  name: string;
  color: string | null;
  icon: string | null;
  goal_minor: string | null;
  locked_until: Date | null;
  created_at: Date;
}

export const POCKET_COLUMNS =
  "id, kind, code, product, name, color, icon, goal_minor, locked_until, created_at";

/** Reads the customer's wallet: assets, holdings with their allowed actions, and pockets. Everything is filtered by owner. */
@Injectable()
export class WalletService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(PolicyService) private readonly policy: PolicyService,
  ) {}

  async assets() {
    return { assets: await this.catalog.assets() };
  }

  /** Accounts of this owner that hold something. Zero balances are not holdings. */
  private async holdingRows(db: Queryable, ownerId: string): Promise<HoldingRow[]> {
    const res = await db.query<HoldingRow>(
      `SELECT a.id, a.pocket_id, a.asset_id, a.state, a.balance::text AS balance, l.unlock_at
         FROM accounts a
         JOIN pockets p ON p.id = a.pocket_id
         LEFT JOIN lots l ON l.id = a.lot_id
        WHERE a.owner_id = $1 AND a.balance <> 0
        ORDER BY p.created_at, p.id, a.asset_id, a.state, a.id`,
      [ownerId],
    );
    return res.rows;
  }

  async wallet(user: AuthContext) {
    const ctx = await this.policy.loadContext(user.userId, user.ownerId);
    const rows = await this.holdingRows(this.db, user.ownerId);
    return buildWallet(ctx, rows);
  }

  /** The rules context, totals, holdings and pockets from one pass (the staff panel's user view). */
  async overview(user: Pick<AuthContext, "userId" | "ownerId">) {
    const context = await this.policy.loadContext(user.userId, user.ownerId);
    const pockets = await this.pocketRows(this.db, user.ownerId);
    const rows = await this.holdingRows(this.db, user.ownerId);
    return {
      context,
      ...buildWallet(context, rows),
      pockets: pockets.map((p) => toPocketView(context, p, rows)),
    };
  }

  async pockets(user: AuthContext) {
    return { pockets: await this.pocketViews(user) };
  }

  /** One pocket as the API shows it, or null when the owner has no such pocket. */
  async pocket(user: AuthContext, pocketId: string, db: Queryable = this.db) {
    const [view] = await this.pocketViews(user, pocketId, db);
    return view ?? null;
  }

  private async pocketViews(user: AuthContext, onlyId?: string, db: Queryable = this.db) {
    const ctx = await this.policy.loadContext(user.userId, user.ownerId, db);
    const pockets = await this.pocketRows(db, user.ownerId, onlyId);
    const holdings = await this.holdingRows(db, user.ownerId);
    return pockets.map((p) => toPocketView(ctx, p, holdings));
  }

  /** The owner's pockets in display order: the default ones first. */
  private async pocketRows(db: Queryable, ownerId: string, onlyId?: string): Promise<PocketRow[]> {
    const res = await db.query<PocketRow>(
      `SELECT ${POCKET_COLUMNS} FROM pockets
        WHERE owner_id = $1 AND ($3::uuid IS NULL OR id = $3)
        ORDER BY (kind <> 'system'), array_position($2::text[], code), created_at, id`,
      [ownerId, DEFAULT_POCKETS.map((p) => p.code), onlyId ?? null],
    );
    return res.rows;
  }
}

function lockedUntilOf(ctx: PolicyContext, until: Date | null): string | null {
  return until && until.getTime() > ctx.now.getTime() ? until.toISOString() : null;
}

export function toPocketView(ctx: PolicyContext, p: PocketRow, holdings: readonly HoldingRow[]) {
  // The pocket's value is what counts towards the wallet total (charity and waqf tokens do not).
  let value = 0n;
  let complete = true;
  for (const h of holdings) {
    if (h.pocket_id !== p.id) continue;
    const asset = ctx.assets.get(h.asset_id);
    if (asset && !asset.countsInTotal) continue;
    const v = asset ? rialValueOf(asset, BigInt(h.balance)) : null;
    if (v === null) complete = false;
    else value += v;
  }
  return {
    id: p.id,
    kind: p.kind,
    code: p.code,
    product: p.product,
    name: p.name,
    color: p.color,
    icon: p.icon,
    goalMinor: p.goal_minor,
    lockedUntil: lockedUntilOf(ctx, p.locked_until),
    createdAt: p.created_at.toISOString(),
    valueMinor: value.toString(10),
    complete,
    allowedActions: pocketActions(ctx, p.id),
  };
}

export function buildWallet(ctx: PolicyContext, rows: readonly HoldingRow[]) {
  let total = 0n;
  let giving = 0n;
  let withdrawable = 0n;
  let complete = true;
  const holdings = rows.map((r) => {
    const amount = BigInt(r.balance);
    const asset = ctx.assets.get(r.asset_id);
    const value = asset ? rialValueOf(asset, amount) : null;
    if (value === null) complete = false;
    else if (asset?.countsInTotal) total += value;
    else giving += value;
    if (
      asset?.kind === "rial" &&
      (r.state === "free" || r.state === "claimable") &&
      !isLocked(ctx, r.pocket_id)
    ) {
      withdrawable += amount;
    }
    return {
      id: r.id,
      pocketId: r.pocket_id,
      assetId: r.asset_id,
      state: r.state,
      amountMinor: r.balance,
      unlockAt: r.unlock_at ? r.unlock_at.toISOString() : null,
      valueMinor: value === null ? null : value.toString(10),
      allowedActions: holdingActions(ctx, {
        pocketId: r.pocket_id,
        assetId: r.asset_id,
        state: r.state,
        availableMinor: amount,
        unlockAt: r.unlock_at,
      }),
    };
  });
  return {
    totals: {
      assetId: "rial" as const,
      totalMinor: total.toString(10),
      withdrawableMinor: withdrawable.toString(10),
      givingMinor: giving.toString(10),
      complete,
    },
    holdings,
  };
}

function isLocked(ctx: PolicyContext, pocketId: string): boolean {
  const until = ctx.pockets.get(pocketId)?.lockedUntil;
  return !!until && until.getTime() > ctx.now.getTime();
}
