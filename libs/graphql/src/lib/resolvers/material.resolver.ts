import { Inject } from '@nestjs/common';
import { Context, Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { AggregatedStockDto, MaterialDto, MaterialUnitDto } from '../dto';
import {
  MaterialEntityClass,
  MaterialUnitEntityClass,
  StockService,
  UnitEntityClass,
} from '@rytass/wms-module-core';
import { type LoaderType } from '../helpers';
import { UnitDto } from '../dto/unit.dto';
import {
  WMS_STOCK_QUERY_SCOPE,
  bindStockQueryScope,
  type WmsStockQueryScope,
} from '../scope';

@Resolver(() => MaterialDto)
export class MaterialResolver {
  constructor(
    private readonly stockService: StockService,
    @Inject(WMS_STOCK_QUERY_SCOPE)
    private readonly stockQueryScope: WmsStockQueryScope | null,
  ) {}

  @ResolveField(() => [AggregatedStockDto])
  async aggregatedStock(
    @Parent() { id }: MaterialEntityClass,
    @Context() context: unknown,
  ): Promise<AggregatedStockDto[]> {
    // TODO: should be compatible with dataloader in the future
    const [items] = await this.stockService.findAggregatedStocks(
      { materialId: id },
      undefined,
      bindStockQueryScope(
        this.stockQueryScope,
        'Material.aggregatedStock',
        context,
      ),
    );
    return items;
  }

  @ResolveField(() => [MaterialUnitDto])
  materialUnits(
    @Parent() { id }: MaterialEntityClass,
    @Context() { loaders }: LoaderType<MaterialUnitEntityClass>,
  ) {
    return loaders.batchMany.load({
      __entity: MaterialUnitEntityClass,
      __from: { materialId: id },
    });
  }

  @ResolveField(() => UnitDto)
  async baseUnit(
    @Parent() { baseUnit }: MaterialEntityClass,
    @Context() { loaders }: LoaderType<UnitEntityClass>,
  ): Promise<UnitDto> {
    return loaders.batchSingle.load({
      __entity: UnitEntityClass,
      __from: { id: baseUnit },
    });
  }
}
