import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../nullsec/player.js', import.meta.url), 'utf8');
// Synthetic fixture only; this is not NULLSEC's public release URL.
const publicURL = 'https://play.unity.com/en/games/00000000-0000-4000-8000-000000000001/fixture-game';

function element(tag = 'div') {
  const handlers = new Map();
  const classes = new Set();
  return {
    tagName: tag.toUpperCase(), disabled: true, hidden: false, textContent: '', children: [],
    classList: {toggle(name, on) {if (on) classes.add(name); else classes.delete(name);}, remove(name) {classes.delete(name);}, contains(name) {return classes.has(name);}},
    addEventListener(name, handler) {handlers.set(name, handler);},
    async emit(name) {return handlers.get(name)?.();},
    replaceChildren(...children) {this.children = children;},
    contains(other) {return this === other || this.children.some(child => child === other || child.contains?.(other));},
    removeAttribute(name) {delete this[name];},
    scrollIntoView() {this.scrolled = true;},
    focus() {this.focused = true;},
    async requestFullscreen() {this.fullscreenRequested = true;}
  };
}

async function setup(config, options = {}) {
  const ids = Object.fromEntries(['open-unity','try-embed','status','launch-note','direct-link','embed-section','embed-status','embed-host','close-embed','fullscreen'].map(id => [id, element()]));
  ids['embed-section'].hidden = true;
  ids['direct-link'].hidden = true;
  const opened = [], requested = [];
  const document = {getElementById: id => {assert.ok(ids[id], 'Missing fixture element '+id); return ids[id];}, createElement: tag => element(tag), fullscreenElement: null, async exitFullscreen() {this.fullscreenElement = null;}};
  const context = vm.createContext({
    URL,
    document,
    window: {open: (...args) => {opened.push(args); return null;}},
    fetch: async (url, init) => {
      requested.push({url,init});
      if (options.networkError) throw new Error('Network unavailable');
      return {ok: !options.httpError, json: async () => config};
    }
  });
  vm.runInContext(source, context, {filename:'nullsec/player.js'});
  await new Promise(resolve => setImmediate(resolve));
  return {ids,opened,requested,document};
}

test('unpublished configuration cannot launch or embed any game', async () => {
  const game = await setup({unityPlayUrl:null});
  assert.equal(game.ids['open-unity'].disabled,true);
  assert.equal(game.ids['try-embed'].disabled,true);
  await game.ids['open-unity'].emit('click');
  await game.ids['try-embed'].emit('click');
  assert.equal(game.opened.length,0);
  assert.equal(game.ids['embed-host'].children.length,0);
  assert.equal(game.ids['direct-link'].hidden,true);
  assert.equal(game.ids['direct-link'].href,undefined);
  assert.equal(game.requested.length,1);
  assert.equal(game.requested[0].url,'config.json');
  assert.equal(game.requested[0].init.cache,'no-store');
});

test('verified public configuration opens its exact public page with opener isolation', async () => {
  const game = await setup({unityPlayUrl:publicURL});
  assert.equal(game.ids['open-unity'].disabled,false);
  assert.equal(game.ids['try-embed'].disabled,false);
  assert.equal(game.ids['direct-link'].href,publicURL);
  assert.equal(game.ids['direct-link'].hidden,false);
  assert.equal(game.ids['embed-host'].children.length,0,'Embedding is opt-in');
  await game.ids['open-unity'].emit('click');
  assert.deepEqual(game.opened,[[publicURL,'_blank','noopener,noreferrer']]);
});

test('the shipped NULLSEC configuration enables its published Unity Play release', async () => {
  const config = JSON.parse(await readFile(new URL('../nullsec/config.json', import.meta.url), 'utf8'));
  const game = await setup(config);
  assert.equal(game.ids['open-unity'].disabled,false);
  assert.equal(game.ids['try-embed'].disabled,false);
  assert.equal(game.ids['direct-link'].href,config.unityPlayUrl);
  assert.notEqual(config.unityPlayUrl,publicURL,'Do not ship the synthetic fixture as the release');
  await game.ids['open-unity'].emit('click');
  assert.deepEqual(game.opened,[[config.unityPlayUrl,'_blank','noopener,noreferrer']]);
});

test('private editor links and deceptive external URLs fail closed', async () => {
  for (const url of [
    'https://spark.unity.com/editor/?draftId=private',
    'javascript:alert(1)',
    publicURL.replace('https:','http:'),
    publicURL.replace('play.unity.com','play.unity.com.evil.example'),
    publicURL.replace('play.unity.com','user:password@play.unity.com'),
    publicURL.replace('play.unity.com','play.unity.com:8443'),
    publicURL.replace('00000000-0000-4000-8000-000000000001','not-a-game-id'),
    publicURL+'?private=value', publicURL+'#private'
  ]) {
    const game = await setup({unityPlayUrl:url});
    assert.equal(game.ids['open-unity'].disabled,true,url);
    assert.equal(game.ids['try-embed'].disabled,true,url);
    assert.equal(game.ids['status'].classList.contains('error'),true,url);
    await game.ids['open-unity'].emit('click');
    await game.ids['try-embed'].emit('click');
    assert.equal(game.opened.length,0,url);
    assert.equal(game.ids['embed-host'].children.length,0,url);
    assert.equal(game.ids['direct-link'].href,undefined,url);
  }
});

test('configuration errors leave launch disabled and explain the failure', async () => {
  for (const [config,options] of [[{}, {networkError:true}], [{}, {httpError:true}], [[],{}], ['wrong',{}], [null,{}], [{unityPlayUrl:42},{}]]) {
    const game = await setup(config,options);
    assert.equal(game.ids['open-unity'].disabled,true);
    assert.equal(game.ids['try-embed'].disabled,true);
    assert.equal(game.ids['status'].classList.contains('error'),true);
    assert.ok(game.ids['status'].textContent.length>10);
  }
});

test('embedded mode uses only the verified URL and retains the full player', async () => {
  const game = await setup({unityPlayUrl:publicURL});
  await game.ids['try-embed'].emit('click');
  const frame = game.ids['embed-host'].children[0];
  assert.equal(frame.tagName,'IFRAME');
  assert.equal(frame.src,publicURL);
  assert.equal(frame.allowFullscreen,true);
  assert.equal(frame.allow,'autoplay; fullscreen; gamepad; cross-origin-isolated');
  assert.equal(frame.referrerPolicy,'no-referrer');
  assert.equal(game.ids['embed-section'].hidden,false);
  assert.equal(game.ids['open-unity'].disabled,false);
  await frame.emit('load');
  assert.match(game.ids['embed-status'].textContent,/page is open here/);
  assert.match(game.ids['embed-status'].textContent,/cannot start/);
  await game.ids['close-embed'].emit('click');
  assert.equal(game.ids['embed-host'].children.length,0);
  assert.equal(game.ids['embed-section'].hidden,true);
  assert.equal(game.ids['try-embed'].focused,true);
});

test('reopening embedded mode replaces the old frame instead of running duplicates', async () => {
  const game = await setup({unityPlayUrl:publicURL});
  await game.ids['try-embed'].emit('click');
  const prior = game.ids['embed-host'].children[0];
  await game.ids['try-embed'].emit('click');
  assert.equal(game.ids['embed-host'].children.length,1);
  assert.notEqual(game.ids['embed-host'].children[0],prior);
});

test('full screen failure leaves an explicit external-player fallback', async () => {
  const game = await setup({unityPlayUrl:publicURL});
  game.ids['embed-section'].requestFullscreen = async () => {throw new Error('Unavailable');};
  await game.ids['fullscreen'].emit('click');
  assert.match(game.ids['embed-status'].textContent,/Full screen is unavailable/);
  assert.equal(game.ids['open-unity'].disabled,false);
  assert.equal(game.ids['direct-link'].href,publicURL);
});

test('closing a fullscreen player exits fullscreen before removing its content', async () => {
  const game = await setup({unityPlayUrl:publicURL});
  await game.ids['try-embed'].emit('click');
  game.document.fullscreenElement = game.ids['embed-section'];
  game.document.exitFullscreen = async () => {
    assert.equal(game.ids['embed-section'].hidden,false);
    assert.equal(game.ids['embed-host'].children.length,1);
    game.document.fullscreenElement = null;
  };
  await game.ids['close-embed'].emit('click');
  assert.equal(game.document.fullscreenElement,null);
  assert.equal(game.ids['embed-host'].children.length,0);
  assert.equal(game.ids['embed-section'].hidden,true);
  assert.equal(game.ids['try-embed'].focused,true);
});

test('a failed fullscreen exit keeps the player visible and explains how to close it', async () => {
  const game = await setup({unityPlayUrl:publicURL});
  await game.ids['try-embed'].emit('click');
  game.document.fullscreenElement = game.ids['embed-section'];
  game.document.exitFullscreen = async () => {throw new Error('Unavailable');};
  await game.ids['close-embed'].emit('click');
  assert.equal(game.ids['embed-host'].children.length,1);
  assert.equal(game.ids['embed-section'].hidden,false);
  assert.match(game.ids['embed-status'].textContent,/Leave full screen with Esc/);
  assert.equal(game.ids['open-unity'].disabled,false);
});
