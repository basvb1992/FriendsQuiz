// Shared by the Chromecast and start-up guide specs: the sender script URL Playwright intercepts and a stand-in for the Google Cast sender SDK.
export const namespace = 'urn:x-cast:app.roundmates.pairing';
export const senderScript = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js**';

export const fakeSenderSdk = `(() => {
  const fake = window.__fakeSender = { options: null, sent: [], ended: [], requested: 0, device: 'Woonkamer', outcome: 'ok', resolves: false, session: 'now', listeners: {} };
  let session = null;
  const current = { getCastDevice: () => ({ friendlyName: fake.device }),
    sendMessage: async (ns, message) => { fake.sent.push({ ns, message }); },
    addMessageListener: (ns, listener) => { fake.listeners[ns] = listener; },
    removeMessageListener: ns => { delete fake.listeners[ns]; } };
  const context = {
    setOptions: options => { fake.options = options; },
    // outcome is an error code that is either thrown or, like the real CAF sender does for a closed picker, resolved.
    // session says when getCurrentSession() starts returning the session: at once, 20 ms later (with a state event) or never.
    requestSession: async () => {
      fake.requested++;
      if (fake.outcome !== 'ok') { if (fake.resolves) return fake.outcome; throw fake.outcome; }
      if (fake.session === 'now') session = current;
      else if (fake.session === 'soon') setTimeout(() => { session = current; fake.listeners.sessionstatechanged({ sessionState: 'SESSION_STARTED' }); }, 20);
    },
    getCurrentSession: () => session,
    endCurrentSession: stop => { fake.ended.push(stop); session = null; },
    addEventListener: (type, listener) => { fake.listeners[type] = listener; },
    removeEventListener: type => { delete fake.listeners[type]; },
  };
  window.chrome = window.chrome || {};
  window.chrome.cast = { AutoJoinPolicy: { PAGE_SCOPED: 'page_scoped' } };
  window.cast = { framework: { CastContext: { getInstance: () => context },
    CastContextEventType: { SESSION_STATE_CHANGED: 'sessionstatechanged' },
    SessionState: { SESSION_STARTED: 'SESSION_STARTED', SESSION_RESUMED: 'SESSION_RESUMED', SESSION_ENDED: 'SESSION_ENDED' } } };
  setTimeout(() => window.__onGCastApiAvailable && window.__onGCastApiAvailable(true), 0);
})();`;
