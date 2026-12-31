// A Chromium without cascade layers (before version 99) cannot show the quiz view. Such a Chromecast says so on
// screen and tells the sender, which then explains how to cast a Chrome tab instead. ES5 only, on purpose.
// A file rather than an inline script so the Content-Security-Policy keeps script-src free of 'unsafe-inline'.
(function () {
  if (typeof window.CSSLayerBlockRule !== "undefined") return;
  window.__castUnsupported = true;
  var namespace = "urn:x-cast:app.roundmates.pairing";
  var language = String(navigator.language || "nl").slice(0, 2).toLowerCase();
  if (language !== "en" && language !== "es") language = "nl";
  var notice = document.getElementById("cast-legacy");
  var blocks = notice.children;
  for (var i = 0; i < blocks.length; i++) blocks[i].hidden = blocks[i].getAttribute("lang") !== language;
  notice.hidden = false;
  document.documentElement.className += " cast-legacy";
  document.documentElement.lang = language;

  var script = document.createElement("script");
  script.src = "https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js";
  script.onload = function () {
    try {
      var framework = window.cast.framework;
      var context = framework.CastReceiverContext.getInstance();
      var reply = function (event) {
        try {
          context.sendCustomMessage(namespace, event && event.senderId, { type: "status", state: "unsupported" });
        } catch (error) { /* the sender is gone */ }
      };
      var registered = false;
      var register = function () {
        if (registered) return;
        try { context.addCustomMessageListener(namespace, reply); registered = true; } catch (error) { /* retried on READY */ }
      };
      register();
      context.addEventListener(framework.system.EventType.READY, register);
      context.addEventListener(framework.system.EventType.SENDER_CONNECTED, reply);
      var options = new framework.CastReceiverOptions();
      options.customNamespaces = {};
      options.customNamespaces[namespace] = framework.system.MessageType.JSON;
      options.skipPlayersLoad = true;
      options.statusText = "Roundmates";
      context.start(options);
    } catch (error) { /* the notice stays on screen */ }
  };
  document.head.appendChild(script);
})();
