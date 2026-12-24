import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { idleWait, notifyWorkers } from '../src/worker-wakeup.mjs';

function childChannel() {
  const child = new EventEmitter();
  child.connected = true;
  child.send = (message, callback) => {
    child.emit('message', message);
    callback();
  };
  return child;
}

test('committed work interrupts idle waits, unrelated IPC cannot provide a task', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const child = childChannel();
  const wait = idleWait(child);
  let wakes = 0;
  const first = wait(500).then(value => { wakes++; assert.equal(value, undefined); });
  child.emit('message', {task:'summary', approved:true});
  await Promise.resolve();
  assert.equal(wakes, 0);
  notifyWorkers([child]);
  await Promise.resolve();
  assert.equal(wakes, 1);
  await first;
  const fallback = wait(500).then(() => wakes++);
  t.mock.timers.tick(499);
  await Promise.resolve();
  assert.equal(wakes, 1);
  t.mock.timers.tick(1);
  await fallback;
  assert.equal(wakes, 2);
  assert.equal(child.listenerCount('message'), 1);
});

test('several hints during a claim cause one immediate recheck, then normal polling', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const child = childChannel();
  const wait = idleWait(child);
  for (let i = 0; i < 32; i++) notifyWorkers([child]);
  await wait(400);
  let polled = false;
  const next = wait(400).then(() => { polled = true; });
  await Promise.resolve();
  assert.equal(polled, false);
  t.mock.timers.tick(400);
  await next;
  assert.equal(polled, true);
});

test('a blocked IPC channel has one outstanding hint and cannot block peers', () => {
  let attempts = 0, peerHints = 0, finish;
  const slow = {connected:true, send(message, callback) { attempts++; finish = callback; return false; }};
  const peer = childChannel();
  peer.on('message', () => peerHints++);
  const gone = {connected:false, send() { assert.fail('disconnected child'); }};
  for (let i = 0; i < 3; i++) notifyWorkers([slow, gone, peer]);
  assert.equal(attempts, 1);
  assert.equal(peerHints, 3);
  finish(Error('channel closed'));
  notifyWorkers([slow]);
  assert.equal(attempts, 2);
});
