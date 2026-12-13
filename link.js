// How an installed controller on a phone finds the TV and talks to it.
//
// A page from a secure site may not open a plain connection to a TV, so the two meet through a public message relay:
// the phone posts an offer to a room, the TV answers, and from then on they talk directly over the home Wi-Fi (WebRTC
// with local addresses only, so a phone on another network can't get in). The room is named by the four digits on the
// TV, or after the first time by a long secret the TV hands over. Everything posted there is encrypted with a key made
// from the same digits or secret, and the room's name says nothing about what it is for.
(() => {
  const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const text = new TextEncoder(), untext = new TextDecoder();
  const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
  const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

  async function room(words) {
    const from = await crypto.subtle.importKey('raw', text.encode(words), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text.encode('rust-to-rocket-room-1') /* first name, kept: phones and TV must match */, iterations: 60000 }, from, 384));
    const key = await crypto.subtle.importKey('raw', bits.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return {
      name: 'r/' + hex(bits.slice(0, 16)),
      async lock(o) { const iv = crypto.getRandomValues(new Uint8Array(12)); return join(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, text.encode(JSON.stringify(o))))); },
      async open(b) { try { return JSON.parse(untext.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12)))); } catch { return null; } },
    };
  }

  /** Just enough MQTT 3.1.1 to listen to some topics and post to others, on every relay at once. */
  function relay(topics, heard) {
    const size = n => { const out = []; do { out.push(n % 128 | (n > 127 ? 128 : 0)); n = n >> 7; } while (n); return out; };
    const str = s => { const b = text.encode(s); return join([b.length >> 8, b.length & 255], b); };
    const packet = (type, ...parts) => { const body = join(...parts); return join([type], size(body.length), body); };
    let over = false;
    const lines = RELAYS.map(url => {
      const line = { up: false, ws: null, wait: 1000 };
      const start = () => {
        if (over) return;
        let left = new Uint8Array(0), beat = 0;
        const ws = line.ws = new WebSocket(url, 'mqtt');
        ws.binaryType = 'arraybuffer';
        ws.onopen = () => ws.send(packet(0x10, str('MQTT'), [4, 2, 0, 60], str(random(10))));
        ws.onmessage = e => {
          left = join(left, new Uint8Array(e.data));
          for (;;) {
            let n = 0, shift = 0, at = 1;
            do { if (at >= left.length) return; n |= (left[at] & 127) << shift; shift += 7; } while (left[at++] & 128);
            if (left.length < at + n) return;
            const type = left[0] >> 4, body = left.slice(at, at + n);
            left = left.slice(at + n);
            if (type === 2 && body[1] === 0) ws.send(packet(0x82, [0, 1], ...topics.flatMap(t => [str(t), [0]])));
            if (type === 9) { line.up = true; line.wait = 1000; beat = setInterval(() => ws.readyState === 1 && ws.send(Uint8Array.of(0xc0, 0)), 40000); onup(line); }
            if (type === 3) { const l = body[0] << 8 | body[1]; heard(untext.decode(body.slice(2, 2 + l)), body.slice(2 + l)); }
          }
        };
        ws.onclose = () => { line.up = false; clearInterval(beat); if (!over) setTimeout(start, line.wait = Math.min(line.wait * 2, 60000)); };
      };
      start();
      return line;
    });
    let onup = () => {};
    return {
      whenUp(f) { onup = f; lines.filter(l => l.up).forEach(f); },
      post(topic, body, only) { for (const l of only ? [only] : lines) if (l.up) l.ws.send(packet(0x30, str(topic), body)); },
      close() { over = true; for (const l of lines) l.ws.close(); },
    };
  }

  // Only addresses on a home network, so neither side ever reaches out to someone who merely guessed a code.
  const home = sdp => sdp.split(/\r?\n/).filter(l => !l.startsWith('a=candidate') || /\.local$|^(10|192\.168|172\.(1[6-9]|2\d|3[01])|169\.254)\./.test(l.split(' ')[4])).join('\r\n');

  // Waits for this device's own addresses, which take a moment, so one message each way is enough.
  const gathered = pc => new Promise(done => { if (pc.iceGatheringState === 'complete') return done(); pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && done()); setTimeout(done, 1200); });

  /**
   * The TV's side. to = { code, secret, name, address(), open(n), heard(n, text), gone(n) }; n numbers the phones.
   */
  window.hhHost = async to => {
    const rooms = await Promise.all([to.code, to.secret].map(room)), phones = new Map(), answers = new Map();
    let count = 0, over = false;
    const end = p => { if (p.done) return; p.done = true; clearInterval(p.watch); p.pc.close(); phones.delete(p.n); if (p.opened) to.gone(p.n); };
    async function answer(o) {
      for (const p of phones.values()) if (p.id === o.id) end(p);
      if (phones.size >= 12) return null;
      const pc = new RTCPeerConnection({ iceServers: [] }), p = { n: ++count, id: o.id, pc, at: performance.now(), opened: false };
      phones.set(p.n, p);
      p.watch = setInterval(() => { if (performance.now() - p.at > (p.opened ? 7000 : 15000)) end(p); }, 1000);
      pc.onconnectionstatechange = () => { if (/failed|closed/.test(pc.connectionState)) end(p); };
      pc.ondatachannel = ({ channel }) => {
        channel.onmessage = e => {
          p.at = performance.now();
          if (typeof e.data !== 'string' || e.data.length > 512) return;
          if (e.data.startsWith('P ')) return p.main && p.main.readyState === 'open' && p.main.send(e.data);
          if (p.opened) to.heard(p.n, e.data);
        };
        if (channel.label !== 'main') return;
        p.main = channel;
        channel.onclose = () => end(p);
        const ready = () => { if (p.opened) return; p.opened = true; channel.send('S ' + JSON.stringify({ secret: to.secret, name: to.name })); to.open(p.n); };
        if (channel.readyState === 'open') ready(); else channel.onopen = ready;
      };
      await pc.setRemoteDescription({ type: 'offer', sdp: home(o.sdp) });
      await pc.setLocalDescription();
      await gathered(pc);
      // Browsers hide their address behind a made-up .local name that not every network can look up. The TV's is on its screen anyway.
      const ip = to.address();
      return { sdp: home(ip ? pc.localDescription.sdp.replace(/[0-9a-f-]{36}\.local/g, ip) : pc.localDescription.sdp) };
    }
    // The fallback: a device that got the TV's answer but can't reach it directly (another part of the network, or a
    // device that blocks local links) talks through the relay instead, still encrypted, a little slower.
    const viaRelay = new Map(); // try tag -> phone
    function relayed(r, o) {
      let p = viaRelay.get(o.try);
      if (!p) {
        if (!o.hello) return;
        for (const q of phones.values()) if (q.id === o.id) end(q);
        if (phones.size >= 12) return;
        let chain = Promise.resolve(), sq = 0;
        p = { n: ++count, id: o.id, at: performance.now(), opened: false, relay: true, q: 0, pc: { close: () => viaRelay.delete(o.try) } };
        // in order, each numbered once, on both relays (the phone drops what it has already had)
        p.main = { readyState: 'open', send: t => { const q = ++sq; chain = chain.then(async () => mail.post(r.name + '/' + o.try, await r.lock({ q, m: t }))).catch(() => {}); } };
        phones.set(p.n, p); viaRelay.set(o.try, p);
        p.watch = setInterval(() => { if (performance.now() - p.at > 9000) end(p); }, 1000);
        p.opened = true; p.main.send('S ' + JSON.stringify({ secret: to.secret, name: to.name })); to.open(p.n);
      }
      if (!(o.q > p.q)) return; p.q = o.q; p.at = performance.now();
      const t = o.m; if (typeof t !== 'string' || t.length > 512) return;
      if (t.startsWith('P ')) return p.main.send(t);
      if (t === 'H') return;
      if (t === 'X') return end(p); // the phone left
      to.heard(p.n, t);
    }
    const mail = relay(rooms.map(r => r.name + '/tv'), async (topic, body) => {
      const r = rooms.find(q => topic === q.name + '/tv'), o = r && await r.open(body);
      if (!over && o && typeof o.try === 'string' && /^[a-z0-9]{6,24}$/.test(o.id) && Number.isInteger(o.q)) return relayed(r, o);
      // a phone asking whether this TV is on (hhFind): just say so, nothing is opened
      if (!over && o && typeof o.probe === 'string' && /^[a-z0-9]{6,24}$/.test(o.probe)) return mail.post(r.name + '/' + o.probe, await r.lock({ here: 1, name: to.name }));
      if (over || !o || !/^[a-z0-9]{6,24}$/.test(o.id) || typeof o.sdp !== 'string' || typeof o.try !== 'string') return;
      // the same offer comes over every relay, and again until it is answered
      if (!answers.has(o.try)) { answers.set(o.try, answer(o).catch(() => null)); if (answers.size > 40) answers.delete(answers.keys().next().value); }
      const a = await answers.get(o.try);
      if (a && !over) mail.post(r.name + '/' + o.try, await r.lock(a));
    });
    return {
      send(n, t) { const p = phones.get(n); if (p && p.main && p.main.readyState === 'open') p.main.send(t); },
      drop(n) { const p = phones.get(n); if (p) end(p); },
      close() { over = true; for (const p of [...phones.values()]) end(p); mail.close(); },
    };
  };

  /** Is the TV with this secret (or code) on right now? Resolves { name } when it answers, or null after ms. Opens no
   * link and takes no seat: the start page uses it to offer to join a TV that is already playing. */
  window.hhFind = (words, ms = 4000) => new Promise(done => {
    let mail = null, again = 0, over = false;
    const finish = v => { if (over) return; over = true; clearInterval(again); clearTimeout(late); if (mail) mail.close(); done(v); };
    const late = setTimeout(() => finish(null), ms);
    (async () => {
      const r = await room(words), tag = random(8), ask = await r.lock({ probe: tag });
      if (over) return;
      mail = relay([r.name + '/' + tag], async (topic, body) => { const a = await r.open(body); if (a && a.here) finish({ name: typeof a.name === 'string' ? a.name.slice(0, 40) : 'TV' }); });
      mail.whenUp(line => mail.post(r.name + '/tv', ask, line));
      again = setInterval(() => mail.post(r.name + '/tv', ask), 1000);
    })().catch(() => finish(null));
  });

  /** Party kit standard (Nick, 2026-12-13): every couch game offers these two ways to play, picked before a round
   * with more than one player, Teamwork first. Teamwork: one shared game (coins, garage, goal), anyone can buy, and
   * the players' results add up to a team total with a team best. Rivals: each person's own progress, and the best
   * result wins. The TV and the phones show the same pick, with these names and words. See kit/README.md. */
  window.hhModes = {
    def: 'team',
    list: [
      { id: 'team', name: 'Teamwork', icon: '🤝', line: 'One garage, coins together. Beat your team best!' },
      { id: 'rivals', name: 'Rivals', icon: '🏁', line: 'Your own garage. The longest run wins!' },
    ],
    of: id => window.hhModes.list.find(m => m.id === id) || window.hhModes.list[0],
  };

  /** The phone's side: looks like a WebSocket to the page. onsaved gets the TV's secret and name for next time. */
  window.hhDial = (words, id, onsaved) => {
    // stage, for the page to say what went wrong: 'start', 'relay' (a message relay reached), 'answered' (the TV
    // answered, so the code was right, but the direct Wi-Fi link didn't come up), 'open'
    const s = { readyState: 0, onopen: null, onmessage: null, onclose: null, stage: 'start' };
    let pc, mail, main, fast, again = 0, last = 0, aim = '', fallback = 0, up = null, pend = {}, flush = 0;
    const end = () => { if (s.readyState === 3) return; if (s.via === 'relay' && up) try { up('X'); } catch {} s.readyState = 3; clearInterval(again); clearTimeout(late); clearTimeout(last); clearTimeout(fallback); if (pc) pc.close(); setTimeout(() => mail && mail.close(), 300); if (s.onclose) s.onclose(); };
    const late = setTimeout(end, 12000);
    s.close = end;
    // Steering is worth sending only once: a lost step is already out of date. The last one is repeated so it can't be lost.
    s.send = t => {
      if (s.readyState !== 1) return;
      if (up) { // through the relay: steering at most 15 times a second (the latest wins), the rest as it comes
        if (/^[AY] /.test(t)) { pend[t[0]] = t; if (!flush) flush = setTimeout(() => { flush = 0; for (const k in pend) up(pend[k]); pend = {}; }, 66); return; }
        return up(t);
      }
      if (t.startsWith('A ')) { aim = t; clearTimeout(last); last = setTimeout(() => s.readyState === 1 && main.send(aim), 90); if (fast.readyState === 'open') return fast.send(t); }
      main.send(t);
    };
    (async () => {
      const r = await room(words), tag = random(8);
      pc = new RTCPeerConnection({ iceServers: [] });
      main = pc.createDataChannel('main'); fast = pc.createDataChannel('fast', { ordered: true, maxRetransmits: 0 });
      main.onopen = () => { if (up) return; s.stage = 'open'; s.via = 'wifi'; clearTimeout(late); clearTimeout(fallback); clearInterval(again); mail.close(); s.readyState = 1; if (s.onopen) s.onopen(); };
      main.onclose = end;
      main.onmessage = e => { if (e.data.startsWith('S ')) onsaved(JSON.parse(e.data.slice(2))); else if (s.onmessage) s.onmessage(e); };
      pc.onconnectionstatechange = () => { if (/failed|closed/.test(pc.connectionState) && !up) end(); };
      pc.oniceconnectionstatechange = () => { s.ice = pc.iceConnectionState; };
      await pc.setLocalDescription();
      await gathered(pc);
      if (s.readyState === 3) return;
      const offer = await r.lock({ id, try: tag, sdp: pc.localDescription.sdp });
      // The TV answered but the direct link isn't up after a few seconds: go through the relay instead.
      let q = 0, got = 0, chain = Promise.resolve();
      const viaRelay = () => {
        if (s.readyState !== 0) return;
        s.via = 'relay'; s.stage = 'open'; clearTimeout(late); clearInterval(again); main.onclose = null; pc.close();
        up = t => { const n = ++q; chain = chain.then(async () => mail.post(r.name + '/tv', await r.lock({ id, try: tag, q: n, m: t, hello: n === 1 ? 1 : undefined }))).catch(() => {}); };
        up('H'); // hello: the TV opens a seat for this phone
        s.readyState = 1; if (s.onopen) s.onopen();
      };
      mail = relay([r.name + '/' + tag], async (topic, body) => {
        const a = await r.open(body);
        if (a && Number.isInteger(a.q)) { // a message from the TV, through the relay
          if (!up || a.q <= got || typeof a.m !== 'string') return; got = a.q;
          if (a.m.startsWith('S ')) onsaved(JSON.parse(a.m.slice(2))); else if (s.onmessage) s.onmessage({ data: a.m });
          return;
        }
        // (the answer comes over both relays, often at the same moment: only the first is used. Using the second too
        // failed with "wrong state" and closed the link, which looked like a direct link that never came up.)
        if (a && a.sdp && !s.answered && pc.signalingState === 'have-local-offer') {
          s.answered = true; clearTimeout(fallback); fallback = setTimeout(viaRelay, 4000);
          s.stage = 'answered'; clearInterval(again);
          // what the TV offered to be reached on, for the page to show if the direct link fails
          const at = home(a.sdp).split(/\r?\n/).filter(l => l.startsWith('a=candidate')).map(l => l.split(' ')[4]);
          s.tvAt = at.find(x => /^\d/.test(x)) || (at.length ? 'a .local name' : 'no address');
          await pc.setRemoteDescription({ type: 'answer', sdp: home(a.sdp) }).catch(end);
        }
      });
      mail.whenUp(line => { if (s.stage === 'start') s.stage = 'relay'; mail.post(r.name + '/tv', offer, line); });
      again = setInterval(() => mail.post(r.name + '/tv', offer), 2500);
    })().catch(end);
    return s;
  };
})();
