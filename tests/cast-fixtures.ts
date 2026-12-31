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

// The receiver page loads the CAF receiver framework from Google; the specs answer that request with a stand-in.
export const receiverScript = 'https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js**';

export const fakeReceiverSdk = `(() => {
  const handlers = { message: {} };
  const fake = { sent: [], options: null, stopped: false, senders: [],
    connect(id) { fake.senders.push(id); (handlers.senderconnected || []).forEach(fn => fn({ senderId: id })); },
    disconnect(id) { fake.senders = fake.senders.filter(sender => sender !== id); (handlers.senderdisconnected || []).forEach(fn => fn({ senderId: id })); },
    message(ns, senderId, data) { handlers.message[ns]({ data, senderId }); },
    namespaces() { return Object.keys(handlers.message); } };
  const context = {
    setLoggerLevel() {},
    addCustomMessageListener(ns, listener) { handlers.message[ns] = listener; },
    addEventListener(type, listener) { (handlers[type] = handlers[type] || []).push(listener); },
    sendCustomMessage(ns, senderId, data) { fake.sent.push({ ns, senderId, data }); },
    getSenders() { return fake.senders.map(id => ({ id })); },
    start(options) { fake.options = options; },
    stop() { fake.stopped = true; },
  };
  window.cast = { framework: {
    CastReceiverContext: { getInstance: () => context },
    CastReceiverOptions: function () {},
    LoggerLevel: { ERROR: 4 },
    system: { EventType: { READY: 'ready', SENDER_CONNECTED: 'senderconnected', SENDER_DISCONNECTED: 'senderdisconnected' }, MessageType: { JSON: 'JSON' } },
  } };
  window.__fakeCast = fake;
})();`;
