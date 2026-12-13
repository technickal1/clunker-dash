# The party kit: the standard for every couch game

Nick set these rules on 2026-12-13, building on what House Horde and Clunker Dash proved out. Every new family game
starts from them. They're not optional extras.

## Required in every game

1. **One TV, phones as controllers.** The TV shows a QR code and a 4-digit room code. The QR code opens the
   controller page and joins straight away. A phone that can't reach the TV directly (another part of the network,
   or a device that blocks local links) falls back to the internet relay by itself (`link.js`, `hhDial`/`hhHost`).
2. **"Play on this phone / Be a controller"** on the start page (`start.html`). When a TV is already playing, offer
   to join it (`hhFind`) instead of starting a second game.
3. **Who's playing.** Each phone picks a family member (name, face, colour, pattern). Nobody can be picked twice, and
   no two players share a colour or a pattern.
4. **Teamwork or Rivals, picked before a round with more than one player** (`hhModes` in `link.js`). It works like
   choosing a cup in a kart game. The TV and every phone show the same two cards, and any player (or the remote) picks.
   - **Teamwork (the default, and the family one):** one shared game. That means one coin pot, one garage and one
     road. Anyone can buy, from any phone, and the players' results add up to a team total with a team best.
   - **Rivals (optional):** each person plays from their own progress, and the best result wins (a crown on the
     results).
   - It can be changed in Settings ("Players: Teamwork / Rivals"). The pick shows again when a new group starts
     playing.
5. **Phones always match the TV.** A phone shows what the TV is on: the same road or level, the same hints, and a
   copy of the TV's screen to tap (menus, shop cards, results, the mode pick). Never show a phone's own save on a
   different level from the TV's.
6. **Phone as companion.** It buzzes for what happens to that player (crashes, bumps, rough ground, boosts, jumps,
   rewards, launch strength, landings, buying) and the pad glows too, because iPhones can't vibrate from a web page.
   The pad shows the finger's trail, a ripple on a tap, and while driving how hard the player is steering. Surfaces use
   heavy gradients and soft raised and pressed (neumorphic) depth.
7. **Split screen for 2 to 4 players** (tall lanes, quarters as an option). Each lane gets its own finish card, and
   the results strip stays out of the middle of the screen.

## The messages (TV ⇄ phone)

| From phone | Meaning |
| --- | --- |
| `K key 0/1` | a remote key held or let go |
| `A x`, `Y y` | steering and pitch, from -1 to 1 |
| `F i`, `N i what value` | pick a family member, edit yourself |
| `M i N`, `M card N`, `M road ±1`, `M next`, `M back` | tap on the phone's copy of the TV's screen |
| `G kind` | buy from your own garage (Rivals) |
| `P t` | ping (the TV echoes it) |

| From TV | Meaning |
| --- | --- |
| JSON `{ mode, player, fam, menu, shop, play, v }` | what this phone shows. `v` is the link version: an older phone page reloads itself |
| `H kind [strength]` | buzz: `crash`, `bonk`, `rough`, `grass`, `boost`, `jump`, `gold`, `finish`, `launch`, `land`, `buy` |

## Tests to copy

`tools/party.mjs` (pretend phones), `tools/teamwork.mjs` (the mode pick, the shared garage, the team total),
`tools/companion.mjs` (a real controller page: screens, haptics, trail) and `tools/relaylink.mjs` (the relay
fallback, with a pretend MQTT relay inside the script).
