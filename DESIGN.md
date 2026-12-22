# The Falmouth Cat Rescue: design

A Christmas 2026 present for Susie, Steve, Lucie, Sophie and Alex. Stray cats have started turning up all over Falmouth. Walk round the real town, pick them up and take them home to the Cat Rescue HQ by Events Square. Fill the album with every kind of cat.

## Look and feel

- The same look as World Snaps: Three.js 0.160 from a CDN, toon shading, chunky low-poly shapes, rounded HUD pills, the Baloo 2 and Kalam fonts.
- No build step. `index.html` plus ES modules in `js/`.
- Winter: snow falling and lying, Christmas lights over the shop streets, a big tree on The Moor, wreaths on doors, everyone in Christmas jumpers.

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
- Dogs (`js/dogs.js`): seven friendly ones stroll in parks, by beaches and on The Moor. Walk within 2.2 m of one while leading cats and the cats bolt to places 4 to 10 m away, for anyone to pick up again. The dog looks at you and barks from 12 m, so there's fair warning, it never chases, there's always room to go round, none is near the HQ, and after a fright all dogs ignore you for 12 seconds. Someone taking no notice gets caught about once in nine minutes (a test keeps it between rare and annoying). They show on the map as brown paw prints. Only players are bothered by them, not the family walking about on their own.
- Where a dog is depends only on the clock, so phones and server agree without messages. Walks and bolt-holes are in `js/dogs-data.js`, made by `npm run spots`.
- No way to lose. No timer.
- Progress (rescued count, who found what, album) is saved in the browser under `falmouthCats.v1`.

## Playing together

Opened with the family link (`…/falmouth-cats/#k=<code>`), all five play in one shared town that is always there. Without the code, or if the server can't be reached, it is the one-player game above, with its own save.

- Pick who you are on the title screen. It shows who is out now and everyone's running total. A character in use can only be taken over on purpose ("Carry on here").
- Characters nobody is playing wait outside the HQ, collect nothing and aren't on the map. So a total only ever counts cats a real person found. A cat counts when it reaches the HQ, for whoever found it.
- The album, the cats and the totals are shared and kept on the server. There is no "Start over" in the shared town.
- Give your cats to someone near with the button or G.
- Walk into someone to pinch a cat: the last one in their line, one at a time, and it then counts for you. To keep it fair, neither of you can pinch or be pinched from for 5 seconds after (a coloured ring shows who is safe), the same after giving, never within 14 m of the HQ door, and never from someone who has lost the connection. Standing still never pinches.
- Tap a face (or 1 to 5) to hear where they are. Tap your own to change who you are.
- 16 ordinary cats wait with one player, 32 with five. The first to ask for a cat gets it.
- If your line drops, your character and cats are kept for 3 minutes, then the cats wait where you were (special cats go home to their sight).
- Code: `server/room.js` is the rules (no networking, time passed in, nothing on a timer: `tick()` catches up); `server/hub.js` is the messages; `server/worker.js` is the Cloudflare Durable Object round them. On the phone, `js/netgame.js` has the same shape as `makeRescue()`, so `main.js` draws either; `rescue.town` says which. `js/proto.js` holds the version of the messages: bump `PROTO` when they change. `js/town-link.js` has the server address and the family code.
- Cats appear at the places in `server/spots.js`. **Run `npm run spots` after changing the map or anything solid** (it does the dogs' walks too) (a test fails if a spot is now blocked), then deploy the server.
- Free plan: phones send where they are 4 times a second, only while moving. Five people walking non-stop is about 70,000 messages an hour, which Cloudflare counts as about 3,500 of the 100,000 requests a day, if its 20-to-1 rule covers the free plan (its pricing page doesn't say outright).
- Which game am I in? Nothing may leave you guessing. Cut off for over 1.5 s while playing: a yellow "You're disconnected" card with "Try now" (`lineCheck` in `js/main.js`), and everyone else is told who dropped out and who is back. Without the family link the title says "One-player game". A copy served from a computer on the Wi-Fi has its own town, so it wears a "Test copy" label. After a reset the old town hangs up on anyone still in it (`moveOn` in `server/worker.js`) and they rejoin the new one.

## Code

- `js/rescue.js` is the rules, with no three.js in it, so tests play whole games in Node.
- `js/setup.js` builds the rules-side world (terrain, houses, trees, nav graph). `js/world.js` and `js/landmarks.js` draw it.
- `js/kit.js` and `js/figure.js` are copied from World Snaps.
- Houses (`house()` in `js/world.js`) have bay windows on many homes (two floors high on the seafront villas), dormers, quoins, stone lintels and bands on the grander fronts, fanlights, doorsteps, window boxes, gutters and downpipes; shops have window displays, hanging baskets and A-boards. Streets have kerbs, double yellow lines, zebra crossings with beacons, lamp posts, and on the shopping streets benches, bins, planters, post boxes and bike racks. The small things sit in 50 m chunks that only draw within about 100 m of the player (`nearOnly`), to keep phones fast.
- Landmarks (`js/landmarks.js`) carry Christmas touches: twinkling bulbs (two sets taking turns) on the Moor tree, along the HQ eaves and on the Falmouth Hotel, and wreaths on the HQ and church doors. The HQ has a cat flap, flower pots, a lantern and paw prints; the museum has timber rails, banners and a working boat with a red sail; the church has buttresses and stained glass; the King's Pipe puffs smoke (it burned smuggled tobacco); Pendennis Castle has stone courses, arrow slits, the royal arms over the door and battlements on the curtain wall.
- Sound (`js/sound.js`): everything is synthesised, no files. `hear()` in `main.js` passes in distances and the ground underfoot each frame. Waves swell near the sea (bigger on beaches) with the odd gull; footsteps crunch on snow, tap on roads and paving, knock on piers, shush on sand; handbells play out-of-copyright carols within `CAROL_RANGE` of the Moor tree, with a rest between tunes. The sound button and hiding the page both suspend the whole audio context. Keep the background quieter than the meows and chimes.
- Faces: `makeFaces()` in `main.js` draws each person's portrait once at load, for the family buttons and the map markers.
- Snow: lies on lawns, parks, roofs, hedges and trees; roads, pavements, paths, the paved town centre and beaches are clear. The ground build blends grass to `SNOW` (`js/merge.js`) by a slow noise, thinner under trees. A `Merger` with `snowOn = SNOWY` whitens the upward faces of any part whose colour is in that map (leaves, hedges, slate roofs), so to make something snowy use one of those colours or add its colour. Firs use `U.fir()`, with extra rings so snow hangs in a wavy band on each tier. House roofs have a second, smaller white gable on top, slipped back from the eaves.
- Shore: the drawn ground is a 2 m grid, so corners next to the sea slide onto the real coastline (rim of rock) instead of stepping. Roads that overhang the sea in the map data get made ground under them (`made` in `js/terrain.js`).
- Title: the family stand in a row outside the HQ with three cats (`poseTitle()`, `aimTitle()` in `main.js`); text sits above and buttons below. Play starts from where they stand. The rules don't run until then.
- Countryside (`countryside()` in `js/country.js`, scenery only, not walkable): beyond the western and north-western edge hedge the land rolls up into a patchwork of fields (grass, ploughed, stubble) at an angle to the map, edged with hedgerows and hedgerow trees, sloping down to sand where it meets the bay or the river. Farms with a farmhouse, barn, silo, tractor and hay bales; a church tower on the hill; a turning wind turbine; flocks of sheep and a few cows. Roads that run off the map carry on out into the country. Where one leaves the map the edge hedge has a gap and the road is shut by a snowdrift with a red and white barrier, a 'Road closed: snow!' board and a fingerpost to the next villages.
- Homes (`homeFront()` in `world.js`, near-detail): front-row houses (`h.row` 0) get a garden boundary along the pavement (stone wall, railings on a dwarf wall, hedge or picket fence) with gate posts, an open gate and a slab path to the door; wheelie bins and potted bay trees; and, by seed, icicle lights along the eaves, coloured lights round the door, a little tree in a window, a snowman or a wire reindeer in the garden. The fanlight over each door is a half-moon window with glazing bars (it used to hang upside down over the door top and flicker). Cars (`parkCars()` in `town.js`, blocked low, kept off junctions and footpaths) park along the quieter streets, with snow on their roofs.
- Town centre: ground within a few metres of the shopping streets, and round the Moor, is coloured as paving (`paved` mask in the ground build). Shopfronts (`shopExtras()` in `world.js`, near-detail) get a hanging bracket sign, a garland with coloured lights, snow sprayed in the window corners, stripes on awnings, and a pavement display that matches the shop (flower buckets and trees for sale, a book trolley, surfboards, hire bikes, a giant ice cream, café tables, a teddy in the toy shop window, a giant lollipop, rope and anchor, an easel, a fish sign). A Christmas market of eight wooden chalets (`marketStalls()` in `town.js`, placed and blocked) faces the Moor tree, with snowy roofs, lights, goods and a name board each.
- Parks and gardens: `parkThings()` in `town.js` places (and blocks, before the trees) a gravel loop path pulled in from each park's edge, benches beside it (some with a robin), green lamp posts with red bows, hydrangeas along the edges (blue, pink, white), tree ferns in Fox Rosehill and Gyllyngdune, winter flower beds in box hedges, a duck pond with lily pads and bobbing ducks in the big parks (Kimberley Park, The Beacon) and name boards by the way in. Fallen autumn leaves lie under the broadleaf park trees.
- Beaches (`landmarks.js`, beaches block): two rows of surf foam along the water's edge lap in turn; a tideline of seaweed and driftwood; shells and pebbles; rock pools with a starfish and a crab where the beach meets the land; sandcastles with flags, bucket and spade; striped windbreaks with towels; footprints and cat paw prints down to the sea; a sand Christmas tree decorated with shells on Gylly and Swanpool.
- Seafront: white railings on the granite wall (darker plinth, joints), Christmas bulbs strung between the lamp posts, benches with plaques and coin telescopes on the sea side of the wall (`seafront()` in `town.js` places and blocks them).
- Pendennis Castle also has weathered patches in the granite, Tudor mullioned windows on the keep, a wreath on the keep door, lanterns and bulb strings on the gatehouse and a lit Christmas tree with presents in the courtyard (`LM.castleTree`, blocked in `solids.js`). Little Dennis has gun ports, a cannon, steps and a flag.
- Falmouth Docks: concrete ground inside the docks fence (terrain colour), yellow quay edge lines with bollards and tyre fenders, ribbed numbered sheds with roller doors, neat container stacks, lattice cranes turned to the water with Christmas lights up the jib and a star on the tip, floodlight masts, cargo ships (`makeBoat('cargo')`) moored along the quays and tugs (`makeBoat('tug')`).
- Speed: `new Merger(cell)` sorts parts into square tiles by where they sit and `mesh()` returns a group of one mesh per tile, so off-screen tiles and tiles outside the shadow area are skipped; `merge()` copies a whole Merger (used for the berthed pontoon boats). Landmarks, bulbs, foam and piers use 160 m tiles; the ground is cut into tiles sharing one vertex buffer; trees are one instanced mesh per kind per 160 m tile. Smaller tiles cut triangles further but add draw calls. `__cats.scene` exposes the scene for measuring.
- Boats (`js/boats.js`): `makeBoat(kind, colour, seed)` builds one merged mesh, bow to +z, waterline at y = 0. Kinds: yacht (moored, sail under a cover), sailing (main and jib up), working (Falmouth oyster dredger, red gaff sails), fishing (wheelhouse, gantry, pots), launch, dinghy, ferry, cargo, tug. Moored boats swing slowly on their buoys; three yachts and a working boat sail loops round the bay, heeled over, with `wake()` foam behind; the St Mawes ferry runs a loop out from the Prince of Wales Pier. Open piers in the map are floating pontoons (deck on floats, capped piles, cleats, finger berths with boats alongside). Quay walls have a weed line at the water, ladders, life rings, crates and pots, and a nav light at the far end (green on the pier, red on the quays).
- `js/catmodel.js` builds each kind of cat once: a torso with chest, shoulders, thighs and neck, a wide head with cheeks, whisker pads, chin, a smiling mouth and big almond eyes, flat fur patches and tabby bands, toes, and a chest ruff and ear fur on fluffy kinds. Cats walk and trot, sit, stand, curl up asleep with their eyes shut, blink, twitch their ears, tilt their heads and now and then wash a paw while sitting.
- `window.__cats` is a debug helper: `tp(x, z)`, `look(yaw, pitch, dist)`, `info()`, `cam()`, and `W` (the built world: houses, map).

## Deploying

Run `npm run stamp` before committing anything that goes live. It puts a version on every module URL in `index.html` (GitHub Pages caches files for 10 minutes, and browsers can keep old modules through a refresh) and shows it bottom right of the title screen, so you can see which build is running.

## Tests

`npm test` (Node's own test runner): walkable start and HQ, every footpath walkable, one connected road network, special cats reachable, landmarks on land, the AI family rescue cats on their own, pickup, handing over, delivery, the six-cat limit, special cats coming back, and swapping players. `tests/town.test.js` joins five copies of the phone code to the real room through pretend sockets: shared totals, two people grabbing one cat, taking over, giving, dropped and dead lines, restarts and the number of messages. `node tools/fake_players.mjs` sends pretend players into a running server.

## Guesses to confirm

- Character looks come from family photos the user sent (10 Dec 2026), in `LOOKS` in `js/people.js`: Susie ash blonde, darker at the roots, parted in the middle, straight to the shoulders and framing her face like curtains with the ends flicking out, blue-grey eyes with dark liner, a calm closed-mouth smile, smooth shading on her face (the toon band under the mouth looked like stubble), no sunglasses (taken off at the user's request, 10 Dec); Steve silver-white hair cropped short and brushed up on top, grey stubble with a moustache and chin patch, a sunburnt complexion, a closed-mouth smile and black rectangular wraparound sunglasses; Lucie long dark auburn ringlets with a purple streak, parted in the middle and framing her face, big thin round glasses, freckles, a little silver nose ring and a calm closed mouth; Sophie long straight strawberry brown hair parted in the middle and falling past her shoulders, a soft closed smile; Alex a fluffy mop of brown curls, black rectangular wraparound sunglasses and a half smile. Everyone but Steve has smooth face shading (softFace), as the toon band under the mouth read as stubble. Everyone wears a Christmas jumper in their own colour; no hats, so the hair shows. The photos are not kept in the repo.
- Who is a grown-up and who is a child, and Lucie, Sophie and Alex's ages.
- The ending message and sign-off (`js/content.js`): "Love from Jen and Beef xx", as in the other games.
- The name "The Falmouth Cat Rescue" and the folder and repo name `falmouth-cats`.
- Real phones: first played together over Wi-Fi on a Pixel 5 and a Galaxy S25 Ultra (19 Dec 2026). Building the town froze the title screen for long enough to look broken, so `boot` in `js/main.js` now works in steps with a percentage on the start button, and `loadFailed` in `index.html` offers "Try again". The version line on the title screen says how long loading took.

## Real Falmouth reference

Shapes and colours come from open-licence Wikimedia Commons photos (listed in `tools/photo-refs.md`; none are shipped). The look stays cartoon, but each place should be recognisable.

- **High street** (Church St, Market St, Arwenack St, High St): three-storey Georgian terraces, flat fronts, white sash windows. Painted render in pale blue, cream, white, lemon and lilac, with some grey granite ashlar and the odd red brick front. Dark painted shopfronts (bottle green, teal, navy, maroon, black) with big windows. Grey granite paving, bunting strung across the street. Slate roofs, chimney stacks with pots.
- **King Charles the Martyr church** on Church Street: grey-brown rubble stone, slate roof, tall square tower with pinnacles and a blue clock face.
- **The Moor**: Passmore Edwards building (Art Gallery and library) in grey granite with Dutch gables, arched windows and a small green copper cupola. The Seven Stars pub, black and white.
- **National Maritime Museum**: weathered grey oak cladding, steep one-sided roof slopes, round stone lookout tower with a glass top. Striped beach huts on the granite paving of Events Square.
- **King's Pipe**: square red brick chimney, tapering, on a stone base with a sloped plinth, next to a white pasty shop.
- **Killigrew Monument**: tall, slender granite pyramid (about three times as tall as it is wide) on a low plinth, among copper beech trees.
- **Custom House Quay**: inner harbour inside granite rubble quay walls, small boats, an octagonal shelter, flagpoles.
- **Prince of Wales Pier**: flat grey deck, white railings, black lamp posts, flagpoles, bright ferry ticket kiosks at the shore end, ferries alongside.
- **Docks**: tall lattice cranes (grey, red), big sheds, ships in dry dock.
- **Falmouth Hotel**: big cream Victorian block, five storeys, green iron balconies, French mansard roofs with dormers, behind a granite rubble wall.
- **Cliff Road and the seafront**: road above the beach with a low granite wall, wooden shelters with hipped roofs, old lamp posts, cabbage palms, agapanthus. White hotels with gables behind.
- **Gyllyngvase**: pale sand, beach café, black iron railings. **Castle Beach**: shingle and rocks with beach huts under the cliff. **Swanpool**: small sandy cove between low cliffs, lake behind.
- **Queen Mary Gardens**: lawns with round flower beds (red, pink, white), cabbage palms, tall Monterey pines.
- **Pendennis Castle**: round granite keep inside a low ring wall, a square gatehouse block with a small turret, Georgian barracks with a pediment. **Little Dennis**: a small square stone blockhouse on the rocks at the Point.
- **Flushing** across the water: colourful terraces stepping up a green hill.
