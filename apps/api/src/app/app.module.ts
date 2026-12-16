import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { VaultModule, VaultService } from '@rytass/secret-adapter-vault-nestjs';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GraphQLModule } from '@nestjs/graphql';
import {
  LoaderService,
  WmsModuleGraphqlModule,
  createWmsLoaders,
} from '@rytass/wms-module-graphql';
import { ApolloDriver } from '@nestjs/apollo';
import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { resolve } from 'path';
import { FilesModule } from './files/files.module';
import { demoStockQueryScope } from './demo-stock-query-scope';

@Module({
  imports: [
    VaultModule.forRoot({
      path: process.env.VAULT_PATH || 'wms-module/develop',
    }),
    TypeOrmModule.forRootAsync({
      useFactory: async (vault: VaultService) => {
        return {
          type: 'postgres',
          host: await vault.get<string>('DB_HOST'),
          port: 5432,
          username: await vault.get<string>('DB_USER'),
          password: await vault.get<string>('DB_PASS'),
          database: await vault.get<string>('DB_NAME'),
          schema: await vault.get<string>('DB_SCHEMA'),
          autoLoadEntities: true,
          synchronize: (await vault.get<string>('NODE_ENV')) !== 'development',
          logging: 'all',
          uuidExtension: 'uuid-ossp',
        };
      },
      imports: [VaultModule],
      inject: [VaultService],
    }),
    WmsModuleGraphqlModule.forRootAsync({
      useFactory: async () => ({}),
      defaultLoaderSerialId: 'DEFAULT',
      defaultLoaderTypeKey: 'DEFAULT',
      defaultLocationKey: 'DEFAULT',
      stockQueryScope: demoStockQueryScope,
    }),
    GraphQLModule.forRootAsync({
      driver: ApolloDriver,
      inject: [LoaderService],
      useFactory: (loaderService: LoaderService) => ({
        playground: false,
        introspection: true,
        cors: true,
        csrfPrevention: false,
        plugins: [ApolloServerPluginLandingPageLocalDefault()],
        autoTransformHttpErrors: true,
        autoSchemaFile: resolve(process.cwd(), 'schema.gql'),
        context: ({ req }: { req: unknown }) => ({
          req,
          ...createWmsLoaders(loaderService),
        }),
      }),
    }),
    FilesModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
