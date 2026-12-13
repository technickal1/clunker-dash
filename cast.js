// Casting a game to a TV with Google Cast. The same file sits in every game of the family party kit.
//
// The TV side (a Cast receiver page) tells each phone that casts it how to reach the game's room: { secret, name }.
// The phone side stores that the way its controller already does and connects through link.js, so the phone that
// casts becomes the first controller and everyone else joins with the code on the TV.
// Casting works from Chrome on Android and on computers. iPhones and iPads can't cast a web page, but can join by code.
(() => {
  const NS = 'urn:x-cast:party.link';

  /** TV side. info() gives { secret, name } once the game's room is open, or null until then. */
  window.hhCastReceiver = info => {
    if (!window.cast || !cast.framework) return false;
    const ctx = cast.framework.CastReceiverContext.getInstance();
    const tell = (to, tries = 0) => {
      const i = info();
      if (i) ctx.sendCustomMessage(NS, to, i);
      else if (tries < 60) setTimeout(() => tell(to, tries + 1), 500);
    };
    ctx.addCustomMessageListener(NS, e => tell(e.senderId));
    const o = new cast.framework.CastReceiverOptions();
    o.disableIdleTimeout = true; // a game has no video playing, and must not be closed for it
    o.skipPlayersLoad = true;
    o.customNamespaces = { [NS]: cast.framework.system.MessageType.JSON };
    ctx.start(o);
    return true;
  };

  /**
   * Phone side. Shows button (hidden until a Cast device is on the Wi-Fi); a tap picks a TV and starts the game there.
   * joined({ secret, name }) runs when the TV answers, also when this phone comes back to a game it cast earlier.
   */
  window.hhCastSender = (appId, button, joined) => {
    button.hidden = true;
    let asked = null;
    const ask = s => {
      if (!s || asked === s) return;
      asked = s;
      s.addMessageListener(NS, (ns, text) => { try { const o = JSON.parse(text); if (o && typeof o.secret === 'string') joined(o); } catch {} });
      s.sendMessage(NS, { want: 'join' }).catch(() => {});
    };
    window.__onGCastApiAvailable = ok => {
      if (!ok) return;
      const F = cast.framework, c = F.CastContext.getInstance();
      c.setOptions({ receiverApplicationId: appId, autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED });
      const seen = () => { button.hidden = c.getCastState() === F.CastState.NO_DEVICES_AVAILABLE; };
      c.addEventListener(F.CastContextEventType.CAST_STATE_CHANGED, seen); seen();
      c.addEventListener(F.CastContextEventType.SESSION_STATE_CHANGED, e => {
        if (e.sessionState === F.SessionState.SESSION_STARTED || e.sessionState === F.SessionState.SESSION_RESUMED) ask(c.getCurrentSession());
      });
      button.addEventListener('click', () => { const s = c.getCurrentSession(); if (s) { asked = null; ask(s); } else c.requestSession().catch(() => {}); });
      ask(c.getCurrentSession());
    };
    const s = document.createElement('script');
    s.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
    document.head.append(s);
  };
})();
