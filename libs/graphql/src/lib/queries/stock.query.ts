import { Inject, Injectable } from '@nestjs/common';
import { Args, Context, ID, Query } from '@nestjs/graphql';
import { StockService, type StockQueryScope } from '@rytass/wms-module-core';
import {
  AggregatedStocks,
  ChangeLogs,
  Materials,
  StockDto,
  Stocks,
} from '../dto';
import { FindStockArgs } from '../inputs/find-stock.args';
import { WmsOperation } from '../auth';
import {
  WMS_STOCK_QUERY_SCOPE,
  type WmsStockQueryName,
  type WmsStockQueryScope,
} from '../scope';

@Injectable()
export class StockQuery {
  constructor(
    private readonly stockService: StockService,
    @Inject(WMS_STOCK_QUERY_SCOPE)
    private readonly stockQueryScope: WmsStockQueryScope | null,
  ) {}

  /**
   * The host's scope bound to this query and request, in the shape
   * `StockService` takes; `undefined` without one, so the service builds the
   * query it always has.
   */
  private scopeFor(
    query: WmsStockQueryName,
    context: unknown,
  ): StockQueryScope | undefined {
    const scope = this.stockQueryScope;

    if (!scope) return undefined;

    return (queryBuilder, stockAlias) =>
      scope(queryBuilder, { stockAlias, query, context });
  }

  @Query(() => StockDto)
  @WmsOperation({ resource: 'stock', action: 'read' })
  async stock(
    @Args('id', { type: () => ID }) id: string,
    @Context() context: unknown,
  ): Promise<StockDto> {
    const scope = this.scopeFor('stock', context);

    if (!scope)
      return this.stockService.stockRepository.findOneByOrFail({ id });

    const queryBuilder = this.stockService.stockRepository
      .createQueryBuilder('stock')
      .where('stock.id = :id', { id });

    await scope(queryBuilder, 'stock');

    // getOneOrFail, like findOneByOrFail above: out of scope reads as missing.
    return queryBuilder.getOneOrFail();
  }

  @Query(() => Stocks)
  @WmsOperation({ resource: 'stock', action: 'read' })
  async stocks(
    @Args() args: FindStockArgs,
    @Context() context: unknown,
  ): Promise<Stocks> {
    const [items, total] = await this.stockService.findMany(
      args,
      this.scopeFor('stocks', context),
    );
    return { items, total };
  }

  @Query(() => Materials)
  @WmsOperation({ resource: 'stock', action: 'read' })
  async stocksGroupedByMaterial(
    @Args() args: FindStockArgs,
    @Context() context: unknown,
  ): Promise<Materials> {
    const [items, total] = await this.stockService.findManyGroupedByMaterialId(
      args,
      this.scopeFor('stocksGroupedByMaterial', context),
    );
    return { items, total };
  }

  @Query(() => AggregatedStocks)
  @WmsOperation({ resource: 'stock', action: 'read' })
  async aggregatedStocks(
    @Args() args: FindStockArgs,
    @Context() context: unknown,
  ): Promise<AggregatedStocks> {
    const [items, total] = await this.stockService.findAggregatedStocks(
      {
        ...args,
        aggregated: true,
        aggregatedKeys: args.ids?.length ? args.ids : [],
      },
      this.scopeFor('aggregatedStocks', context),
    );
    return { items, total };
  }

  @Query(() => ChangeLogs)
  @WmsOperation({ resource: 'stock', action: 'read' })
  async changeLogs(
    @Args() args: FindStockArgs,
    @Context() context: unknown,
  ): Promise<ChangeLogs> {
    const [items, total] = await this.stockService.findChangeLogs(
      {
        ...args,
        aggregated: false,
      },
      this.scopeFor('changeLogs', context),
    );
    return {
      items: items.map((item) => ({
        ...item,
        quantity: Math.abs(item.quantity),
      })),
      total,
    };
  }
}
