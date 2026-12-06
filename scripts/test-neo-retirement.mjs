import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { webcrypto, createHash } from 'node:crypto';
import vm from 'node:vm';

const code = await readFile(new URL('../path-of-neo/neo-local-sw.js', import.meta.url), 'utf8');
const landingPage = await readFile(new URL('../path-of-neo/index.html', import.meta.url), 'utf8');
function fixture(options = {}) {
  const scope = options.scope || 'https://personfu.github.io/path-of-neo/';
  const calls = { databases: [], directories: [], removals: [], navigations: [], unregisters: 0, installs: 0 };
  const handlers = new Map();
  const urls = [scope, scope + 'SingleThreaded/boxedwine.html', 'https://personfu.github.io/play-cyberworld/', 'https://personfu.github.io/path-of-neo-other/', 'https://example.test/path-of-neo/'];
  const context = vm.createContext({
    URL, Uint8Array, TextEncoder, crypto: webcrypto,
    indexedDB: {
      deleteDatabase(name) {
        calls.databases.push(name);
        const request = {};
        queueMicrotask(() => request[options.blocked ? 'onblocked' : options.databaseError ? 'onerror' : 'onsuccess']());
        return request;
      }
    },
    navigator: { storage: { async getDirectory() {
      if (options.storageError) throw new Error('Storage unavailable');
      return { async getDirectoryHandle(name, flags) {
        calls.directories.push({ name, flags });
        return { async removeEntry(name, flags) { calls.removals.push({ name, flags }); } };
      } };
    } } },
    caches: { keys() { throw new Error('Retirement must not enumerate shared caches'); }, delete() { throw new Error('Retirement must not delete unrelated caches'); } },
    self: {
      location: new URL('neo-local-sw.js', scope),
      registration: { scope, async unregister() { calls.unregisters++; } },
      async skipWaiting() { calls.installs++; },
      clients: { async matchAll() {
        if (options.clientsError) throw new Error('Window disappeared');
        return urls.map(url => ({ url, async navigate(target) { calls.navigations.push({ url, target }); } }));
      } },
      addEventListener(name, callback) { handlers.set(name, callback); }
    }
  });
  vm.runInContext(code, context);
  async function run(name) {
    let completion;
    handlers.get(name)({ waitUntil(promise) { completion = promise; } });
    await completion;
  }
  return { calls, run, scope };
}

test('retirement removes only its exact metadata and scoped OPFS cache, leaving source files and other apps untouched', async () => {
  const retired = fixture();
  await retired.run('install');
  await retired.run('activate');
  assert.equal(retired.calls.installs, 1);
  assert.equal(retired.calls.unregisters, 1);
  assert.deepEqual(retired.calls.databases, ['neo-local-v1:/path-of-neo/']);
  assert.equal(retired.calls.directories.length, 1);
  assert.equal(retired.calls.directories[0].name, 'neo-local-player-v1');
  assert.equal(retired.calls.directories[0].flags, undefined, 'Retirement must not create storage');
  assert.equal(retired.calls.removals.length, 1);
  assert.equal(retired.calls.removals[0].name, createHash('sha256').update(retired.scope).digest('hex').slice(0, 32));
  assert.equal(retired.calls.removals[0].flags.recursive, true);
  assert.deepEqual(retired.calls.navigations, [
    { url: retired.scope, target: 'https://personfu.github.io/nullsec/' },
    { url: retired.scope + 'SingleThreaded/boxedwine.html', target: 'https://personfu.github.io/nullsec/' }
  ]);
});

test('a registration at any other scope cannot delete storage, navigate clients or unregister a worker', async () => {
  const retired = fixture({ scope: 'https://personfu.github.io/other-app/' });
  await retired.run('install');
  await retired.run('activate');
  assert.deepEqual(retired.calls, { databases: [], directories: [], removals: [], navigations: [], unregisters: 0, installs: 0 });
});

test('closed windows, unavailable storage and blocked/error metadata cleanup do not retain the retired worker', async () => {
  for (const options of [{ clientsError: true }, { storageError: true }, { blocked: true }, { databaseError: true }]) {
    const retired = fixture(options);
    await retired.run('activate');
    assert.equal(retired.calls.unregisters, 1);
    assert.deepEqual(retired.calls.databases, ['neo-local-v1:/path-of-neo/']);
  }
});

test('the retired landing page continues to NULLSEC even when worker registration is unavailable', async () => {
  assert.match(landingPage, /http-equiv="refresh" content="3; url=\.\.\/nullsec\/"/);
  assert.match(landingPage, /<a href="\.\.\/nullsec\/">Open NULLSEC<\/a>/);
  const script = landingPage.match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const mode of ['available','unavailable','unsupported']) {
    const redirects = [], registrations = [];
    const navigator = mode === 'unsupported' ? {} : {serviceWorker:{register(url, options) {
      registrations.push({url,options});
      return mode === 'available' ? Promise.resolve({}) : Promise.reject(new Error('Unavailable'));
    }}};
    vm.runInNewContext(script, {navigator,window:{location:{replace(url) {redirects.push(url);}}}});
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(redirects,['../nullsec/'],mode);
    assert.equal(registrations.length,mode === 'unsupported' ? 0 : 1,mode);
    if (registrations.length) {
      assert.equal(registrations[0].url,'./neo-local-sw.js');
      assert.equal(registrations[0].options.scope,'./');
      assert.equal(registrations[0].options.updateViaCache,'none');
    }
  }
});
