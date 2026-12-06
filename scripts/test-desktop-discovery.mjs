import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../desktop-upgrade.js', import.meta.url), 'utf8');
const key = 'personfu-desktop-shortcuts-v1';
const fixtureApps = [
  { id: 'nullsec', icon: '◈', label: 'NULLSEC', desc: 'FLLC original Unity Spark game' },
  { id: 'cyberworld', icon: '🌐', label: 'CyberWorld', desc: 'A playable cyber city' },
  { id: 'liveworld', icon: '🌍', label: 'Live World', desc: 'Public planetary intelligence' },
  { id: 'services', icon: '🧰', label: 'FLLC Services', desc: 'Independent engineering and digital delivery' }
];

function setup(options = {}) {
  let activeElement;
  const ids = new Map();
  class Element {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase(); this.children = []; this.parentElement = null;
      this.dataset = {}; this.attributes = new Map(); this.style = {}; this.listeners = new Map();
      this.className = ''; this.value = ''; this.checked = false; this.hidden = false; this._text = '';
      this.classList = {
        add: name => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), name])].join(' '); },
        remove: name => { this.className = this.className.split(/\s+/).filter(value => value !== name).join(' '); },
        contains: name => this.className.split(/\s+/).includes(name)
      };
    }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    append(...children) { for (const child of children) { child.parentElement = this; this.children.push(child); } }
    replaceChildren(...children) { this.children.forEach(child => { child.parentElement = null; }); this._text = ''; this.children = []; this.append(...children); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    addEventListener(type, listener) { const list = this.listeners.get(type) || []; list.push(listener); this.listeners.set(type, list); }
    focus() { activeElement = this; }
    matches(selector) {
      if (selector.startsWith('#')) return this.id === selector.slice(1);
      if (selector.startsWith('.')) return selector.slice(1).split('.').every(name => this.classList.contains(name));
      const data = /^\[data-category="([^"]+)"\]$/.exec(selector);
      if (data) return this.dataset.category === data[1];
      return this.tagName.toLowerCase() === selector;
    }
    querySelectorAll(selector) {
      const result = [];
      for (const child of this.children) { if (child.matches(selector)) result.push(child); result.push(...child.querySelectorAll(selector)); }
      return result;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    closest(selector) { for (let element = this; element; element = element.parentElement) if (element.matches(selector)) return element; return null; }
  }
  const names = ['desktop-search', 'desktop-categories', 'desktop-result-count', 'desktop-total', 'desktop-remember', 'desktop-memory-note', 'desktop-recents', 'desktop-recent-items', 'desktop-view-icons', 'desktop-view-details', 'desktop-empty', 'desktop-reset', 'desktop-command', 'icon-grid', 'sm-search', 'sm-items', 'start-menu', 'start-btn'];
  for (const id of names) { const element = new Element(id.includes('search') || id === 'desktop-remember' ? 'input' : 'div'); element.id = id; ids.set(id, element); }
  ids.get('start-menu').append(ids.get('sm-search'), ids.get('sm-items'));
  for (let i = 0; i < 3; i++) { const item = new Element('a'); item.className = 'sm-item'; ids.get('sm-items').append(item); }
  const feature = new Element('a'); feature.dataset.desktopLaunch = 'nullsec';
  const documentListeners = new Map();
  const document = {
    get activeElement() { return activeElement; },
    getElementById: id => ids.get(id), createElement: tag => new Element(tag),
    createTextNode: value => { const node = new Element('#text'); node.textContent = value; return node; },
    querySelectorAll: selector => { assert.equal(selector, '[data-desktop-launch]'); return [feature]; },
    addEventListener: (type, listener) => { const list = documentListeners.get(type) || []; list.push(listener); documentListeners.set(type, list); }
  };
  const values = new Map(options.saved ? [[key, JSON.stringify(options.saved)]] : []);
  values.set('another-app', 'preserve me');
  const storageOperations = [];
  const localStorage = {
    getItem(name) { if (options.blockStorage) throw new Error('storage disabled'); return values.get(name) || null; },
    setItem(name, value) { if (options.blockStorage) throw new Error('storage disabled'); storageOperations.push(['set', name]); values.set(name, value); },
    removeItem(name) { if (options.blockStorage) throw new Error('storage disabled'); storageOperations.push(['remove', name]); values.delete(name); }
  };
  const launches = [], palette = [];
  let paletteOpen = false;
  const toggleStart = value => { paletteOpen = value ?? !paletteOpen; palette.push(value); };
  // The desktop host closes Start on outside clicks. Let events reach this boundary
  // so buttons that open the menu are checked with the same bubbling behavior.
  document.addEventListener('click', event => {
    if (!event.target.closest('#start-menu') && !event.target.closest('#start-btn')) toggleStart(false);
  });
  const window = { innerWidth: options.mobile ? 390 : 1280, matchMedia: () => ({ matches: Boolean(options.mobile) }) };
  const context = vm.createContext({ APPS: fixtureApps, document, window, localStorage,
    openApp(app) { launches.push(app.id); window.PersonfuDesktop?.recordLaunch(app); },
    toggleStart });
  vm.runInContext(source, context, { filename: 'desktop-upgrade.js' });
  function fire(element, type, detail = {}) {
    const event = { target: element, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.propagationStopped = true; }, ...detail };
    for (let current = element; current; current = current.parentElement) {
      for (const listener of current.listeners.get(type) || []) listener(event);
      if (event.propagationStopped) return event;
    }
    for (const listener of documentListeners.get(type) || []) listener(event);
    return event;
  }
  const visibleIds = () => ids.get('icon-grid').children.map(card => card.dataset.appId);
  const findCard = id => ids.get('icon-grid').children.find(card => card.dataset.appId === id);
  const category = id => ids.get('desktop-categories').querySelector('[data-category="' + id + '"]');
  return { ids, fire, values, storageOperations, launches, palette, window, feature, visibleIds, findCard, category, active: () => activeElement, paletteOpen: () => paletteOpen };
}

test('visible desktop search combines words and categories, then recovers from an empty result', () => {
  const page = setup();
  assert.deepEqual(page.visibleIds(), fixtureApps.map(app => app.id));
  const search = page.ids.get('desktop-search');
  search.value = 'UNITY fllc'; page.fire(search, 'input');
  assert.deepEqual(page.visibleIds(), ['nullsec']);
  assert.match(page.ids.get('desktop-result-count').textContent, /^1 application matching/);
  page.fire(page.category('services'), 'click');
  assert.deepEqual(page.visibleIds(), []);
  assert.equal(page.ids.get('desktop-empty').hidden, false);
  page.fire(page.ids.get('desktop-reset'), 'click');
  assert.deepEqual(page.visibleIds(), fixtureApps.map(app => app.id));
  assert.equal(search.value, ''); assert.equal(page.active(), search);
  page.fire(page.category('games'), 'click');
  assert.deepEqual(page.visibleIds(), ['nullsec', 'cyberworld']);
});

test('pinning is tab-local until remembering is explicitly selected; forgetting touches only this app key', () => {
  const page = setup();
  page.fire(page.findCard('nullsec').querySelector('.shortcut-pin'), 'click');
  page.fire(page.category('pinned'), 'click');
  assert.deepEqual(page.visibleIds(), ['nullsec']);
  assert.equal(page.findCard('nullsec').querySelector('.shortcut-pin').getAttribute('aria-pressed'), 'true');
  page.window.PersonfuDesktop.recordLaunch(fixtureApps[0]);
  assert.equal(page.storageOperations.length, 0, 'Default launches and pins must not write storage');
  const remember = page.ids.get('desktop-remember'); remember.checked = true; page.fire(remember, 'change');
  const saved = JSON.parse(page.values.get(key));
  assert.equal(saved.remember, true); assert.deepEqual(saved.pins, ['nullsec']); assert.deepEqual(saved.recent, ['nullsec']);
  remember.checked = false; page.fire(remember, 'change');
  assert.equal(page.values.has(key), false); assert.equal(page.values.get('another-app'), 'preserve me');
  assert.deepEqual(page.visibleIds(), ['nullsec'], 'Forgetting persistent memory should retain current-tab shortcuts');
});

test('remembered IDs are allowlisted and recent launches remain unique and functional', () => {
  const page = setup({ saved: { version: 1, remember: true, pins: ['unknown', 'nullsec', 'nullsec'], recent: ['unknown', 'liveworld', 'nullsec'], view: 'details' } });
  assert.equal(page.ids.get('icon-grid').dataset.view, 'details');
  page.fire(page.category('pinned'), 'click'); assert.deepEqual(page.visibleIds(), ['nullsec']);
  const recent = page.ids.get('desktop-recent-items');
  assert.equal(recent.children.length, 2);
  assert.match(recent.children[0].textContent, /Live World/);
  page.fire(recent.children[0], 'click');
  assert.deepEqual(page.launches, ['liveworld']);
  const saved = JSON.parse(page.values.get(key));
  assert.deepEqual(saved.recent, ['liveworld', 'nullsec']); assert.deepEqual(saved.pins, ['nullsec']);
  page.window.PersonfuDesktop.recordLaunch({ id: 'unknown' });
  assert.deepEqual(JSON.parse(page.values.get(key)).recent, saved.recent);
});

test('launching a focused recent shortcut keeps focus on its replacement without stealing focus from search', () => {
  const page = setup({ saved: { version: 1, remember: true, recent: ['liveworld', 'nullsec'] } });
  const recent = page.ids.get('desktop-recent-items');
  const original = recent.children[1];
  original.focus();
  page.fire(original, 'click');
  assert.deepEqual(page.launches, ['nullsec']);
  assert.notEqual(page.active(), original, 'The detached shortcut must not retain keyboard focus');
  assert.equal(page.active(), recent.children[0], 'Focus follows the launched app when its recent position changes');
  assert.equal(page.active().dataset.appId, 'nullsec');
  const search = page.ids.get('desktop-search'); search.focus();
  page.window.PersonfuDesktop.recordLaunch(fixtureApps[2]);
  assert.equal(page.active(), search, 'Updating recents must not steal focus from another control');
});

test('keyboard search and palette navigation focus actual visible choices', () => {
  const page = setup();
  const search = page.ids.get('desktop-search'); search.value = 'unity'; page.fire(search, 'input');
  page.fire(search, 'keydown', { key: 'ArrowDown' });
  assert.equal(page.active(), page.findCard('nullsec').querySelector('.icon'));
  page.fire(search, 'keydown', { key: 'Enter' }); assert.deepEqual(page.launches, ['nullsec']);
  page.fire(page.ids.get('desktop-command'), 'click'); assert.equal(page.paletteOpen(), true);
  const menu = page.ids.get('sm-items'), menuSearch = page.ids.get('sm-search');
  menu.children[1].style.display = 'none';
  page.fire(menuSearch, 'keydown', { key: 'ArrowDown' }); assert.equal(page.active(), menu.children[0]);
  page.fire(menu, 'keydown', { key: 'ArrowDown', target: menu.children[0] }); assert.equal(page.active(), menu.children[2]);
  page.fire(menu, 'keydown', { key: 'ArrowDown', target: menu.children[2] }); assert.equal(page.active(), menu.children[0]);
  page.fire(menu, 'keydown', { key: 'ArrowUp', target: menu.children[0] }); assert.equal(page.active(), menuSearch);
  page.fire(menu, 'keydown', { key: 'End', target: menu.children[0] }); assert.equal(page.active(), menu.children[2]);
});

test('Quick launch survives document outside-click handling and still closes on a later outside click', () => {
  const page = setup();
  const event = page.fire(page.ids.get('desktop-command'), 'click');
  assert.equal(page.paletteOpen(), true);
  assert.equal(event.propagationStopped, true);
  page.fire(page.ids.get('sm-search'), 'click');
  assert.equal(page.paletteOpen(), true, 'Interacting inside Start must leave it open');
  page.fire(page.ids.get('desktop-search'), 'click');
  assert.equal(page.paletteOpen(), false, 'A separate outside click still closes Start');
});

test('desktop pointer selection preserves double-click launch while accessible activation opens once', () => {
  const page = setup();
  const app = page.findCard('nullsec').querySelector('.icon');
  page.fire(app, 'click', { detail: 1 });
  assert.deepEqual(page.launches, [], 'A mouse click selects the classic desktop shortcut');
  page.fire(app, 'dblclick', { detail: 2 });
  assert.deepEqual(page.launches, ['nullsec']);
  page.fire(app, 'click', { detail: 0 });
  assert.deepEqual(page.launches, ['nullsec', 'nullsec'], 'Assistive activation should launch without a mouse double-click');
  const activation = page.fire(app, 'keydown', { key: 'Enter', repeat: false });
  const repeat = page.fire(app, 'keydown', { key: 'Enter', repeat: true });
  assert.equal(activation.defaultPrevented, true);
  assert.equal(repeat.defaultPrevented, true, 'Holding Enter must suppress the native repeated button activation');
  assert.deepEqual(page.launches, ['nullsec', 'nullsec', 'nullsec']);
});

test('touch launches once and blocked storage leaves a working, tab-local desktop', () => {
  const page = setup({ mobile: true, blockStorage: true });
  const app = page.findCard('nullsec').querySelector('.icon');
  page.fire(app, 'click'); page.fire(app, 'dblclick');
  assert.deepEqual(page.launches, ['nullsec']);
  const remember = page.ids.get('desktop-remember'); remember.checked = true;
  assert.doesNotThrow(() => page.fire(remember, 'change'));
  assert.equal(remember.checked, false);
  assert.match(page.ids.get('desktop-memory-note').textContent, /could not be updated/);
  page.fire(page.findCard('nullsec').querySelector('.icon'), 'keydown', { key: 'Enter', repeat: false });
  assert.deepEqual(page.launches, ['nullsec', 'nullsec']);
  assert.equal(page.ids.get('desktop-recents').hidden, false);
});
