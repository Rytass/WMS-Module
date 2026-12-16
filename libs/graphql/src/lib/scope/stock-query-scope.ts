import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

/** The GraphQL queries a {@link WmsStockQueryScope} is applied to. */
export type WmsStockQueryName =
  | 'stock'
  | 'stocks'
  | 'stocksGroupedByMaterial'
  | 'aggregatedStocks'
  | 'changeLogs';

export interface WmsStockQueryScopeContext {
  /** Alias of the stock table in the builder (`stock`). */
  readonly stockAlias: string;
  /** Which query is being answered. */
  readonly query: WmsStockQueryName;
  /** The GraphQL context of the request (whatever the host's `context` builds). */
  readonly context: unknown;
}

/**
 * Narrows what the stock read queries return, e.g. to the locations the current
 * user's company owns. Wired with
 * `WmsModuleGraphqlModule.forRootAsync({ stockQueryScope })`.
 *
 * Called once per builder a query runs — the page and its total alike — so add
 * conditions with `andWhere` and nothing else:
 *
 * ```ts
 * stockQueryScope: (qb, { stockAlias, context }) => {
 *   qb.andWhere(`${stockAlias}."locationId" IN (${companyLocationIdsSql})`, {
 *     companyId: (context as { req: Request }).req.companyId,
 *   });
 * }
 * ```
 *
 * Applied to `stock`, `stocks`, `stocksGroupedByMaterial`, `aggregatedStocks`
 * and `changeLogs` only (a `stock(id)` outside the scope is not found). Not
 * applied to anything else: other queries and resolver fields, mutations, the
 * stock availability checks of the write path, and `StockService` methods a
 * host calls directly all see every row. Without it the queries are unchanged.
 */
export type WmsStockQueryScope = (
  queryBuilder: SelectQueryBuilder<ObjectLiteral>,
  context: WmsStockQueryScopeContext,
) => void | Promise<void>;

/** DI token holding the configured {@link WmsStockQueryScope} (or `null`). */
export const WMS_STOCK_QUERY_SCOPE = Symbol('WMS_STOCK_QUERY_SCOPE');
