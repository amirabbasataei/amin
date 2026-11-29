import { LedgerService } from "../ledger/ledger.service";
import { withTransaction, type TxPool } from "../platform/db/db";
import {
  ASSET_SEEDS,
  BASELINE_EFFECTIVE_FROM,
  EXTRA_FEE_SEEDS,
  KYC_LIMIT_SEEDS,
  systemAccountSeeds,
} from "./reference-data";

export interface SeedSummary {
  assets: number;
  rules: number;
  fees: number;
  kycLimits: number;
  systemPockets: number;
  systemAccounts: number;
}

/**
 * Loads the reference data (assets, rules, fee schedules, KYC limits, the system owner and its accounts) into
 * a database. It is safe to run any number of times: rows that already exist are left alone, and it never
 * edits a row, so a catalog row that was later superseded by a newer version stays superseded.
 * It creates no users and no demo balances.
 */
export async function seedReference(pool: TxPool): Promise<SeedSummary> {
  const ledger = new LedgerService(pool);
  const at = BASELINE_EFFECTIVE_FROM;

  return withTransaction(pool, async (tx) => {
    const count = {
      assets: 0,
      rules: 0,
      fees: 0,
      kycLimits: 0,
      systemPockets: 0,
      systemAccounts: 0,
    };

    for (const a of ASSET_SEEDS) {
      const res = await tx.query(
        `INSERT INTO assets (id, kind, product, name, short_name, unit, decimals, counts_in_total, status, status_note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING`,
        [
          a.id,
          a.kind,
          a.product,
          a.name,
          a.shortName,
          a.unit,
          a.decimals,
          a.countsInTotal,
          a.status,
          a.statusNote ?? null,
        ],
      );
      count.assets += res.rowCount ?? 0;
    }
    for (const a of ASSET_SEEDS) {
      const r = a.rules;
      const res = await tx.query(
        `INSERT INTO asset_rules (asset_id, transferable, withdrawable, convert_to, lock_days, min_kyc,
                                  no_withdraw_reason, placeholder, effective_from)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8) ON CONFLICT DO NOTHING`,
        [
          a.id,
          r.transferable,
          r.withdrawable,
          r.convertTo,
          r.lockDays,
          r.minKyc,
          r.noWithdrawReason ?? null,
          at,
        ],
      );
      count.rules += res.rowCount ?? 0;
      if (a.feeBp > 0) {
        const fee = await tx.query(
          `INSERT INTO fee_schedules (operation, asset_id, pct_bp, fixed_minor, placeholder, effective_from)
           VALUES ('trade',$1,$2,0,true,$3) ON CONFLICT DO NOTHING`,
          [a.id, a.feeBp, at],
        );
        count.fees += fee.rowCount ?? 0;
      }
    }
    for (const f of EXTRA_FEE_SEEDS) {
      const res = await tx.query(
        `INSERT INTO fee_schedules (operation, asset_id, pct_bp, fixed_minor, placeholder, effective_from)
         VALUES ($1,$2,$3,$4,true,$5) ON CONFLICT DO NOTHING`,
        [f.operation, f.assetId, f.pctBp, f.fixedMinor, at],
      );
      count.fees += res.rowCount ?? 0;
    }
    for (const l of KYC_LIMIT_SEEDS) {
      const res = await tx.query(
        `INSERT INTO kyc_limits (level, daily_tx_minor, daily_withdraw_minor, placeholder, effective_from)
         VALUES ($1,$2,$3,true,$4) ON CONFLICT DO NOTHING`,
        [l.level, l.dailyTxMinor, l.dailyWithdrawMinor, at],
      );
      count.kycLimits += res.rowCount ?? 0;
    }

    // The platform's own owner, one pocket per system account, and one `free` account per asset it holds.
    await tx.query("INSERT INTO owners (kind) VALUES ('system') ON CONFLICT DO NOTHING");
    const owner = await tx.query<{ id: string }>("SELECT id FROM owners WHERE kind = 'system'");
    const ownerId = owner.rows[0]?.id;
    if (!ownerId) throw new Error("System owner missing");

    for (const sys of systemAccountSeeds()) {
      const pocket = await tx.query(
        `INSERT INTO pockets (owner_id, kind, code, product, name)
         VALUES ($1, 'system', $2, 'kif', $2) ON CONFLICT (owner_id, code) DO NOTHING`,
        [ownerId, sys.code],
      );
      count.systemPockets += pocket.rowCount ?? 0;
      const pocketId = (
        await tx.query<{ id: string }>("SELECT id FROM pockets WHERE owner_id = $1 AND code = $2", [
          ownerId,
          sys.code,
        ])
      ).rows[0]?.id;
      if (!pocketId) throw new Error(`Pocket ${sys.code} missing`);
      for (const assetId of sys.assets) {
        const before = await tx.query(
          "SELECT 1 FROM accounts WHERE pocket_id = $1 AND asset_id = $2 AND state = 'free' AND lot_id IS NULL",
          [pocketId, assetId],
        );
        await ledger.getOrCreateAccount(
          { pocketId, assetId, state: "free" },
          { allowNegative: sys.allowNegative },
          tx,
        );
        if (before.rowCount === 0) count.systemAccounts++;
      }
    }
    return count;
  });
}
