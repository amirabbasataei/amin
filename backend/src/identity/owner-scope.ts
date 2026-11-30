import { DomainError } from "../platform/errors/domain-error";
import type { AuthContext } from "./current-user";

/**
 * Owner scoping (no IDOR): customer resources are always read and written through the session's owner,
 * never by id alone. Put the owner in the query (`WHERE id = $1 AND owner_id = $2`, with
 * `user.ownerId`); when a row was already loaded, pass its owner here.
 *
 * It answers `404 NOT_FOUND`, not 403, for someone else's resource, so ids cannot be probed.
 */
export function assertOwnedBy(user: AuthContext, resourceOwnerId: string | null | undefined): void {
  if (resourceOwnerId !== user.ownerId) throw new DomainError("NOT_FOUND");
}

/** The loaded row, or `NOT_FOUND` when there is none or it belongs to someone else. */
export function ownedOrNotFound<T extends { owner_id: string }>(
  user: AuthContext,
  row: T | null | undefined,
): T {
  if (!row) throw new DomainError("NOT_FOUND");
  assertOwnedBy(user, row.owner_id);
  return row;
}
