// The start page's script (the party kit): play here, or be a controller. A TV this phone joined before that's on right
// now: offer to join it, and go there by itself after a few seconds.
for (const k in window.THEME.vars) document.body.style.setProperty('--' + k, window.THEME.vars[k]);
const ua = navigator.userAgent, ipad = /iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1, tablet = ipad || /Android/.test(ua) && !/Mobile/.test(ua);
document.getElementById('here').textContent = 'Play on this ' + (ipad ? 'iPad' : tablet ? 'tablet' : 'phone');
try {
  const tv = JSON.parse(localStorage.getItem(window.THEME.id + '-c-tv'));
  if (tv && tv.name) document.getElementById('tv').textContent = 'Connects to ' + tv.name;
  if (tv && tv.secret && window.hhFind && window.RTCPeerConnection && crypto.subtle) hhFind(tv.secret, 5000).then(f => {
    if (!f) return;
    const box = document.getElementById('found'); let n = 5, t = 0;
    const tick = () => { document.getElementById('join').textContent = '🎮 Join as a controller (' + n + ')'; if (n-- <= 0) location.href = 'controller.html'; else t = setTimeout(tick, 1000); };
    document.getElementById('foundName').textContent = (f.name || tv.name) + ' is playing ' + window.THEME.name;
    box.hidden = false; tick();
    document.getElementById('join').onclick = () => { location.href = 'controller.html'; };
    document.getElementById('stay').onclick = () => { clearTimeout(t); box.hidden = true; };
  });
} catch (e) {}
