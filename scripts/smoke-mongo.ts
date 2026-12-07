import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { MongoClient, type Document } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { parseConfigFileTextToJson } from 'typescript';
const replica = await MongoMemoryReplSet.create({
  replSet: { count: 1, storageEngine: 'wiredTiger' },
  binary: { downloadDir: process.env.MONGOMS_DOWNLOAD_DIR || '/tmp/schoolledger-mongodb-binaries' },
});
const cloudflare = process.argv.includes('--cloudflare');
const port = process.env.SMOKE_PORT || (cloudflare ? '3101' : '3100');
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
const logDirectory = path.join(
  tmpdir(),
  cloudflare ? 'schoolledger-cloudflare-smoke' : 'schoolledger-mongo-smoke',
);
await mkdir(logDirectory, { recursive: true });
const log = await open(path.join(logDirectory, 'server.log'), 'w', 0o600);
let server: ChildProcess | undefined;
const workerConfig = path.join(logDirectory, 'wrangler.json');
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
  let serverArgs = [
    'node_modules/next/dist/bin/next',
    'start',
    '--hostname',
    '127.0.0.1',
    '--port',
    port,
  ];
  if (cloudflare) {
    // Keep fixture bindings beside a temporary config, isolated from all private
    // .env.local/.dev.vars files and any deployed Cloudflare resources.
    const { config, error } = parseConfigFileTextToJson(
      'wrangler.jsonc',
      await readFile('wrangler.jsonc', 'utf8'),
    );
    if (error) throw new Error('Invalid Worker configuration.');
    await writeFile(
      workerConfig,
      JSON.stringify({
        ...config,
        main: path.resolve(config.main),
        assets: { ...config.assets, directory: path.resolve(config.assets.directory) },
        vars: {
          MONGODB_URI: env.MONGODB_URI,
          MONGODB_DATABASE: env.MONGODB_DATABASE,
          SCHOOL_NAME: env.SCHOOL_NAME,
          SCHOOL_CURRENCY: env.SCHOOL_CURRENCY,
        },
      }),
      { mode: 0o600 },
    );
    serverArgs = [
      'node_modules/wrangler/bin/wrangler.js',
      'dev',
      '--config',
      workerConfig,
      '--local',
      '--ip',
      '127.0.0.1',
      '--port',
      port,
      '--inspector-port',
      '0',
    ];
  }
  server = spawn(process.execPath, serverArgs, {
    env: { ...env, NODE_ENV: 'production', WRANGLER_SEND_METRICS: 'false' },
    stdio: ['ignore', log.fd, log.fd],
  });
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
    `${cloudflare ? 'Cloudflare Worker' : 'Node.js'} MongoDB HTTP smoke passed: login, all workspace routes, search, statements, receipts, CSV export and logout.`,
  );
} finally {
  if (server && server.exitCode === null) {
    const exited = new Promise<void>((resolve) => server!.once('exit', () => resolve()));
    server.kill('SIGTERM');
    await exited;
  }
  await log.close();
  if (cloudflare) await rm(workerConfig, { force: true });
  await replica.stop();
}
