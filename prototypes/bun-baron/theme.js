// Bun Baron's theme for the idle kit (../idle-kit): a family bakery that grows from one mixing bowl to a pecan palace.
// The kit's economy numbers are shared; this names the stations, their bakers, the words and the colours.
window.THEME = {
  id: 'bun', // the start of every saved key (bun-team, bun-c-tv...)
  name: 'Bun Baron', logo: 'Bun <b>Baron</b>',
  stations: [
    { id: 'bowl', name: 'Mixing Bowls', icon: '🥣', helper: { name: 'Grandma Hazel', face: '👵' } },
    { id: 'grove', name: 'Pecan Grove', icon: '🌰', helper: { name: 'Farmer Fern', face: '🧑‍🌾' } },
    { id: 'caramel', name: 'Caramel Pots', icon: '🍯', helper: { name: 'Sticky Sam', face: '🧑‍🍳' } },
    { id: 'oven', name: 'Brick Ovens', icon: '🔥', helper: { name: 'Toasty Theo', face: '👨‍🍳' } },
    { id: 'truck', name: 'Bun Trucks', icon: '🚚', helper: { name: 'Speedy Sue', face: '👩' } },
    { id: 'palace', name: 'Pecan Palace', icon: '🏰', helper: { name: 'Duke Drizzle', face: '🤴' } },
  ],
  w: {
    sell: 'bake', sells: 'bakes', selling: 'baking', market: 'bakery', stall: 'station', stalls: 'stations', helper: 'baker',
    stars: 'Golden Pecans', starIcon: '🌰', prestige: 'Secret Recipe',
    prestigeWhy: 'Start the bakery over from one mixing bowl.',
    away: 'Your bakers kept baking', tapHint: 'Tap a station to bake!',
  },
  modes: { team: 'One family bakery. Everyone bakes and buys together!', rivals: 'A bakery each, on your own phone. The biggest one wins!' },
  vars: {}, // the kit's own colours are this warm bakery
  // what pops out of a station when it bakes: a pecan roll seen from above
  sprite(x) {
    x.fillStyle = '#c97a34'; x.beginPath(); x.arc(32, 32, 28, 0, 7); x.fill();
    x.strokeStyle = '#8a4a1c'; x.lineWidth = 4; x.beginPath(); for (let a = 0; a < 16; a += .2) { const r = 3 + a * 1.45; x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } x.stroke();
    x.fillStyle = '#fff3dccc'; x.beginPath(); x.arc(26, 24, 9, 0, 7); x.fill();
    x.fillStyle = '#6b3511'; for (const [px, py] of [[20, 40], [40, 22], [42, 42], [30, 33]]) { x.beginPath(); x.ellipse(px, py, 5, 3.4, px, 0, 7); x.fill(); }
  },
};
