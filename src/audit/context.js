'use strict';
const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const storage = new AsyncLocalStorage();
const transactions = new AsyncLocalStorage();
const failed = new WeakSet();
function run(values, fn) {
  return storage.run({ requestId: randomUUID(), operationId: randomUUID(), origin: 'API', ...values }, fn);
}
module.exports = { run, get: () => storage.getStore() || {}, transactions, failed,
  setActor(user) { const ctx = storage.getStore(); if (ctx) ctx.actor = user; } };
