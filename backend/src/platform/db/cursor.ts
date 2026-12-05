import { DomainError } from "../errors/domain-error";

/**
 * Keyset pagination over `(created_at, id)`, newest first: the cursor is the last row's pair, so paging is
 * stable while new rows arrive at the top. The time is kept as the database's own text with microseconds: a
 * JS Date would cut it to milliseconds and a page boundary could skip or repeat a row.
 */
export interface CursorRow {
  id: string;
  cursor_at: string;
}

/** The `cursor_at` column to select next to the row. `column` is a trusted column name, never input. */
export function cursorAtSql(column: string): string {
  return `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at`;
}

const CURSOR_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

export function encodeCursor(row: CursorRow): string {
  return Buffer.from(`${row.cursor_at}|${row.id}`).toString("base64url");
}

/** Throws `BAD_REQUEST` for anything this module did not produce. */
export function decodeCursor(cursor: string): { at: string; id: string } {
  const [at, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  if (!at || !id || !CURSOR_AT.test(at) || !/^[0-9a-f-]{36}$/i.test(id)) {
    throw new DomainError("BAD_REQUEST", "Invalid cursor");
  }
  return { at, id };
}

/** Cuts a `limit + 1` result to one page and says where the next one starts. */
export function toPage<R extends CursorRow>(
  rows: readonly R[],
  limit: number,
): { page: R[]; nextCursor: string | null } {
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return { page, nextCursor: rows.length > limit && last ? encodeCursor(last) : null };
}
