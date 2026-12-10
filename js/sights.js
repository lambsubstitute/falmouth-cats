// Hand-placed Falmouth: the sights, the Cat Rescue HQ, footpaths and the places
// houses must keep clear of. Coordinates are the game's quarter-scale metres from
// mapdata.js (x east, z south). tools/map-preview.png shows them on a grid.

export const HQ = { x: -43, z: -29, door: [-43, -35.5], name: 'Cat Rescue HQ' };
export const START = { x: -52, z: -37 };

// Banner names as you walk in. r is how near counts as "at" the sight.
export const SIGHTS = [
  { id: 'hq', name: 'Events Square', sub: 'Cat Rescue HQ', x: -42, z: -31, r: 14 },
  { id: 'museum', name: 'National Maritime Museum', sub: 'Discovery Quay', x: -18, z: -52, r: 16 },
  { id: 'killigrew', name: 'Killigrew Monument', sub: 'Arwenack', x: -60, z: -12, r: 10 },
  { id: 'quay', name: 'Custom House Quay', sub: "and the King's Pipe", x: -97, z: -92, r: 22 },
  { id: 'church', name: 'Church Street', sub: 'Shops and pasties', x: -130, z: -112, r: 22 },
  { id: 'moor', name: 'The Moor', sub: 'Christmas tree and art gallery', x: -213, z: -160, r: 18 },
  { id: 'pier', name: 'Prince of Wales Pier', sub: 'Boats to St Mawes', x: -176, z: -184, r: 14 },
  { id: 'docks', name: 'Falmouth Docks', sub: 'Ships and cranes', x: 110, z: -40, r: 40 },
  { id: 'hotel', name: 'The Falmouth Hotel', sub: 'Cliff Road', x: 41, z: 32, r: 16 },
  { id: 'castlebeach', name: 'Castle Beach', sub: 'Rock pools', x: 62, z: 58, r: 20 },
  { id: 'castle', name: 'Pendennis Castle', sub: "Henry VIII's fort", x: 229, z: 89, r: 34 },
  { id: 'point', name: 'Pendennis Point', sub: 'Little Dennis', x: 306, z: 166, r: 22 },
  { id: 'pavilion', name: 'Princess Pavilion', sub: 'Gyllyngdune Gardens', x: -66, z: 92, r: 16 },
  { id: 'gylly', name: 'Gyllyngvase Beach', sub: 'Gylly to the locals', x: -136, z: 160, r: 26 },
  { id: 'queenmary', name: 'Queen Mary Gardens', sub: 'Palm trees by the sea', x: -170, z: 152, r: 14 },
  { id: 'rosehill', name: 'Fox Rosehill Gardens', sub: 'Exotic plants', x: -181, z: 48, r: 16 },
  { id: 'swanpool', name: 'Swanpool', sub: 'Beach and lake', x: -300, z: 245, r: 34 },
];

// Swanpool lake, behind the beach.
export const POND = { x: -322, z: 224, rx: 20, rz: 12 };

// Footpaths: the walking routes off the roads, to the beaches, quays and castle.
// The family walk these too, so every one joins the road network at both ends.
export const PATHS = [
  // Gylly: down onto the sand and along it
  { name: 'gylly', pts: [[-134, 137], [-139, 152], [-150, 170], [-160, 183]] },
  { name: 'gylly-east', pts: [[-139, 152], [-124, 144]] },
  // Swanpool Road's end, past the lake to the beach
  { name: 'swanpool', pts: [[-268, 116], [-284, 150], [-298, 186], [-298, 205], [-296, 232], [-288, 256]] },
  // coast path from Gylly round to Swanpool
  { name: 'coast', pts: [[-160, 183], [-172, 192], [-190, 212], [-212, 228], [-236, 238], [-258, 244], [-276, 248], [-288, 256], [-292, 266]] },
  // Queen Mary Gardens
  { name: 'queenmary', pts: [[-158, 136], [-164, 152], [-164, 170], [-160, 183]] },
  // down to Castle Beach
  { name: 'castlebeach', pts: [[34, 52], [44, 58], [70, 49], [104, 44]] },
  // Pendennis Castle: in through the west gate, out through the east
  { name: 'castle', pts: [[178, 96], [200, 92], [229, 104], [256, 92], [274, 86]] },
  // Pendennis Point and Little Dennis
  { name: 'point', pts: [[284, 146], [296, 160], [306, 166], [311, 168]] },
  // Prince of Wales Pier
  { name: 'pier', pts: [[-193, -168], [-186, -178], [-174, -184], [-164, -191]], pier: true },
  // Custom House Quay and its pontoons
  { name: 'quay', pts: [[-109, -73], [-98, -83], [-101, -94], [-102, -102.7], [-92, -103], [-91.8, -122]], pier: true },
  // Discovery Quay pontoon by the museum
  { name: 'discovery', pts: [[-12, -44], [-28.4, -69.9], [-39.1, -82.4], [-56, -80.5]], pier: true },
  // Events Square, round the HQ
  { name: 'square', pts: [[-62, -40], [-46, -40], [-30, -38], [-20, -44]] },
  // Princess Pavilion through the gardens
  { name: 'pavilion', pts: [[-82, 96], [-68, 100], [-56, 106]] },
];

// Places the houses keep clear of: [x, z, r].
export const RESERVED = [
  [HQ.x, HQ.z, 17], [-20, -50, 18], [-60, -14, 9], [-97, -82, 13], [-213, -160, 14], [-188, -174, 8],
  [41, 30, 17], [-66, 94, 15], [-114, 136, 8], [229, 89, 48], [305, 165, 26], [POND.x, POND.z, 30],
  [-300, 260, 18], [62, 58, 8], [-131.5, -79.5, 9], [0, -43, 7], [-53, -16, 8],
];

// Falmouth Docks: fenced off, full of ships and cranes.
export const DOCKS = [[13, -100], [13, -40], [68, -16], [143, -4], [176, -16], [238, -16], [238, -260], [13, -260]];

// Christmas lights strung across these streets.
export const LIGHT_STREETS = ['Church Street', 'Market Street', 'Arwenack Street', 'High Street', 'The Moor', 'Market Strand'];
// Streets with shops on the ground floor.
export const SHOP_STREETS = new Set(['Church Street', 'Market Street', 'Arwenack Street', 'High Street', 'Market Strand', 'The Moor', 'Killigrew Street']);
