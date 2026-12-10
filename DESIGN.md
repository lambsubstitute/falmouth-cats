# The Falmouth Cat Rescue: design

A Christmas 2026 present for Susie, Steve, Lucy, Sophie and Alex. Stray cats have started turning up all over Falmouth. Walk round the real town, pick them up and take them home to the Cat Rescue HQ by Events Square. Fill the album with every kind of cat.

## Look and feel

- The same look as World Snaps: Three.js 0.160 from a CDN, toon shading, chunky low-poly shapes, rounded HUD pills, the Baloo 2 and Kalam fonts.
- No build step. `index.html` plus ES modules in `js/`.
- Winter: light snow, Christmas lights over the shop streets, a big tree on The Moor, wreaths on doors, everyone in Christmas jumpers.

## The map

- Real Falmouth from OpenStreetMap, shrunk to a quarter of its size so it walks in minutes, not hours. `tools/build_map.py` turns the Overpass extract in `tools/osm/` into `js/mapdata.js` (run `npm run map`).
- Coordinates: x east, z south, metres after shrinking. The map runs from Swanpool and Gyllyngvase in the south-west to Prince of Wales Pier in the north and Pendennis Point in the east.
- Sights (in `js/sights.js`): Prince of Wales Pier, The Moor and the Art Gallery, Church Street, Custom House Quay and the King's Pipe, the National Maritime Museum and Discovery Quay, Events Square, the Killigrew Monument, the docks, the Falmouth Hotel, Castle Beach, Pendennis Castle, Pendennis Point and Little Dennis, the Princess Pavilion, Queen Mary Gardens, Gyllyngvase Beach, Swanpool.
- Ground is a 0.5 m grid (`js/terrain.js`): sea, land, beach, park, pier, road, path, pond. Beaches slope into the sea. Pendennis headland is a hill.
- Everyone walks on roads and footpaths (`js/nav.js`), but the player can also cross grass, beaches and piers.

## Play

- Pick one of the five on the title screen. The other four walk round town on their own, collecting cats too. Swap who you are at any time with the buttons at the bottom or keys 1 to 5.
- Walk into a cat to pick it up. It follows you in a line. You can lead up to six.
- Take cats to the HQ door to rescue them. They run into the pen next to the HQ.
- Or bump into a family member: they take all your cats and head straight to HQ. The person who found a cat gets the credit.
- The others carry up to four before heading back.
- 23 kinds in the album: 7 common, 5 rare, 10 special and Santa Paws.
  - Special cats live at one sight each (Pirate Cat at the castle, Surfer Cat at Gylly and so on). Only the player can rescue them, and each comes back two minutes after rescue.
  - Santa Paws can turn up anywhere after two and a half minutes.
- Filling the album shows the ending message. Play carries on after.
- No way to lose. No timer.
- Progress (rescued count, who found what, album) is saved in the browser under `falmouthCats.v1`.

## Code

- `js/rescue.js` is the rules, with no three.js in it, so tests play whole games in Node.
- `js/setup.js` builds the rules-side world (terrain, houses, trees, nav graph). `js/world.js` and `js/landmarks.js` draw it.
- `js/kit.js` and `js/figure.js` are copied from World Snaps.
- `window.__cats` is a debug helper: `tp(x, z)`, `look(yaw, pitch, dist)`, `info()`.

## Deploying

Run `npm run stamp` before committing anything that goes live. It puts a version on every module URL in `index.html` (GitHub Pages caches files for 10 minutes, and browsers can keep old modules through a refresh) and shows it bottom right of the title screen, so you can see which build is running.

## Tests

`npm test` (Node's own test runner): walkable start and HQ, every footpath walkable, one connected road network, special cats reachable, landmarks on land, the AI family rescue cats on their own, pickup, handing over, delivery, the six-cat limit, special cats coming back, and swapping players.

## Guesses to confirm

- Character looks are placeholders (hair, skin, height, Christmas jumper colour). Waiting for the user's looks for each person; they go in `LOOKS` in `js/people.js`.
- Who is a grown-up and who is a child, and Lucy, Sophie and Alex's ages.
- The ending message and sign-off (`js/content.js`): "Love from Jen and Beef xx", as in the other games.
- The name "The Falmouth Cat Rescue" and the folder and repo name `falmouth-cats`.
- Not tried on a real phone yet.
