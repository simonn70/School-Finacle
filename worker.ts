// @ts-ignore OpenNext generates this module during build:cloudflare.
import handler from './.open-next/worker.js';
import type { ExecutionContext } from '@cloudflare/workers-types';
import { withMongoRequest } from './src/server/db/connection';

type WorkerEnvironment = {
  MONGODB_URI?: string;
  MONGODB_DATABASE?: string;
};

export default {
  fetch(request: Request, env: WorkerEnvironment, ctx: ExecutionContext): Promise<Response> {
    return withMongoRequest(() => handler.fetch(request, env, ctx), {
      uri: typeof env.MONGODB_URI === 'string' ? env.MONGODB_URI.trim() : undefined,
      database: typeof env.MONGODB_DATABASE === 'string' ? env.MONGODB_DATABASE.trim() : undefined,
    });
  },
};
