import { AsyncLocalStorage } from 'node:async_hooks';
import type { MongoClient } from 'mongodb';

export type DatabaseConfiguration = { uri?: string; database?: string };
type ConnectionState = {
  connection?: Promise<MongoClient>;
  configuration?: DatabaseConfiguration;
};

export class DatabaseConfigurationError extends Error {
  readonly code = 'MONGODB_URI_MISSING';
  constructor() {
    super('Set the MONGODB_URI runtime secret before starting SchoolLedger.');
    this.name = 'DatabaseConfigurationError';
  }
}
// OpenNext bundles the app and the Worker entry point separately. Both must use
// the same storage instance, including when requests stream concurrently.
const storageKey = Symbol.for('schoolledger.mongo-request-storage');
const registry = globalThis as typeof globalThis & {
  [storageKey]?: AsyncLocalStorage<ConnectionState>;
};
const requests = (registry[storageKey] ??= new AsyncLocalStorage<ConnectionState>());
const nodeConnection: ConnectionState = {};

export function connectionState() {
  return requests.getStore() ?? nodeConnection;
}

export function databaseConfiguration(): DatabaseConfiguration {
  // An explicit Worker configuration is authoritative, even if its secret is
  // absent. Never fall back to another request's process environment values.
  return (
    connectionState().configuration ?? {
      uri: process.env.MONGODB_URI,
      database: process.env.MONGODB_DATABASE,
    }
  );
}

export async function closeConnection(state = connectionState()) {
  const pending = state.connection;
  state.connection = undefined;
  if (pending) await (await pending).close();
}

/** Keep a Worker's database client alive until its response finishes streaming. */
export function withMongoRequest(
  handle: () => Promise<Response>,
  configuration?: DatabaseConfiguration,
): Promise<Response> {
  const state: ConnectionState = { configuration };
  return requests.run(state, async () => {
    let finished = false;
    async function finish() {
      if (finished) return;
      finished = true;
      try {
        await closeConnection(state);
      } catch {
        // Do not log connection strings or replace the original response/error.
        console.error('Could not close the request database connection.');
      }
    }
    try {
      const response = await handle();
      if (!response.body) {
        await finish();
        return response;
      }
      const reader = response.body.getReader();
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          return requests.run(state, async () => {
            try {
              const chunk = await reader.read();
              if (chunk.done) {
                await finish();
                controller.close();
              } else controller.enqueue(chunk.value);
            } catch (error) {
              await finish();
              controller.error(error);
            }
          });
        },
        async cancel(reason) {
          try {
            await reader.cancel(reason);
          } finally {
            await finish();
          }
        },
      });
      return new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } catch (error) {
      await finish();
      throw error;
    }
  });
}
