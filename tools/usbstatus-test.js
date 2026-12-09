'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const childProcess = require('node:child_process');
const { CalcManager } = require('../electron/calc');
const { Calculator } = require('../electron/nspire');

test('idle status detects TI software and recovers from a temporary USB lock', async t => {
  let now = 10000;
  let tiOpen = false;
  let usbBusy = false;
  let processChecks = 0;
  let opens = 0;
  const iface = { claim() {}, release(_, done){ done(); } };
  const dev = {
    open(){ opens++; if (usbBusy) throw new Error('LIBUSB_ERROR_BUSY'); },
    interface(){ return iface; },
    close() {}
  };
  t.mock.method(Date, 'now', () => now);
  t.mock.method(childProcess, 'execFile', (_exe, _args, _opts, done) => {
    processChecks++;
    const name = process.platform === 'win32' ? '"TI-Nspire Test.exe","1"' : 'TI-Nspire Test';
    done(null, tiOpen ? name : '');
  });
  t.mock.method(Calculator, 'find', () => ({ model: 'cx2', dev }));
  t.mock.method(Calculator.prototype, 'restartSession', async function () { this.ready = true; });
  t.mock.method(Calculator.prototype, 'dataWrite', async () => {});
  t.mock.method(Calculator.prototype, 'info', async () => ({ name: 'Calculator' }));

  const manager = new CalcManager(() => {});
  try {
    await manager.poll();
    assert.equal(manager.state, 'ready');
    await manager.letGo();
    await manager.poll();
    const previousChecks = processChecks;
    now += 1500;
    await manager.poll();
    assert.equal(processChecks, previousChecks, 'Idle polls do not all start a process scan');

    const previousOpens = opens;
    tiOpen = true;
    now += 4500;
    await manager.poll();
    assert.equal(manager.status().root, null);
    assert.match(manager.message, /Quit TI-Nspire Student Software/);
    await assert.rejects(manager.run(() => assert.fail('Used USB while TI software was open')), { code: 'NOT_READY' });
    assert.equal(opens, previousOpens);

    tiOpen = false;
    usbBusy = true;
    await manager.poll();
    assert.match(manager.message, /USB access/);
    assert.ok(Number.isFinite(manager.retryAt) && manager.retryAt > now);
    usbBusy = false;
    now = manager.retryAt;
    await manager.poll();
    assert.equal(manager.state, 'ready');
  } finally { await manager.stop(); }
});

test('Windows accepts a delayed handshake on the same claim and bounds a missing reply', {
  skip: process.platform !== 'win32'
}, async t => {
  let now = 0;
  let interfaceRequests = 0;
  const iface = {
    claim() {},
    release(_, done){ done(); },
    setAltSetting(_, done){ interfaceRequests++; done(); },
    endpoints: [{ direction: 'in' }, { direction: 'out' }]
  };
  const dev = { open() {}, interface(){ return iface; }, close() {} };
  t.mock.method(Date, 'now', () => now);

  const delayed = new Calculator(dev);
  t.mock.method(delayed, 'readNNSE', async timeout => (now += timeout) >= 6000 ? {} : null);
  t.mock.method(delayed, 'handle', async () => { delayed.ready = true; });
  t.mock.method(delayed, 'dataWrite', async () => {});
  try {
    await delayed.open();
    assert.equal(now, 6000);
    assert.equal(interfaceRequests, 1);
  } finally { await delayed.close(); }

  now = 0;
  const silent = new Calculator(dev);
  t.mock.method(silent, 'readNNSE', async timeout => { now += timeout; return null; });
  try {
    await assert.rejects(silent.open(), { code: 'NO_HANDSHAKE' });
    assert.equal(now, 10000);
  } finally { await silent.close(); }
});
