import nextEnv from '@next/env';
import { db, nativeDatabase } from '../src/server/db';
import { initializeDatabase } from '../src/server/db/schema';
nextEnv.loadEnvConfig(process.cwd());
try {
  await initializeDatabase(await nativeDatabase());
  console.log('MongoDB collections and indexes are ready. Existing records were preserved.');
} finally {
  await db().close();
}
