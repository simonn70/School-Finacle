import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { MongoClient, type Document } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
const replica = await MongoMemoryReplSet.create({
  replSet: { count: 1, storageEngine: 'wiredTiger' },
  binary: { downloadDir: process.env.MONGOMS_DOWNLOAD_DIR || '/tmp/schoolledger-mongodb-binaries' },
});
const port = process.env.SMOKE_PORT || '3100';
const env = {
  ...process.env,
  MONGODB_URI: replica.getUri(),
  MONGODB_DATABASE: `smoke_${randomUUID().replaceAll('-', '')}`,
  ADMIN_EMAIL: 'smoke@example.test',
  ADMIN_PASSWORD: randomBytes(24).toString('hex'),
  SEED_DEMO: 'true',
  SCHOOL_NAME: 'Smoke School',
  SCHOOL_CURRENCY: 'GHS',
  SMOKE_VERIFY_DEMO_TOTALS: 'true',
  SMOKE_PREVIOUS_PERIOD: randomUUID(),
  NODE_ENV: 'development' as const,
  SMOKE_BASE_URL: `http://127.0.0.1:${port}`,
};
const logDirectory = path.join(tmpdir(), 'schoolledger-mongo-smoke');
await mkdir(logDirectory, { recursive: true });
const log = await open(path.join(logDirectory, 'server.log'), 'w', 0o600);
let server: ChildProcess | undefined;
async function command(binary: string, args: string[]) {
  const child = spawn(binary, args, { env, stdio: ['ignore', log.fd, log.fd] });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', resolve);
  });
  if (code !== 0)
    throw new Error(
      `Smoke command failed (${binary}). Inspect ${logDirectory}/server.log locally.`,
    );
}
try {
  await command(process.execPath, ['--import', 'tsx', 'scripts/migrate.ts']);
  await command(process.execPath, ['--import', 'tsx', 'scripts/seed.ts']);
  const fixtureClient = new MongoClient(env.MONGODB_URI);
  try {
    await fixtureClient.connect();
    const previousYear = new Date().getUTCFullYear() - 1;
    await fixtureClient
      .db(env.MONGODB_DATABASE)
      .collection<Document & { _id: string }>('periods')
      .insertOne({
        _id: env.SMOKE_PREVIOUS_PERIOD,
        id: env.SMOKE_PREVIOUS_PERIOD,
        name: 'Previous Term · Smoke',
        academic_year: String(previousYear),
        starts_on: `${previousYear}-01-01`,
        ends_on: `${previousYear}-12-31`,
        created_at: new Date().toISOString(),
      });
  } finally {
    await fixtureClient.close();
  }

  // Production bundle with temporary demo records seeded before production starts.
  server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', port],
    { env: { ...env, NODE_ENV: 'production' }, stdio: ['ignore', log.fd, log.fd] },
  );
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null)
      throw new Error(`Smoke server exited. Inspect ${logDirectory}/server.log locally.`);
    try {
      ready = (await fetch(`${env.SMOKE_BASE_URL}/api/health`)).ok;
    } catch {
      /* server starting */
    }
    if (ready) break;
    await setTimeout(500);
  }
  if (!ready) throw new Error('Smoke server did not become ready.');
  await command('python3', ['scripts/http-smoke.py']);
  console.log(
    'MongoDB HTTP smoke passed: login, all workspace routes, search, statements, receipts, CSV export and logout.',
  );
} finally {
  if (server && server.exitCode === null) {
    const exited = new Promise<void>((resolve) => server!.once('exit', () => resolve()));
    server.kill('SIGTERM');
    await exited;
  }
  await log.close();
  await replica.stop();
}
