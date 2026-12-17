// Vendor Cart's theme for the idle kit (../idle-kit): a family market that starts with one magnet cart and branches out.
// The kit's economy numbers are shared; this names the stalls, their vendors, the words and the colours.
window.THEME = {
  id: 'vc', // the start of every saved key (vc-team, vc-c-tv...)
  name: 'Vendor Cart', logo: 'Vendor <b>Cart</b>',
  stations: [
    { id: 'magnets', name: 'Magnet Cart', icon: '🧲', helper: { name: 'Maggie', face: '👧' } },
    { id: 'keys', name: 'Keychain Kiosk', icon: '🔑', helper: { name: 'Kip', face: '👦' } },
    { id: 'shades', name: 'Shades Stand', icon: '🕶️', helper: { name: 'Sunny', face: '😎' } },
    { id: 'balloons', name: 'Balloon Booth', icon: '🎈', helper: { name: 'Bella', face: '👩' } },
    { id: 'plush', name: 'Plush Stall', icon: '🧸', helper: { name: 'Teddy', face: '👨' } },
    { id: 'robots', name: 'Robot Shop', icon: '🤖', helper: { name: 'Professor Bolt', face: '🧑‍🔬' } },
  ],
  w: {
    sell: 'sell', sells: 'sells', selling: 'selling', market: 'market', stall: 'stall', stalls: 'stalls', helper: 'vendor',
    stars: 'Market Stars', starIcon: '⭐', prestige: 'New Town',
    prestigeWhy: 'Pack up and start over in a bigger town with one magnet cart.',
    away: 'Your vendors kept selling', tapHint: 'Tap a stall to sell!',
  },
  modes: { team: 'One family market. Everyone sells and buys together!', rivals: 'A market each, on your own phone. The biggest market wins!' },
  vars: {
    bg1: '#46b7d4', bg2: '#1f6f8b', bg3: '#123e52', ink: '#1d2b4a', c1: '#ffffff', c2: '#f3f7fb', c3: '#d6e4ee', edge: '#4f6b86',
    s1: '#ffc2b3', s2: '#f25c54', s3: '#b8322c', s4: '#7a1f1b', gold: '#ffd34d', cream: '#ffffff', cream2: '#d8f1fa', soft: '#4b6178',
    accent: '#d0412f', track: '#24425a', fill: '#ff9f1c', b1: '#ffffff', b2: '#d6e4ee',
    // a striped awning over each stall
    awning: 'repeating-linear-gradient(90deg,#e63946 0 calc(44*var(--u)),#fff calc(44*var(--u)) calc(88*var(--u)))', awn: 'calc(24*var(--u))',
  },
  // what pops out of a stall when it sells: a gold coin
  sprite(x) {
    const g = x.createRadialGradient(24, 22, 4, 32, 32, 30); g.addColorStop(0, '#fff2a8'); g.addColorStop(.6, '#ffcc33'); g.addColorStop(1, '#c98a00');
    x.fillStyle = g; x.beginPath(); x.arc(32, 32, 28, 0, 7); x.fill();
    x.strokeStyle = '#a86f00'; x.lineWidth = 3; x.beginPath(); x.arc(32, 32, 21, 0, 7); x.stroke();
    x.fillStyle = '#a86f00'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('$', 32, 34);
  },
};
