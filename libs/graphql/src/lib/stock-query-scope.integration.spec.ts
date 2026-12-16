import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { GraphQLModule, GraphQLSchemaHost } from '@nestjs/graphql';
import { ApolloDriver } from '@nestjs/apollo';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client } from 'pg';
import { DataSource, type DeepPartial } from 'typeorm';
import { ExecutionResult, GraphQLSchema, graphql } from 'graphql';
import {
  LocationEntityClass,
  StockService,
  WmsEntities,
} from '@rytass/wms-module-core';
import { WmsModuleGraphqlModule } from './graphql.module';
import { LoaderService, createWmsLoaders } from './helpers';
import type { WmsStockQueryName, WmsStockQueryScope } from './scope';

/**
 * `stockQueryScope` narrows the five stock read queries — items and totals —
 * and nothing else.
 *
 * Two apps share one database: one with a scope that keeps the stock at the
 * location named in the request's GraphQL context, one without any scope. The
 * unscoped app is the baseline: it must see exactly what it saw before the
 * option existed. The scoped app must hide the other location's stock from the
 * queries, but not from the write path or direct service calls.
 *
 * Requires a reachable PostgreSQL; override with WMS_TEST_DB_* env vars.
 */
const DB_HOST = process.env['WMS_TEST_DB_HOST'] ?? 'localhost';
const DB_PORT = Number(process.env['WMS_TEST_DB_PORT'] ?? 5432);
const DB_USER =
  process.env['WMS_TEST_DB_USER'] ?? process.env['USER'] ?? 'postgres';
const DB_PASS = process.env['WMS_TEST_DB_PASS'];
const DB_NAME =
  process.env['WMS_TEST_SCOPE_DB_NAME'] ?? 'wms_module_stock_query_scope_test';

const resetDatabase = async (): Promise<void> => {
  const client = new Client({
    host: DB_HOST,
    port: DB_PORT,
    user: DB_USER,
    password: DB_PASS,
    database: 'postgres',
  });

  await client.connect();

  try {
    await client.query(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${DB_NAME}"`);
  } finally {
    await client.end();
  }
};

interface ScopeTestContext {
  readonly allowedLocationId?: string;
}

const scopeCalls: WmsStockQueryName[] = [];

const found = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`${what} not found`);

  return value;
};

const stockQueryScope: WmsStockQueryScope = (
  qb,
  { stockAlias, query, context },
) => {
  scopeCalls.push(query);

  const { allowedLocationId } = context as ScopeTestContext;

  qb.andWhere(`${stockAlias}."locationId" = :scopeLocationId`, {
    scopeLocationId: allowedLocationId ?? null,
  });
};

const bootstrap = async (
  options: { readonly stockQueryScope?: WmsStockQueryScope } = {},
): Promise<INestApplication> => {
  const moduleRef = await Test.createTestingModule({
    imports: [
      TypeOrmModule.forRoot({
        type: 'postgres',
        host: DB_HOST,
        port: DB_PORT,
        username: DB_USER,
        password: DB_PASS,
        database: DB_NAME,
        autoLoadEntities: true,
        synchronize: true,
        uuidExtension: 'uuid-ossp',
      }),
      WmsModuleGraphqlModule.forRootAsync({
        useFactory: async () => ({}),
        defaultLoaderSerialId: 'DEFAULT',
        defaultLoaderTypeKey: 'DEFAULT',
        defaultLocationKey: 'DEFAULT',
        ...options,
      }),
      GraphQLModule.forRootAsync({
        driver: ApolloDriver,
        inject: [LoaderService],
        useFactory: (injected: LoaderService) => ({
          autoSchemaFile: true,
          context: () => ({ ...createWmsLoaders(injected) }),
        }),
      }),
    ],
  }).compile();

  const app = moduleRef.createNestApplication();

  await app.init();

  return app;
};

describe('stockQueryScope (integration)', () => {
  let scopedApp: INestApplication;
  let plainApp: INestApplication;
  let scopedSchema: GraphQLSchema;
  let plainSchema: GraphQLSchema;
  let scopedLoaders: LoaderService;
  let plainLoaders: LoaderService;

  let inLocationId: string;
  let outLocationId: string;
  let inStockId: string;
  let outStockId: string;

  const run = async (
    schema: GraphQLSchema,
    loaders: LoaderService,
    source: string,
    extraContext: ScopeTestContext = {},
  ): Promise<ExecutionResult<Record<string, unknown>>> =>
    graphql({
      schema,
      source,
      contextValue: { ...createWmsLoaders(loaders), ...extraContext },
    }) as Promise<ExecutionResult<Record<string, unknown>>>;

  const scoped = (source: string) =>
    run(scopedSchema, scopedLoaders, source, {
      allowedLocationId: inLocationId,
    });

  const plain = (source: string) => run(plainSchema, plainLoaders, source);

  const dataOf = async (
    result: Promise<ExecutionResult<Record<string, unknown>>>,
  ): Promise<Record<string, unknown>> => {
    const { data, errors } = await result;

    if (errors?.length) throw errors[0];

    return data as Record<string, unknown>;
  };

  beforeAll(async () => {
    await resetDatabase();

    scopedApp = await bootstrap({ stockQueryScope });
    plainApp = await bootstrap();

    scopedSchema = scopedApp.get(GraphQLSchemaHost).schema;
    plainSchema = plainApp.get(GraphQLSchemaHost).schema;
    scopedLoaders = scopedApp.get(LoaderService);
    plainLoaders = plainApp.get(LoaderService);

    const dataSource = plainApp.get(DataSource);
    const entities = plainApp.get(WmsEntities);
    const locationRepository = dataSource.getRepository<LocationEntityClass>(
      entities.location,
    );

    inLocationId = (
      await locationRepository.save(
        locationRepository.create({
          key: 'SCOPE-IN',
          description: 'in scope',
          isActive: true,
        } as DeepPartial<LocationEntityClass>),
      )
    ).id;

    outLocationId = (
      await locationRepository.save(
        locationRepository.create({
          key: 'SCOPE-OUT',
          description: 'out of scope',
          isActive: true,
        } as DeepPartial<LocationEntityClass>),
      )
    ).id;

    // Received through the scoped app: the write path is never narrowed, so
    // stock lands at the out-of-scope location as well.
    for (const [suffix, locationKey, quantity] of [
      ['IN', 'SCOPE-IN', 10],
      ['OUT', 'SCOPE-OUT', 5],
    ] as const) {
      await dataOf(
        scoped(`
          mutation {
            createMaterial(key: "SCOPE-MAT-${suffix}", description: "m", baseUnit: "PCS", units: []) { id }
          }
        `),
      );

      const order = (
        await dataOf(
          scoped(`
            mutation {
              createReceiveInventoryOrder(
                key: "SCOPE-RO-${suffix}"
                description: "receive"
                items: [{
                  description: "item"
                  serialId: "SCOPE-RO-${suffix}-1"
                  batchKey: "SCOPE-BATCH-${suffix}"
                  materialKey: "SCOPE-MAT-${suffix}"
                  locationKey: "${locationKey}"
                  targetReceivedQuantity: ${quantity}
                }]
              ) { items { id } }
            }
          `),
        )
      )['createReceiveInventoryOrder'] as { items: { id: string }[] };

      const received = await dataOf(
        scoped(`
          mutation {
            receive(items: [{ itemId: "${order.items[0].id}", quantity: ${quantity} }])
          }
        `),
      );

      expect(received['receive']).toBe(true);
    }

    const all = (
      await dataOf(
        plain(
          `query { stocks(offset: 0, limit: 100) { items { id location { id } } } }`,
        ),
      )
    )['stocks'] as { items: { id: string; location: { id: string } }[] };

    inStockId = found(
      all.items.find((s) => s.location.id === inLocationId),
      'in-scope stock',
    ).id;
    outStockId = found(
      all.items.find((s) => s.location.id === outLocationId),
      'out-of-scope stock',
    ).id;
  });

  afterAll(async () => {
    await scopedApp?.close();
    await plainApp?.close();
  });

  beforeEach(() => {
    scopeCalls.length = 0;
  });

  const LIST_QUERIES = `
    query {
      stocks(offset: 0, limit: 100) { total items { id location { id } } }
      stocksGroupedByMaterial(offset: 0, limit: 100) { total items { key } }
      aggregatedStocks(offset: 0, limit: 100) { total items { location { id } quantity } }
      changeLogs(offset: 0, limit: 100) { total items { location { id } changeType } }
    }
  `;

  type ListResult = {
    stocks: { total: number; items: { location: { id: string } }[] };
    stocksGroupedByMaterial: { total: number; items: { key: string }[] };
    aggregatedStocks: { total: number; items: { location: { id: string } }[] };
    changeLogs: { total: number; items: { location: { id: string } }[] };
  };

  it('without a scope, every query sees both locations', async () => {
    const data = (await dataOf(plain(LIST_QUERIES))) as unknown as ListResult;

    expect(data.stocks.total).toBe(2);
    expect(data.stocks.items.map((s) => s.location.id).sort()).toEqual(
      [inLocationId, outLocationId].sort(),
    );
    expect(data.stocksGroupedByMaterial.total).toBe(2);
    expect(data.aggregatedStocks.total).toBe(2);
    expect(data.changeLogs.total).toBe(2);
    expect(scopeCalls).toEqual([]);

    const single = await dataOf(
      plain(`query { stock(id: "${outStockId}") { id } }`),
    );

    expect((single['stock'] as { id: string }).id).toBe(outStockId);
  });

  it('with a scope, items and totals of the four list queries are narrowed', async () => {
    const data = (await dataOf(scoped(LIST_QUERIES))) as unknown as ListResult;

    expect(data.stocks.total).toBe(1);
    expect(data.stocks.items.map((s) => s.location.id)).toEqual([inLocationId]);

    expect(data.stocksGroupedByMaterial.total).toBe(1);
    expect(data.stocksGroupedByMaterial.items.map((m) => m.key)).toEqual([
      'SCOPE-MAT-IN',
    ]);

    expect(data.aggregatedStocks.total).toBe(1);
    expect(data.aggregatedStocks.items.map((s) => s.location.id)).toEqual([
      inLocationId,
    ]);

    expect(data.changeLogs.total).toBe(1);
    expect(data.changeLogs.items.map((s) => s.location.id)).toEqual([
      inLocationId,
    ]);

    // Every builder a query runs is scoped: aggregatedStocks builds two (page
    // and count), the others one each.
    expect([...scopeCalls].sort()).toEqual(
      [
        'aggregatedStocks',
        'aggregatedStocks',
        'changeLogs',
        'stocks',
        'stocksGroupedByMaterial',
      ].sort(),
    );
  });

  it('with a scope, stock(id) finds a row in scope and not one outside it', async () => {
    const inside = await dataOf(
      scoped(`query { stock(id: "${inStockId}") { id } }`),
    );

    expect((inside['stock'] as { id: string }).id).toBe(inStockId);

    const outside = await scoped(`query { stock(id: "${outStockId}") { id } }`);

    expect(outside.data).toBeNull();
    // The same error a missing id gives without a scope.
    const missing = await plain(
      `query { stock(id: "00000000-0000-0000-0000-000000000000") { id } }`,
    );

    expect(missing.errors?.[0]?.message).toMatch(/^Stock .* not found$/);
    expect(outside.errors?.[0]?.message).toBe(`Stock ${outStockId} not found`);
  });

  it('the scope reaches the request context it is called for', async () => {
    const other = await dataOf(
      run(
        scopedSchema,
        scopedLoaders,
        `query { stocks(offset: 0, limit: 100) { total items { location { id } } } }`,
        { allowedLocationId: outLocationId },
      ),
    );

    expect(
      (other['stocks'] as ListResult['stocks']).items.map((s) => s.location.id),
    ).toEqual([outLocationId]);
  });

  it('does not narrow the write path or direct service calls', async () => {
    const stockService = scopedApp.get(StockService);

    const [aggregated, total] = await stockService.findAggregatedStocks({
      aggregated: true,
    });

    expect(total).toBe(2);
    expect(aggregated.map((s) => s.locationId).sort()).toEqual(
      [inLocationId, outLocationId].sort(),
    );

    const [direct] = await stockService.findMany({});

    expect(direct).toHaveLength(2);

    const outRow = found(
      aggregated.find((s) => s.locationId === outLocationId),
      'out-of-scope aggregated stock',
    );

    const dataSource = scopedApp.get(DataSource);

    await dataSource.transaction(async (manager) => {
      await expect(
        stockService.validateStockAvailability(
          {
            materialId: outRow.materialId,
            batchId: outRow.batchId,
            locationId: outLocationId,
            loaderId: outRow.loaderId,
            quantity: 5,
          },
          manager,
        ),
      ).resolves.toBeUndefined();
    });

    const single = await stockService.findAggregatedStock({
      materialId: outRow.materialId,
      batchId: outRow.batchId,
      locationId: outLocationId,
      loaderId: outRow.loaderId,
      status: outRow.status,
    });

    expect(Number(single?.quantity)).toBe(5);
    expect(scopeCalls).toEqual([]);
  });
});
