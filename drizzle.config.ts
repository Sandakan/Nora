import 'dotenv/config';
import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { cube } from '@electric-sql/pglite/contrib/cube';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { defineConfig } from 'drizzle-kit';

const baseConfig = {
  out: './resources/drizzle',
  schema: './src/main/db/schema.ts',
  dialect: 'postgresql',
  driver: 'pglite',
  verbose: true
} as const;

export default process.env.DATABASE_PATH
  ? defineConfig({
      ...baseConfig,
      client: new PGlite(process.env.DATABASE_PATH, {
        extensions: { pg_trgm, citext, cube }
      })
    })
  : defineConfig({
      ...baseConfig,
      dbCredentials: {
        url: process.env.DATABASE_PATH!
      }
    });
