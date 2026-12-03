'use strict';
const mysql = require('mysql2/promise');
const fs = require('fs');
const env = require('./env');
const pool = mysql.createPool({
  host: env.DB_HOST, port: env.DB_PORT, user: env.DB_USER,
  password: env.DB_PASSWORD, database: env.DB_NAME,
  waitForConnections: true, connectionLimit: 10, queueLimit: 0,
  timezone: 'Z', decimalNumbers: false, supportBigNumbers: true,
  bigNumberStrings: true, dateStrings: true,
  ssl: env.DB_SSL_CA_PATH ? { ca: fs.readFileSync(env.DB_SSL_CA_PATH), rejectUnauthorized: true } : undefined
});
const { transactions } = require('../audit/context');
const borrowed = new WeakMap();
module.exports = new Proxy(pool, {
  get(target, key) {
    const tx = transactions.getStore();
    if (tx && ['execute', 'query'].includes(key)) return tx[key].bind(tx);
    if (tx && key === 'getConnection') return async () => {
      if (!borrowed.has(tx)) borrowed.set(tx, new Proxy(tx, {
        get(connection, method) {
          if (['beginTransaction', 'commit', 'rollback', 'release'].includes(method)) return async () => {};
          const value = connection[method];
          return typeof value === 'function' ? value.bind(connection) : value;
        }
      }));
      return borrowed.get(tx);
    };
    const value = target[key];
    return typeof value === 'function' ? value.bind(target) : value;
  }
});
