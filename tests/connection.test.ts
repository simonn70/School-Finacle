import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MongoClient } from 'mongodb';
import { connectionState, withMongoRequest } from '../src/server/db/connection';

function attachClient() {
  let closes = 0;
  const state = connectionState();
  state.connection = Promise.resolve({
    async close() {
      closes++;
    },
  } as MongoClient);
  return { state, closes: () => closes };
}

test('overlapping Worker requests isolate their connections from each other and Node', async () => {
  const node = connectionState();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let first!: ReturnType<typeof attachClient>;
  const a = withMongoRequest(async () => {
    first = attachClient();
    await gate;
    assert.equal(connectionState(), first.state);
    return new Response(null, { status: 204 });
  });
  const b = withMongoRequest(async () => {
    const second = attachClient();
    assert.notEqual(second.state, first.state);
    assert.notEqual(second.state, node);
    release();
    return new Response(null, { status: 204 });
  });
  await Promise.all([a, b]);
  assert.equal(first.closes(), 1);
  assert.equal(connectionState(), node);
});

test('the connection remains available during response streaming and closes at the end', async () => {
  let client!: ReturnType<typeof attachClient>;
  let pulls = 0;
  const response = await withMongoRequest(async () => {
    client = attachClient();
    return new Response(
      new ReadableStream({
        pull(controller) {
          assert.equal(connectionState(), client.state);
          assert.equal(client.closes(), 0);
          if (pulls++ === 0) controller.enqueue(new TextEncoder().encode('school'));
          else controller.close();
        },
      }),
      { headers: { 'Set-Cookie': 'session=test; HttpOnly', 'X-Test': 'stream' } },
    );
  });
  assert.equal(response.headers.get('X-Test'), 'stream');
  assert.equal(response.headers.get('Set-Cookie'), 'session=test; HttpOnly');
  assert.equal(await response.text(), 'school');
  assert.equal(client.closes(), 1);
});

test('abandoned responses and handler errors close their request connections', async () => {
  let cancelled!: ReturnType<typeof attachClient>;
  const response = await withMongoRequest(async () => {
    cancelled = attachClient();
    return new Response(new ReadableStream());
  });
  await response.body!.cancel();
  assert.equal(cancelled.closes(), 1);
  let failed!: ReturnType<typeof attachClient>;
  await assert.rejects(
    withMongoRequest(async () => {
      failed = attachClient();
      throw new Error('request failed');
    }),
    /request failed/,
  );
  assert.equal(failed.closes(), 1);
});
