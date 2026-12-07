import assert from 'node:assert/strict';
import { once, EventEmitter } from 'node:events';
import test from 'node:test';
import { adminNotificationTarget } from '../src/services/notification-inbox.js';
import { watchNotificationInbox } from '../src/services/notification-stream.js';

test('notification links resolve to the corresponding CTSV routes', () => {
  assert.equal(adminNotificationTarget('/reports/42', true), '/ctsv/reports/42');
  assert.equal(adminNotificationTarget('/activity/42', true), '/ctsv/activities?view=club&activity=42');
  assert.equal(adminNotificationTarget('/activities/42', true), '/ctsv/activities?view=school&activity=42');
  assert.equal(adminNotificationTarget('/ctsv/clubs?view=reports', true), '/ctsv/clubs?view=reports');
  assert.equal(adminNotificationTarget('/reports/42', false), null);
  assert.equal(adminNotificationTarget('//external.test/reports/42', true), null);
});

test('notification stream reads split frames and reconnects to recover changes', async (context) => {
  const changes = new EventEmitter();
  let controller;
  let connections = 0;
  const connect = async (signal) => {
    connections++;
    const stream = new ReadableStream({
      start(streamController) {
        controller = streamController;
        signal.addEventListener('abort', () => {
          try { streamController.close(); } catch { /* Already closed by the test server. */ }
        }, { once: true });
        if (connections > 1) send('event: inbox\ndata: {}\n\n');
      },
    });
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } });
  };
  const send = (value) => controller.enqueue(new TextEncoder().encode(value));
  const stop = watchNotificationInbox(connect, () => changes.emit('refresh', connections));
  context.after(stop);
  const timeout = AbortSignal.timeout(4000);
  const first = once(changes, 'refresh', { signal: timeout });
  send(': heartbeat\r\n\r\nevent: in');
  send('box\r\ndata: {}\r\n\r\n');
  assert.deepEqual(await first, [1]);

  const resumed = once(changes, 'refresh', { signal: timeout });
  controller.close();
  assert.deepEqual(await resumed, [2]);
});
