// @ts-ignore OpenNext generates this module during build:cloudflare.
import handler from './.open-next/worker.js';
import type { ExecutionContext } from '@cloudflare/workers-types';
import { withMongoRequest } from './src/server/db/connection';

export default {
  fetch(request: Request, env: unknown, ctx: ExecutionContext): Promise<Response> {
    return withMongoRequest(() => handler.fetch(request, env, ctx));
  },
};
