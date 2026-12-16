import type { StockQueryScope } from '@rytass/wms-module-core';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

/**
 * The GraphQL queries and resolver fields a {@link WmsStockQueryScope} is
 * applied to: the five `stock:read` queries, plus the two fields that report a
 * stock quantity of their own (`Material.aggregatedStock`,
 * `Loader.totalQuantity`).
 */
export type WmsStockQueryName =
  | 'stock'
  | 'stocks'
  | 'stocksGroupedByMaterial'
  | 'aggregatedStocks'
  | 'changeLogs'
  | 'Material.aggregatedStock'
  | 'Loader.totalQuantity';

export interface WmsStockQueryScopeContext {
  /** Alias of the stock table in the builder (`stock`). */
  readonly stockAlias: string;
  /** Which query or resolver field is being answered. */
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
 * Applied to `stock`, `stocks`, `stocksGroupedByMaterial`, `aggregatedStocks`,
 * `changeLogs`, `Material.aggregatedStock` and `Loader.totalQuantity` (a
 * `stock(id)` outside the scope is not found). Not applied to anything else:
 * mutations, the stock availability checks of the write path,
 * `availableLoaders` (an emptiness check: a scoped one would offer a loader
 * whose stock is merely out of view), and `StockService` methods a host calls
 * directly all see every row. Without it the queries are unchanged.
 */
export type WmsStockQueryScope = (
  queryBuilder: SelectQueryBuilder<ObjectLiteral>,
  context: WmsStockQueryScopeContext,
) => void | Promise<void>;

/**
 * The host's scope bound to one query and request, in the shape `StockService`
 * takes; `undefined` without a scope, so the service builds the query it always
 * has.
 */
export const bindStockQueryScope = (
  scope: WmsStockQueryScope | null,
  query: WmsStockQueryName,
  context: unknown,
): StockQueryScope | undefined =>
  scope
    ? (queryBuilder, stockAlias): void | Promise<void> =>
        scope(queryBuilder, { stockAlias, query, context })
    : undefined;

/** DI token holding the configured {@link WmsStockQueryScope} (or `null`). */
export const WMS_STOCK_QUERY_SCOPE = Symbol('WMS_STOCK_QUERY_SCOPE');
