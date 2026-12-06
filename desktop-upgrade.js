/* Desktop discovery and opt-in, device-local shortcuts. No network requests. */
(function () {
  'use strict';
  const apps = APPS;
  const byId = new Map(apps.map(app => [app.id, app]));
  const storageKey = 'personfu-desktop-shortcuts-v1';
  const groups = [
    { id: 'all', label: 'All apps' },
    { id: 'games', label: 'Games', apps: ['nullsec', 'cyberworld', 'signalvault', 'membergrid'] },
    { id: 'world', label: 'Live world', apps: ['start', 'liveworld', 'skyops', 'now', 'live3d', 'satellites', 'cameras', 'intel', 'nasaascend', 'personfu'] },
    { id: 'projects', label: 'Learn + build', apps: ['training', 'projects', 'github', 'repoatlas', 'webatlas', 'nsa2026', 'cveintel', 'nasatmat', 'cissql', 'spywatch', 'cybercard', 'stonk', 'cyberflipper', 'cyberchef', 'discord'] },
    { id: 'services', label: 'Services', apps: ['members', 'pricing', 'services', 'shop', 'billing', 'rockreplicas'] },
    { id: 'pinned', label: 'Pinned' }
  ];
  const state = { category: 'all', query: '', view: 'icons', pins: new Set(), recent: [], remember: false };
  const elements = Object.fromEntries(['desktop-search', 'desktop-categories', 'desktop-result-count', 'desktop-total', 'desktop-remember', 'desktop-memory-note', 'desktop-recents', 'desktop-recent-items', 'desktop-view-icons', 'desktop-view-details', 'desktop-empty', 'desktop-reset', 'desktop-command', 'icon-grid'].map(id => [id, document.getElementById(id)]));
  if (Object.values(elements).some(element => !element)) return;

  function validIds(value) {
    return Array.isArray(value) ? [...new Set(value.filter(id => typeof id === 'string' && byId.has(id)))] : [];
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (saved && saved.version === 1 && saved.remember === true) {
      state.remember = true;
      state.pins = new Set(validIds(saved.pins));
      state.recent = validIds(saved.recent).slice(0, 5);
      state.view = saved.view === 'details' ? 'details' : 'icons';
    }
  } catch (_) { /* Browsing without local storage keeps everything in this tab. */ }

  function memoryNote(text) {
    elements['desktop-memory-note'].textContent = text || (state.remember ? 'Saved only on this device.' : 'Pins and recent apps stay in this tab.');
  }
  function persist(forget = false) {
    try {
      if (state.remember) localStorage.setItem(storageKey, JSON.stringify({ version: 1, remember: true, pins: [...state.pins], recent: state.recent, view: state.view }));
      else if (forget) localStorage.removeItem(storageKey);
      memoryNote();
    } catch (_) {
      state.remember = false;
      elements['desktop-remember'].checked = false;
      memoryNote('Remembered shortcuts could not be updated. Current changes stay in this tab.');
    }
  }
  function normalise(value) {
    return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function inGroup(app, category) {
    if (category === 'all') return true;
    if (category === 'pinned') return state.pins.has(app.id);
    return groups.find(group => group.id === category)?.apps.includes(app.id) || false;
  }
  function matches(app) {
    const words = normalise(state.query).trim().split(/\s+/).filter(Boolean);
    const haystack = normalise(app.label + ' ' + app.desc + ' ' + app.id);
    return inGroup(app, state.category) && words.every(word => haystack.includes(word));
  }
  function labelElement(tag, text, className) {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }
  function categoryButtons() {
    elements['desktop-categories'].replaceChildren(...groups.map(group => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'desktop-category';
      button.dataset.category = group.id;
      button.setAttribute('aria-pressed', String(state.category === group.id));
      button.append(document.createTextNode(group.label), labelElement('span', String(apps.filter(app => inGroup(app, group.id)).length)));
      button.addEventListener('click', () => {
        state.category = group.id;
        render();
        elements['desktop-categories'].querySelector('[data-category="' + group.id + '"]').focus();
      });
      return button;
    }));
  }
  function shortcut(app) {
    const card = document.createElement('div');
    card.className = 'desktop-shortcut';
    card.dataset.appId = app.id;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon';
    button.setAttribute('aria-label', app.label + ' — open application');
    button.title = app.label + ' — ' + app.desc + ' — double-click on desktop or tap once on touch';
    button.append(labelElement('span', app.icon, 'icon-img'), labelElement('span', app.label, 'icon-label'), labelElement('span', app.desc, 'shortcut-description'));
    const singleTap = () => window.matchMedia('(pointer:coarse)').matches || window.innerWidth <= 720;
    button.addEventListener('dblclick', () => { if (!singleTap()) openApp(app); });
    button.addEventListener('click', event => {
      elements['icon-grid'].querySelectorAll('.icon.selected').forEach(item => item.classList.remove('selected'));
      button.classList.add('selected');
      if (singleTap() || event.detail === 0) openApp(app);
    });
    button.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) openApp(app);
      }
    });
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'shortcut-pin';
    pin.textContent = state.pins.has(app.id) ? '✦' : '☆';
    pin.setAttribute('aria-pressed', String(state.pins.has(app.id)));
    pin.setAttribute('aria-label', (state.pins.has(app.id) ? 'Unpin ' : 'Pin ') + app.label);
    pin.title = (state.pins.has(app.id) ? 'Unpin ' : 'Pin ') + app.label;
    pin.addEventListener('click', () => {
      if (state.pins.has(app.id)) state.pins.delete(app.id); else state.pins.add(app.id);
      persist();
      render();
      const target = [...elements['icon-grid'].querySelectorAll('.desktop-shortcut')].find(item => item.dataset.appId === app.id);
      if (target) target.querySelector('.shortcut-pin').focus();
      else elements['desktop-categories'].querySelector('[data-category="pinned"]').focus();
    });
    card.append(button, pin);
    return card;
  }
  function renderRecent() {
    const focusedAppId = document.activeElement?.closest('.recent-app')?.dataset.appId;
    elements['desktop-recents'].hidden = state.recent.length === 0;
    elements['desktop-recent-items'].replaceChildren(...state.recent.slice(0, 4).map(id => {
      const app = byId.get(id);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'recent-app';
      button.dataset.appId = app.id;
      button.title = app.desc;
      button.append(labelElement('span', app.icon), labelElement('span', app.label));
      button.addEventListener('click', () => openApp(app));
      return button;
    }));
    if (focusedAppId) [...elements['desktop-recent-items'].children].find(button => button.dataset.appId === focusedAppId)?.focus();
  }
  function render() {
    const results = apps.filter(matches);
    categoryButtons();
    elements['icon-grid'].dataset.view = state.view;
    elements['icon-grid'].replaceChildren(...results.map(shortcut));
    elements['desktop-empty'].hidden = results.length !== 0;
    elements['desktop-result-count'].textContent = results.length + (results.length === 1 ? ' application' : ' applications') + (state.query.trim() ? ' matching “' + state.query.trim() + '”' : ' in this view');
    elements['desktop-total'].textContent = apps.length + ' DESTINATIONS';
    elements['desktop-view-icons'].setAttribute('aria-pressed', String(state.view === 'icons'));
    elements['desktop-view-details'].setAttribute('aria-pressed', String(state.view === 'details'));
    elements['desktop-remember'].checked = state.remember;
    renderRecent();
  }
  elements['desktop-search'].addEventListener('input', event => { state.query = event.target.value; render(); });
  elements['desktop-search'].addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      const first = apps.find(matches);
      if (first) { event.preventDefault(); openApp(first); }
    } else if (event.key === 'Escape') {
      elements['desktop-search'].value = ''; state.query = ''; render();
    } else if (event.key === 'ArrowDown') {
      const first = elements['icon-grid'].querySelector('.icon');
      if (first) { event.preventDefault(); first.focus(); }
    }
  });
  elements['desktop-command'].addEventListener('click', event => {
    event.stopPropagation();
    toggleStart(true);
  });
  elements['desktop-remember'].addEventListener('change', event => { state.remember = event.target.checked; persist(!state.remember); });
  for (const view of ['icons', 'details']) elements['desktop-view-' + view].addEventListener('click', () => { state.view = view; persist(); render(); });
  elements['desktop-reset'].addEventListener('click', () => {
    state.category = 'all'; state.query = ''; elements['desktop-search'].value = ''; render(); elements['desktop-search'].focus();
  });
  elements['desktop-categories'].addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const buttons = [...elements['desktop-categories'].querySelectorAll('button')];
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    event.preventDefault(); buttons[(index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length].focus();
  });
  const menuSearch = document.getElementById('sm-search');
  const menuItems = document.getElementById('sm-items');
  const visibleMenuItems = () => [...menuItems.querySelectorAll('.sm-item')].filter(item => item.style.display !== 'none');
  menuSearch.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { const first = visibleMenuItems()[0]; if (first) { event.preventDefault(); first.focus(); } }
  });
  menuItems.addEventListener('keydown', event => {
    const items = visibleMenuItems();
    const index = items.indexOf(event.target.closest('.sm-item'));
    if (index < 0 || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'ArrowUp' && index === 0) { menuSearch.focus(); return; }
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  });
  document.addEventListener('keydown', event => {
    const typing = event.target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) || event.target.isContentEditable);
    if (!typing && event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); elements['desktop-search'].focus(); }
    if (event.key === 'Escape' && event.target.closest('#start-menu')) document.getElementById('start-btn').focus();
  });
  document.querySelectorAll('[data-desktop-launch]').forEach(link => link.addEventListener('click', () => {
    const app = byId.get(link.dataset.desktopLaunch);
    if (app) recordLaunch(app);
  }));
  function recordLaunch(app) {
    if (!app || !byId.has(app.id)) return;
    state.recent = [app.id, ...state.recent.filter(id => id !== app.id)].slice(0, 5);
    persist(); renderRecent();
  }
  window.PersonfuDesktop = Object.freeze({ recordLaunch });
  memoryNote(); render();
}());
