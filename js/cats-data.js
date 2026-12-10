// The cats of Falmouth: every kind in the album, and the names they get.
// rarity: common and uncommon cats turn up anywhere; a special cat lives at one
// sight; the Santa cat turns up anywhere, rarely, once you've played a while.
// Look: base / alt colours, pattern, eyes, size and what they wear (catmodel.js).

export const KINDS = [
  { id: 'ginger', name: 'Ginger Tabby', rarity: 'common', base: '#f0892e', alt: '#c25d17', pattern: 'stripes', eyes: '#7bc043', blurb: 'Bold, orange and always hungry.' },
  { id: 'tuxedo', name: 'Tuxedo Cat', rarity: 'common', base: '#26232a', alt: '#ffffff', pattern: 'tuxedo', eyes: '#f2c230', blurb: 'Dressed for a posh dinner, every day.' },
  { id: 'black', name: 'Black Cat', rarity: 'common', base: '#1f1d24', alt: '#1f1d24', pattern: 'plain', eyes: '#f5c518', blurb: 'Lucky, whatever anyone says.' },
  { id: 'greytabby', name: 'Grey Tabby', rarity: 'common', base: '#8f8b86', alt: '#57534f', pattern: 'stripes', eyes: '#a6c84a', blurb: 'Stripy, sensible, likes a sunny wall.' },
  { id: 'white', name: 'Snowball', rarity: 'common', base: '#fbfaf7', alt: '#ece6dd', pattern: 'plain', eyes: '#5fa8e8', fluff: 1.15, blurb: 'Fluffy white, like a Christmas snowball.' },
  { id: 'tortie', name: 'Tortoiseshell', rarity: 'common', base: '#2e2420', alt: '#d9772b', pattern: 'mottle', eyes: '#e2a92c', blurb: 'Black and orange, all mixed up.' },
  { id: 'calico', name: 'Calico', rarity: 'common', base: '#fbf7ef', alt: '#e08a35', alt2: '#2b2626', pattern: 'patches', eyes: '#86b84a', blurb: 'White with orange and black patches.' },

  { id: 'siamese', name: 'Siamese', rarity: 'uncommon', base: '#f1e2c8', alt: '#5a4032', pattern: 'points', eyes: '#3f8fe0', blurb: 'Chatty, with a dark mask and blue eyes.' },
  { id: 'mainecoon', name: 'Maine Coon', rarity: 'uncommon', base: '#8a5a34', alt: '#4a2e1a', pattern: 'stripes', eyes: '#c7a536', size: 1.35, fluff: 1.25, tufts: true, blurb: 'Enormous and fluffy, with tufty ears.' },
  { id: 'bengal', name: 'Bengal', rarity: 'uncommon', base: '#e3a54a', alt: '#5a3416', pattern: 'spots', eyes: '#6cbf3c', blurb: 'Spotted like a tiny leopard.' },
  { id: 'sphynx', name: 'Sphynx', rarity: 'uncommon', base: '#f0bfae', alt: '#d99a8a', pattern: 'plain', eyes: '#87c541', ears: 1.4, fluff: 0.85, blurb: 'No fur at all. Would like a jumper, please.' },
  { id: 'russianblue', name: 'Russian Blue', rarity: 'uncommon', base: '#7f8fa3', alt: '#6b7a8d', pattern: 'plain', eyes: '#45c27a', blurb: 'Silvery blue and very polite.' },

  { id: 'pirate', name: 'Pirate Cat', rarity: 'special', sight: 'castle', spot: [212, 98], base: '#f0892e', alt: '#c25d17', pattern: 'stripes', eyes: '#7bc043', wear: 'pirate', blurb: 'Guarding the castle. Arrr, or rather, miaow.' },
  { id: 'surfer', name: 'Surfer Cat', rarity: 'special', sight: 'gylly', spot: [-145, 166], base: '#fbfaf7', alt: '#e0c49a', pattern: 'patches', alt2: '#e0c49a', eyes: '#5fa8e8', wear: 'surf', blurb: 'Waiting for the perfect wave at Gylly.' },
  { id: 'sailor', name: 'Sailor Cat', rarity: 'special', sight: 'museum', spot: [-36, -79], base: '#26232a', alt: '#ffffff', pattern: 'tuxedo', eyes: '#f2c230', wear: 'sailor', blurb: 'Knows every boat in the museum.' },
  { id: 'fisherman', name: 'Fisherman Cat', rarity: 'special', sight: 'quay', spot: [-92, -119], base: '#8f8b86', alt: '#57534f', pattern: 'stripes', eyes: '#a6c84a', wear: 'souwester', blurb: "First at the quay when the boats come in." },
  { id: 'pasty', name: 'Pasty Cat', rarity: 'special', sight: 'church', spot: [-147, -101], base: '#2e2420', alt: '#d9772b', pattern: 'mottle', eyes: '#e2a92c', wear: 'pasty', blurb: 'Pinched a proper Cornish pasty.' },
  { id: 'gallery', name: 'Artist Cat', rarity: 'special', sight: 'moor', spot: [-216, -158], base: '#1f1d24', alt: '#ffffff', pattern: 'tuxedo', eyes: '#f5c518', wear: 'beret', blurb: 'Paints seascapes. Signs them with a paw.' },
  { id: 'icecream', name: 'Ice Cream Cat', rarity: 'special', sight: 'pier', spot: [-168, -188], base: '#fbf7ef', alt: '#e08a35', alt2: '#2b2626', pattern: 'patches', eyes: '#86b84a', wear: 'icecream', blurb: 'Ice cream on the pier, even in December.' },
  { id: 'posh', name: 'Posh Cat', rarity: 'special', sight: 'hotel', spot: [41, 47], base: '#fbfaf7', alt: '#ece6dd', pattern: 'plain', eyes: '#e2a92c', fluff: 1.3, wear: 'bowtie', blurb: 'Staying at the Falmouth Hotel. Room service only.' },
  { id: 'lookout', name: 'Lookout Cat', rarity: 'special', sight: 'point', spot: [308, 171], base: '#1f1d24', alt: '#1f1d24', pattern: 'plain', eyes: '#f5c518', wear: 'telescope', blurb: 'Watching the ships from Pendennis Point.' },
  { id: 'paddler', name: 'Paddling Cat', rarity: 'special', sight: 'swanpool', spot: [-292, 258], base: '#f0892e', alt: '#c25d17', pattern: 'stripes', eyes: '#7bc043', wear: 'ring', blurb: 'Does not like water. Brought a rubber ring anyway.' },
  { id: 'santa', name: 'Santa Paws', rarity: 'santa', base: '#f6f2ea', alt: '#c9302c', pattern: 'plain', eyes: '#5fa8e8', wear: 'santa', blurb: 'Turns up anywhere at Christmas, if you look long enough.' },
];
export const KIND = Object.fromEntries(KINDS.map((k) => [k.id, k]));

export const NAMES = [
  'Pasty', 'Scone', 'Clotted', 'Saffron', 'Kernow', 'Piskie', 'Pilchard', 'Mackerel', 'Kipper', 'Cockle', 'Winkle',
  'Barnacle', 'Pebble', 'Sandy', 'Seaweed', 'Mizzle', 'Dreckly', 'Proper Job', 'Hevva', 'Teasy', 'Jowster', 'Mousehole',
  'Gylly', 'Swanny', 'Dennis', 'Packet', 'Fal', 'Pendle', 'Mevvy', 'Truffle', 'Fudge', 'Crumble', 'Biscuit', 'Treacle',
  'Pudding', 'Tinsel', 'Holly', 'Sprout', 'Bauble', 'Jingle', 'Pickle', 'Noodle', 'Muffin', 'Pumpkin', 'Shrimp', 'Crabby',
  'Gull', 'Anchor', 'Captain', 'Skipper', 'Bosun', 'Lugger', 'Nibbles', 'Whiskers', 'Socks', 'Smudge', 'Marmite',
  'Custard', 'Tiddles', 'Mittens', 'Bramble', 'Pippin', 'Clementine', 'Figgy', 'Nutmeg', 'Ginger Nut', 'Bun', 'Wink',
];
export const SPECIAL_NAMES = {
  pirate: 'Captain Whiskerbeard', surfer: 'Dude', sailor: 'Admiral Purr', fisherman: 'Old Salty', pasty: 'Crimp',
  gallery: 'Pawcasso', icecream: 'Mr Whippy', posh: 'Lady Fluffington', lookout: 'Hawkeye', paddler: 'Splash', santa: 'Santa Paws',
};
