(function () {
  'use strict';

  const byId = id => document.getElementById(id);
  const openButton = byId('open-unity');
  const embedButton = byId('try-embed');
  const status = byId('status');
  const launchNote = byId('launch-note');
  const directLink = byId('direct-link');
  let publicGameURL = null;

  function validatedUnityPlayURL(value) {
    if (value === null || value === undefined) return null;
    if (typeof value !== 'string' || value.length > 512) throw new Error('The public game link is not configured correctly.');
    const url = new URL(value);
    const gamePath = /^\/en\/games\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/[a-z0-9_-]+)?\/?$/i;
    if (url.protocol !== 'https:' || url.hostname !== 'play.unity.com' || url.port ||
        url.username || url.password || url.search || url.hash || !gamePath.test(url.pathname)) {
      throw new Error('The public game link must be an HTTPS Unity Play game page.');
    }
    return url.href;
  }

  function unavailable(message, isError) {
    publicGameURL = null;
    openButton.disabled = true;
    embedButton.disabled = true;
    directLink.hidden = true;
    directLink.removeAttribute('href');
    status.textContent = message;
    status.classList.toggle('error', Boolean(isError));
    launchNote.textContent = 'The launch controls will be enabled when the public game link is available.';
  }

  openButton.addEventListener('click', () => {
    if (!publicGameURL || openButton.disabled) return;
    window.open(publicGameURL, '_blank', 'noopener,noreferrer');
  });

  embedButton.addEventListener('click', () => {
    if (!publicGameURL || embedButton.disabled) return;
    const section = byId('embed-section');
    const frame = document.createElement('iframe');
    frame.title = 'NULLSEC on Unity Play';
    frame.src = publicGameURL;
    frame.allow = 'autoplay; fullscreen; gamepad; cross-origin-isolated';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'no-referrer';
    frame.addEventListener('load', () => {
      byId('embed-status').textContent = 'Unity Play’s page is open here. Use Play NULLSEC if the game cannot start in this frame.';
    });
    frame.addEventListener('error', () => {
      byId('embed-status').textContent = 'The embedded page could not load. Use Play NULLSEC for the full-window player.';
    });
    byId('embed-status').textContent = 'Opening the Unity Play page…';
    byId('embed-host').replaceChildren(frame);
    section.hidden = false;
    section.scrollIntoView({ block: 'start' });
  });

  byId('close-embed').addEventListener('click', async () => {
    const section = byId('embed-section');
    if (document.fullscreenElement && section.contains(document.fullscreenElement)) {
      try {
        await document.exitFullscreen();
      } catch (_) {
        byId('embed-status').textContent = 'Leave full screen with Esc, then close the player. Play NULLSEC opens the separate Unity Play page.';
        return;
      }
    }
    byId('embed-host').replaceChildren();
    section.hidden = true;
    embedButton.focus();
  });

  byId('fullscreen').addEventListener('click', async () => {
    try {
      await byId('embed-section').requestFullscreen();
    } catch (_) {
      byId('embed-status').textContent = 'Full screen is unavailable in this browser. Play NULLSEC opens the full-window player.';
    }
  });

  async function configure() {
    try {
      const response = await fetch('config.json', { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error('The public game configuration could not be loaded.');
      const config = await response.json();
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('The public game configuration is invalid.');
      const url = validatedUnityPlayURL(config.unityPlayUrl);
      if (!url) {
        unavailable('The public NULLSEC release is being prepared.', false);
        return;
      }
      publicGameURL = url;
      openButton.disabled = false;
      embedButton.disabled = false;
      directLink.href = url;
      directLink.hidden = false;
      status.textContent = 'NULLSEC’s public Unity Play release is ready to open.';
      status.classList.remove('error');
      launchNote.textContent = 'Play NULLSEC opens Unity Play in a separate tab. The optional player below keeps this page open.';
    } catch (error) {
      unavailable(error && error.message || 'The public game link is currently unavailable.', true);
    }
  }

  configure();
}());
