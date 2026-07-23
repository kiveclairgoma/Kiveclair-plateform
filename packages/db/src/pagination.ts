export interface CursorPage<T> {
  rows: T[];
  nextCursor?: number;
}

/** Convertit une taille non fiable en limite serveur stricte. */
export function clampPageSize(
  value: string | number | null | undefined,
  defaultSize: number,
  maxSize: number,
): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!isFinite(parsed)) return defaultSize;
  return Math.min(maxSize, Math.max(1, Math.floor(parsed)));
}

/** Les curseurs exposés sont des identifiants entiers strictement positifs. */
export function parseCursor(value: string | null | undefined): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return parsed === Math.floor(parsed) && parsed > 0 && parsed <= 9007199254740991
    ? parsed
    : undefined;
}

/** Une requête lit limit + 1 lignes : la dernière sert uniquement de sentinelle. */
export function toCursorPage<T extends { id: number }>(rows: T[], limit: number): CursorPage<T> {
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  return {
    rows: pageRows,
    nextCursor: hasMore ? pageRows[pageRows.length - 1]?.id : undefined,
  };
}
