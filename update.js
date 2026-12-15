// "New update waiting!" for the web and the installed app (PWA). Each publish writes version.json (this build's
// version and the top lines of tv/update-notes.txt) and stamps the same version into RR_BUILD on the pages. When the
// app comes back to the front, and every few minutes, it asks for version.json; if a newer game is out it shows a
// card with what's new and an "Update now" button (only between runs, never mid-run). The TV app has its own update screen.
'use strict';
(() => {
  const mine = window.RR_BUILD;
  if (!mine || mine === 'dev' || window.rrTV || window.rrApp || window.parent !== window || !window.fetch) return;
  let shown = null, later = '', box = null;
  const inRun = () => { const m = window.rrDebug?.S?.mode; return m === 'run' || m === 'stop' || m === 'aim'; };
  async function check() {
    if (document.hidden) return;
    let info; try { const r = await fetch('version.json', { cache: 'no-store' }); if (!r.ok) return; info = await r.json(); } catch { return; }
    if (!info?.v || info.v === mine || info.v === later) return;
    if (inRun()) { setTimeout(check, 4000); return; } // wait for the run to end
    show(info);
  }
  function show(info) {
    if (shown === info.v) return; shown = info.v; box?.remove();
    box = document.createElement('div'); box.id = 'rrUpdate';
    box.innerHTML = '<style>#rrUpdate{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(10,18,36,.55);font-family:B,system-ui,sans-serif}' +
      '#rrUpdate .c{background:#1d2b4a;color:#fff;border:3px solid #ffd23c;border-radius:22px;padding:22px 26px;max-width:min(88vw,460px);box-shadow:0 10px 40px rgba(0,0,0,.45)}' +
      '#rrUpdate h2{margin:0 0 10px;font-size:28px;color:#ffd23c}#rrUpdate ul{margin:0 0 18px;padding-left:22px;font-size:19px;line-height:1.45}' +
      '#rrUpdate .b{display:flex;gap:12px}#rrUpdate button{flex:1;font:inherit;font-size:20px;font-weight:800;border:0;border-radius:14px;padding:12px 10px;cursor:pointer}' +
      '#rrUpdate .go{background:#ffd23c;color:#1d2b4a}#rrUpdate .no{background:rgba(255,255,255,.14);color:#fff}</style>' +
      '<div class="c"><h2>New update waiting!</h2><ul></ul><div class="b"><button class="go">Update now</button><button class="no">Later</button></div></div>';
    const ul = box.querySelector('ul'); for (const n of (info.notes || []).slice(0, 3)) { const li = document.createElement('li'); li.textContent = n; ul.appendChild(li); }
    if (!ul.children.length) ul.remove();
    box.querySelector('.go').onclick = async () => {
      box.querySelector('.go').textContent = 'Updating…';
      try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); } catch {}
      location.reload();
    };
    box.querySelector('.no').onclick = () => { later = info.v; shown = null; box.remove(); box = null; };
    // the TV remote / keyboard: OK updates, Back closes
    box.addEventListener('keydown', e => e.stopPropagation(), true);
    document.body.appendChild(box); box.querySelector('.go').focus();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  window.addEventListener('focus', check);
  setTimeout(check, 3000); setInterval(check, 5 * 60 * 1000);
})();
