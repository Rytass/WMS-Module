import type { WmsStockQueryScope } from '@rytass/wms-module-graphql';

/**
 * Request header that turns the demo scope on: a comma-separated list of
 * location ids. Without it a request sees every row, exactly as before.
 */
export const DEMO_SCOPE_HEADER = 'x-wms-demo-scope-location-ids';

/** Matches no location; `IN ()` is not valid SQL. */
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

interface DemoContext {
  readonly req?: {
    readonly headers?: Record<string, string | string[] | undefined>;
  };
}

const locationIdsOf = (context: unknown): readonly string[] | null => {
  const raw = (context as DemoContext).req?.headers?.[DEMO_SCOPE_HEADER];
  const value = Array.isArray(raw) ? raw.join(',') : raw;

  if (value === undefined) return null;

  return value
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
};

/**
 * Demo `stockQueryScope` for this showcase API: lets a tester narrow the stock
 * queries to some locations per request, to see the option work end to end. A
 * real host derives the locations from the authenticated user, never from a
 * header the caller controls.
 */
export const demoStockQueryScope: WmsStockQueryScope = (
  queryBuilder,
  { stockAlias, context },
): void => {
  const locationIds = locationIdsOf(context);

  if (locationIds === null) return;

  queryBuilder.andWhere(
    `${stockAlias}."locationId" IN (:...demoScopeLocationIds)`,
    {
      demoScopeLocationIds: locationIds.length ? locationIds : [NIL_UUID],
    },
  );
};
