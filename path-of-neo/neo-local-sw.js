/* Retire only the removed player's service worker and its private cached copies. */
'use strict';

const retirementScope = new URL(self.registration.scope);
const ownsScope = retirementScope.origin === self.location.origin
  && retirementScope.pathname === '/path-of-neo/'
  && self.location.pathname === '/path-of-neo/neo-local-sw.js';

function deletePlayerDatabase() {
  return new Promise(resolve => {
    // This database holds selected-file handles, cache metadata and diagnostic
    // logs. Deleting it does not open or modify the original ZIP or DLL.
    const request = indexedDB.deleteDatabase('neo-local-v1:' + retirementScope.pathname);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}

async function deletePlayerCache() {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(retirementScope.href));
  const scopeKey = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 32);
  const storage = await navigator.storage.getDirectory();
  // No create flag: retirement must not create storage for a new visitor.
  const application = await storage.getDirectoryHandle('neo-local-player-v1');
  await application.removeEntry(scopeKey, {recursive:true});
}

async function retirePlayer() {
  if (!ownsScope) return;
  try {
    // Stop only windows at this retired route, releasing their old cache writers.
    const windows = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    await Promise.allSettled(windows.map(client => {
      const url = new URL(client.url);
      return url.origin === retirementScope.origin && url.pathname.startsWith(retirementScope.pathname)
        ? client.navigate(new URL('/nullsec/', retirementScope).href) : Promise.resolve();
    }));
  } catch (_) {
    // A closed/inaccessible window must not prevent private cache cleanup.
  }
  try {
    await Promise.allSettled([deletePlayerDatabase(), deletePlayerCache()]);
  } finally {
    // Never enumerate/unregister other workers or clear shared site caches.
    await self.registration.unregister();
  }
}

self.addEventListener('install', event => {
  if (ownsScope) event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => event.waitUntil(retirePlayer()));
