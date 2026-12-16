import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

/**
 * Narrows a stock read to the rows the caller may see, by adding conditions to
 * the query builder the read is about to run.
 *
 * `stockAlias` is the alias of the stock table in `queryBuilder` (`stock`);
 * reference columns through it, quoted as PostgreSQL needs:
 * `${stockAlias}."locationId" IN (...)`. Add conditions with `andWhere` only —
 * the builder already carries the read's own filters, grouping and joins.
 *
 * Passed to the read methods of `StockService` (`findById`, `findMany`,
 * `findManyGroupedByMaterialId`, `findAggregatedStocks`, `findChangeLogs`) and
 * applied to every builder each of them runs, the count included. It is never
 * applied by the methods the write path uses (`findAggregatedStock`,
 * `validateStockAvailability`): an availability check that only saw part of the
 * stock would refuse moves it should allow. With no scope a read is unchanged.
 */
export type StockQueryScope = (
  queryBuilder: SelectQueryBuilder<ObjectLiteral>,
  stockAlias: string,
) => void | Promise<void>;
