# The idle kit: Vendor Cart and Bun Baron (prototypes)

Two working prototypes of a family idle tycoon (tap to earn, hire helpers who keep earning, time away pays, start over
for a permanent bonus), built on one shared engine so Nick can compare the two themes.

| Game | Theme | Play | Phones |
| --- | --- | --- | --- |
| **Vendor Cart** | A market that starts with one magnet cart and branches out: keychains, shades, balloons, plush, robots | `../vendor-cart/index.html` (TV), `start.html` (phone) | `controller.html` |
| **Bun Baron** | A pecan roll bakery: mixing bowls up to a pecan palace | `../bun-baron/index.html`, `start.html` | `controller.html` |

## How it plays

- **Six stalls.** Every open stall sells by itself, slowly (4× slower than full speed). Tap one (OK on the remote) to
  hurry a sale along. A sale pays for every cart that stall has. Buy more carts
  (×1, ×10, ×100 or Max). At 25, 50, 100, 200... carts a stall works twice as fast.
- **Helpers** (vendors or bakers) make their stall 4× faster. Everything keeps selling while the game is closed (up to
  12 hours, shown on a "Welcome back" card).
- **Tips:** a line under the header says what to do next and rings that button; "?" (and the first visit) opens How to
  play.
- **Prestige** ("New Town" or "Secret Recipe"): start over from one stall and keep the stars (Market Stars or Golden
  Pecans) you earned: 10 at $1 M earned in all, 100 at $100 M. Each one adds 2% to everything, for good.
- Balance (`node tools/idle-sim.mjs`, a bot tapping 3 times a second): first helper at 1.3 min, first prestige worth
  10 stars at 6.6 min (2.8 and 8.2 min for a player tapping once every 2 seconds).

## The party kit (clunker-dash/kit/README.md)

- The TV shows a QR code and a room code (`link.js`, shared with Clunker Dash). A phone picks who it is (nobody twice,
  each with a colour and a colour-blind pattern).
- **Teamwork** (the default): one family market. Every phone shows the TV's market and can sell, buy and hire.
  **Rivals**: a market each on your own phone; the TV shows a column per player and a crown on the biggest.
- Phones buzz for their own sales, buys, milestones and prestige, and glow on iPhones. `start.html` offers "Play on
  this phone / Be a controller" and joins a TV that's already playing.

## Files

- `econ.js`: the numbers and rules, no page (Node runs it for the sim).
- `ui.js`: the header and the six cards, drawn from a small "view" that is also what phones are sent.
- `game.js`: the TV and "Play on this phone": the remote's D-pad focus, effects, time away, phones, Rivals.
- `controller.js`, `start.js` (and their `.css`): the phone pages.
- Each game folder has only `theme.js` (names, words, colours, the coin or pecan roll that pops out) and its pages.
  A third theme is one more folder.

## For the TV

Text is sized for a 1080p TV, the bars move with transforms only, and the only canvas is the pop effect at half
size. In Chromium every frame took 16.7 ms with all six stalls busy. It hasn't been on the Chromecast yet: it needs
a TV wrapper like Clunker Dash's `tv/` (keys arrive as arrow keys and Enter already).

Tests: `node tools/idle.mjs [shots]` (both games: remote, buying, helpers, prestige, time away, pretend phones,
Teamwork and Rivals, portrait phone, controller).
