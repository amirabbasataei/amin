/**
 * The connection string for scripts that change the schema or load reference data. They run as the
 * database owner (`DATABASE_URL_MIGRATE`); the API itself connects as the restricted `amin_app` role
 * through `DATABASE_URL`. Falls back to `DATABASE_URL` for setups that use one role.
 */
export function ownerDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_MIGRATE ?? process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL_MIGRATE (or DATABASE_URL) is not set");
  return url;
}
