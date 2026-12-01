import { Inject, Injectable } from "@nestjs/common";
import { Clock } from "../platform/clock/clock";
import { Db, type Queryable } from "../platform/db/db";
import type { AssetPolicy, ProductId } from "../policy/policy.types";

export interface CatalogAsset extends AssetPolicy {
  name: string;
  shortName: string;
  unit: string;
  decimals: number;
  countsInTotal: boolean;
  status: "live" | "soon" | "disabled";
  statusNote: string | null;
}

interface AssetRow {
  id: string;
  kind: string;
  product: ProductId;
  name: string;
  short_name: string;
  unit: string;
  decimals: number;
  counts_in_total: boolean;
  status: "live" | "soon" | "disabled";
  status_note: string | null;
  transferable: boolean;
  withdrawable: boolean;
  convert_to: string[];
  lock_days: number;
  min_kyc: number;
  no_withdraw_reason: string | null;
}

/**
 * Reads the versioned catalog (`assets`, `asset_rules`). Rules are rows with an `effective_from`; the one in
 * force now is the latest that has started. Nothing here is edited in place, so a read is always one of the
 * versions someone approved.
 */
@Injectable()
export class CatalogService {
  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async assets(db: Queryable = this.db, at: Date = this.clock.now()): Promise<CatalogAsset[]> {
    const res = await db.query<AssetRow>(
      `SELECT a.id, a.kind, a.product, a.name, a.short_name, a.unit, a.decimals, a.counts_in_total,
              a.status, a.status_note, r.transferable, r.withdrawable, r.convert_to, r.lock_days,
              r.min_kyc, r.no_withdraw_reason
         FROM assets a
         JOIN LATERAL (
           SELECT * FROM asset_rules r
            WHERE r.asset_id = a.id AND r.effective_from <= $1
            ORDER BY r.effective_from DESC LIMIT 1
         ) r ON true
        ORDER BY a.id`,
      [at],
    );
    return res.rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      product: r.product,
      name: r.name,
      shortName: r.short_name,
      unit: r.unit,
      decimals: r.decimals,
      countsInTotal: r.counts_in_total,
      status: r.status,
      statusNote: r.status_note,
      rules: {
        transferable: r.transferable,
        withdrawable: r.withdrawable,
        convertTo: r.convert_to,
        lockDays: r.lock_days,
        minKyc: r.min_kyc,
        noWithdrawReason: r.no_withdraw_reason,
      },
    }));
  }
}
