import { AsyncLocalStorage } from 'node:async_hooks';
import type { MongoClient } from 'mongodb';

type ConnectionState = { connection?: Promise<MongoClient> };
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

export async function closeConnection(state = connectionState()) {
  const pending = state.connection;
  state.connection = undefined;
  if (pending) await (await pending).close();
}

/** Keep a Worker's database client alive until its response finishes streaming. */
export function withMongoRequest(handle: () => Promise<Response>): Promise<Response> {
  const state: ConnectionState = {};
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
