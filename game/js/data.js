// data.js — everything the game is about: the four maps, the fourteen
// aircraft, the two enemy ships, the two aces and the three missions.
// All names are original to the DANGER ZONE series.
export const MAPS = [
  {
    id: 'ocean', key: '1', name: 'CARRIER OCEAN', tag: 'OPEN OCEAN · SUNSET',
    desc: 'A wide sunset ocean. The carrier rides a gentle swell between green islands, with a golden glint path on the water.',
    ace: 'NIGHTHAWK', ship: 'DUSKFANG',
    sky: { zenith: [0.16, 0.28, 0.55], horizon: [1.0, 0.62, 0.32], sun: [1.0, 0.85, 0.55], fog: [0.98, 0.66, 0.42] },
    sunDir: [-0.55, 0.28, -0.78], sunColor: [1.0, 0.72, 0.42], ambient: [0.42, 0.38, 0.42],
    water: { level: 0, deep: [0.05, 0.22, 0.38], crest: [0.35, 0.62, 0.75], glint: 1.0 },
    terrain: { base: 0, amp: 0, islands: true, snow: 0 },
    features: 'OPEN OCEAN · CARRIER · ISLANDS · SUNSET',
  },
  {
    id: 'storm', key: '2', name: 'STORM NIGHT', tag: 'MIDNIGHT THUNDERSTORM',
    desc: 'A midnight storm over a black sea. Lightning splits the clouds, rain streaks the windscreen, whitecaps tear at the waves.',
    ace: 'NIGHTHAWK', ship: 'DUSKFANG',
    sky: { zenith: [0.02, 0.03, 0.08], horizon: [0.10, 0.12, 0.22], sun: [0.75, 0.80, 1.0], fog: [0.07, 0.09, 0.16] },
    sunDir: [0.3, 0.55, -0.6], sunColor: [0.55, 0.62, 0.85], ambient: [0.16, 0.17, 0.24],
    water: { level: 0, deep: [0.01, 0.05, 0.10], crest: [0.35, 0.45, 0.55], glint: 0.4 },
    terrain: { base: 0, amp: 0, islands: true, snow: 0 },
    features: 'THUNDERSTORM · LIGHTNING · RAIN · WHITECAPS',
    storm: true,
  },
  {
    id: 'valley', key: '3', name: 'MOUNTAIN VALLEY', tag: 'GOLDEN DAWN',
    desc: 'A golden dawn valley between forested slopes, a winding river and a still lake. A lakeside village wakes with lit windows and chimney smoke.',
    ace: 'NIGHTHAWK', ship: 'DUSKFANG',
    sky: { zenith: [0.30, 0.52, 0.78], horizon: [1.0, 0.78, 0.52], sun: [1.0, 0.88, 0.60], fog: [0.92, 0.78, 0.60] },
    sunDir: [0.62, 0.30, -0.55], sunColor: [1.0, 0.82, 0.55], ambient: [0.48, 0.44, 0.40],
    water: { level: 6, deep: [0.08, 0.28, 0.38], crest: [0.45, 0.65, 0.70], glint: 0.9 },
    terrain: { base: 90, amp: 420, islands: false, snow: 330 },
    features: 'RIVER VALLEY · PINE FOREST · LAKESIDE VILLAGE',
  },
  {
    id: 'arctic', key: '4', name: 'ARCTIC AURORA', tag: 'POLAR NIGHT',
    desc: 'A polar night under a frozen fjord. Green aurora ripples overhead, icebergs drift in black water, a lighthouse sweeps the ice.',
    ace: 'SNOWBLIND', ship: 'RIMEFANG',
    sky: { zenith: [0.01, 0.03, 0.10], horizon: [0.08, 0.14, 0.26], sun: [0.85, 0.88, 1.0], fog: [0.06, 0.10, 0.18] },
    sunDir: [-0.4, 0.5, 0.5], sunColor: [0.65, 0.72, 0.95], ambient: [0.20, 0.23, 0.34],
    water: { level: 0, deep: [0.01, 0.06, 0.12], crest: [0.30, 0.45, 0.60], glint: 0.7 },
    terrain: { base: 60, amp: 380, islands: false, snow: 40 },
    features: 'FROZEN FJORD · ICEBERGS · SNOW VILLAGE · LIGHTHOUSE',
    aurora: true,
  },
];

// Fourteen aircraft: seven jets, six props, one jet floatplane hero.
export const AIRCRAFT = [
  { id: 'TIDEHAWK', key: '0', group: 'JET FLOATPLANE', hero: true, role: 'JET-POWERED FLOATPLANE · HERO', spd: 3, agi: 4, hull: 3, floats: true, prop: false, colors: { body: [0.95, 0.45, 0.08], wing: [0.95, 0.95, 0.92], tail: [0.95, 0.45, 0.08], trim: [0.10, 0.12, 0.18] }, len: 15, span: 13, desc: 'Jet-powered floatplane — high wing, twin floats, orange-and-white VF-77 livery. The hero of the school.' },
  { id: 'DAWNHAWK', key: '1', group: 'JETS', role: 'BALANCED FIGHTER', spd: 3, agi: 3, hull: 3, prop: false, colors: { body: [0.75, 0.28, 0.12], wing: [0.85, 0.85, 0.82], tail: [0.75, 0.28, 0.12], trim: [0.15, 0.15, 0.2] }, len: 15, span: 12, desc: 'Balanced fighter, red-and-cream school livery.' },
  { id: 'EMBERFALCON', key: '2', group: 'JETS', role: 'FASTEST INTERCEPTOR', spd: 5, agi: 3, hull: 2, prop: false, colors: { body: [0.85, 0.30, 0.05], wing: [0.25, 0.25, 0.30], tail: [0.85, 0.30, 0.05], trim: [0.95, 0.75, 0.2] }, len: 16, span: 10, desc: 'Fastest interceptor, ember orange with dark wings.' },
  { id: 'RIDGEWOLF', key: '3', group: 'JETS', role: 'AGILE DOGFIGHTER', spd: 3, agi: 5, hull: 2, prop: false, colors: { body: [0.35, 0.45, 0.30], wing: [0.55, 0.60, 0.45], tail: [0.35, 0.45, 0.30], trim: [0.9, 0.9, 0.85] }, len: 14, span: 13, desc: 'Agile dogfighter, ridge green camo.' },
  { id: 'STONEHOLD', key: '4', group: 'JETS', role: 'ARMOURED TANK', spd: 2, agi: 2, hull: 5, prop: false, colors: { body: [0.45, 0.45, 0.48], wing: [0.30, 0.30, 0.34], tail: [0.45, 0.45, 0.48], trim: [0.85, 0.65, 0.2] }, len: 15, span: 11, desc: 'Armoured tank, gunmetal grey.' },
  { id: 'MISTWRAITH', key: '5', group: 'JETS', role: 'GUNFIGHTER', spd: 3, agi: 4, hull: 3, prop: false, colors: { body: [0.55, 0.45, 0.70], wing: [0.35, 0.30, 0.50], tail: [0.55, 0.45, 0.70], trim: [0.9, 0.85, 0.95] }, len: 15, span: 12, desc: 'Gunfighter, violet mist livery.' },
  { id: 'GRAINHAWK', key: '6', group: 'PROPS', role: 'AGILE PROP SCOUT', spd: 3, agi: 5, hull: 2, prop: true, colors: { body: [0.80, 0.65, 0.25], wing: [0.85, 0.75, 0.45], tail: [0.80, 0.65, 0.25], trim: [0.2, 0.2, 0.25] }, len: 11, span: 13, desc: 'Agile prop scout, harvest gold.' },
  { id: 'NIGHTWING', key: '7', group: 'PROPS', role: 'FLYING-WING BOMBER', spd: 2, agi: 1, hull: 5, prop: true, colors: { body: [0.12, 0.12, 0.18], wing: [0.18, 0.18, 0.26], tail: [0.12, 0.12, 0.18], trim: [0.7, 0.2, 0.2] }, len: 12, span: 18, desc: 'Flying-wing bomber, midnight black.' },
  { id: 'DAWNHALK', key: '8', group: 'PROPS', role: 'ARCTIC INTERCEPTOR', spd: 3, agi: 4, hull: 3, prop: true, colors: { body: [0.85, 0.85, 0.88], wing: [0.75, 0.80, 0.85], tail: [0.85, 0.30, 0.10], trim: [0.1, 0.2, 0.4] }, len: 12, span: 13, desc: 'Arctic interceptor, white with dawn-red tail.' },
  { id: 'TUNDRAFOX', key: '9', group: 'PROPS', role: 'BUSH PLANE · RUGGED', spd: 2, agi: 4, hull: 4, prop: true, colors: { body: [0.75, 0.45, 0.15], wing: [0.65, 0.40, 0.15], tail: [0.75, 0.45, 0.15], trim: [0.95, 0.9, 0.8] }, len: 10, span: 12, desc: 'Bush plane, rugged tundra orange.' },
  { id: 'FROSTWING', key: 'A', group: 'PROPS', role: 'FLYING BOAT', spd: 2, agi: 3, hull: 4, prop: true, floats: true, colors: { body: [0.70, 0.80, 0.88], wing: [0.85, 0.88, 0.92], tail: [0.30, 0.45, 0.60], trim: [0.95, 0.95, 0.95] }, len: 12, span: 14, desc: 'Flying boat, ice blue and white.' },
  { id: 'AURORAHOUND', key: 'B', group: 'PROPS', role: 'FAST FIGHTER', spd: 4, agi: 3, hull: 2, prop: true, colors: { body: [0.20, 0.55, 0.45], wing: [0.25, 0.65, 0.50], tail: [0.20, 0.55, 0.45], trim: [0.9, 0.95, 0.8] }, len: 12, span: 12, desc: 'Fast fighter, aurora teal.' },
  { id: 'ICEBEAR', key: 'C', group: 'PROPS', role: 'HEAVY BOMBER', spd: 1, agi: 1, hull: 5, prop: true, colors: { body: [0.88, 0.88, 0.90], wing: [0.70, 0.72, 0.75], tail: [0.88, 0.88, 0.90], trim: [0.15, 0.30, 0.55] }, len: 13, span: 17, desc: 'Heavy bomber, polar white.' },
  { id: 'STORMHAWK', key: 'D', group: 'PROPS', role: 'LIGHT SCOUT', spd: 4, agi: 5, hull: 1, prop: true, colors: { body: [0.90, 0.90, 0.88], wing: [0.95, 0.75, 0.25], tail: [0.90, 0.90, 0.88], trim: [0.2, 0.2, 0.2] }, len: 10, span: 12, desc: 'Light scout, storm white and yellow.' },
];

export const SHIPS = {
  DUSKFANG: { name: 'DUSKFANG', role: 'ENEMY DESTROYER', hull: 100, colors: { hull: [0.16, 0.17, 0.22], deck: [0.22, 0.23, 0.28], trim: [0.75, 0.20, 0.15] } },
  RIMEFANG: { name: 'RIMEFANG', role: 'ENEMY ICE DESTROYER', hull: 100, colors: { hull: [0.75, 0.80, 0.85], deck: [0.85, 0.88, 0.92], trim: [0.15, 0.35, 0.65] } },
};

export const ACES = {
  NIGHTHAWK: { name: 'NIGHTHAWK', role: 'ENEMY ACE', hull: 100, colors: { body: [0.10, 0.10, 0.16], wing: [0.16, 0.14, 0.22], tail: [0.55, 0.15, 0.65], trim: [0.85, 0.75, 0.95] }, len: 15, span: 12 },
  SNOWBLIND: { name: 'SNOWBLIND', role: 'ENEMY ACE', hull: 100, colors: { body: [0.85, 0.88, 0.92], wing: [0.70, 0.78, 0.88], tail: [0.20, 0.45, 0.70], trim: [0.95, 0.95, 0.95] }, len: 15, span: 12 },
};

export const MISSIONS = [
  { id: 'chase', key: '1', name: 'TAIL CHASE', desc: 'The enemy ace is fleeing down the valley. Stay on his tail, fly the rings, bring him down.' },
  { id: 'escape', key: '2', name: 'ESCAPE — BREAK THE PURSUIT', desc: 'Three bandits are on your tail — break free. Survive the hunt or shoot them all down.' },
  { id: 'duel', key: '3', name: 'ACE DUEL — MUTUAL CHASE', desc: 'You and the ace take turns hunting each other. First one down loses.' },
];

export const ITEM_KINDS = {
  fuel: { name: 'FUEL DRUM', color: [0.90, 0.25, 0.15], label: 'F' },
  repair: { name: 'REPAIR KIT', color: [0.15, 0.80, 0.35], label: 'R' },
  missile: { name: 'MISSILE PACK', color: [0.85, 0.85, 0.85], label: 'M' },
  shield: { name: 'SHIELD CELL', color: [0.20, 0.55, 1.0], label: 'S' },
  boost: { name: 'BOOST CAN', color: [1.0, 0.60, 0.10], label: 'B' },
};
