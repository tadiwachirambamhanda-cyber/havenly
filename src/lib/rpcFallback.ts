// The app ships before the 2026-12-12 privacy migration is applied, so for a while the database may not have its
// new functions (am_i_admin, enquiry_full) yet. Each call tries the new function first and, only when the database
// says the function does not exist, does the old direct read instead. Remove the fallbacks once the migration is
// live (plans/2026-12-12-privacy-and-moderation.md).

type ErrorLike = { code?: string | null; message?: string | null } | null | undefined;

// PostgREST answers PGRST202 when it does not know a function; Postgres itself says 42883.
export function isMissingFunction(error: ErrorLike): boolean {
  return !!error && (error.code === 'PGRST202' || error.code === '42883');
}

export async function withOldDbFallback<T extends { error: ErrorLike }>(
  primary: () => PromiseLike<T>,
  fallback: () => PromiseLike<T>,
): Promise<T> {
  const first = await primary();
  if (!isMissingFunction(first.error)) return first;
  return fallback();
}
