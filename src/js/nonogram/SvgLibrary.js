/**
 * SVG Library — Curated manifest of icons suitable for nonogram generation.
 *
 * Each entry describes one design:
 *   id            Unique string identifier
 *   name          Display name
 *   category      Category key (fantasy | animals | nature | food | objects | flags | symbols | digits)
 *   iconifyId     "collection:icon-name" for Iconify CDN  (https://api.iconify.design/)
 *                 OR null if the entry uses inlineSvg instead
 *   inlineSvg     Raw SVG string (used instead of iconifyId for offline/pixel-art entries)
 *   colorMode     'bw' = single-color icon | 'color' = multi-color regions
 *   minGrid       Minimum grid size where the design is clearly recognizable
 *   recommendedGrid  Sweet spot for this design
 *   tags          Searchable keywords
 *
 * CDN URL builder: NonogramSVGRasterizer.iconifyUrl(entry.iconifyId, opts)
 */

// ─── 8-bit Digit Pixel Font (5 wide × 7 tall) ──────────────────────────────
// Each digit is defined as a flat array of 35 bits (row-major, 0=off 1=on).
// prettier-ignore
const _DIGIT_MAPS = [
    // 0
    [0,1,1,1,0, 1,0,0,0,1, 1,0,0,1,1, 1,0,1,0,1, 1,1,0,0,1, 1,0,0,0,1, 0,1,1,1,0],
    // 1
    [0,0,1,0,0, 0,1,1,0,0, 0,0,1,0,0, 0,0,1,0,0, 0,0,1,0,0, 0,0,1,0,0, 0,1,1,1,0],
    // 2
    [0,1,1,1,0, 1,0,0,0,1, 0,0,0,0,1, 0,0,0,1,0, 0,0,1,0,0, 0,1,0,0,0, 1,1,1,1,1],
    // 3
    [0,1,1,1,0, 1,0,0,0,1, 0,0,0,0,1, 0,0,1,1,0, 0,0,0,0,1, 1,0,0,0,1, 0,1,1,1,0],
    // 4
    [1,0,0,0,1, 1,0,0,0,1, 1,0,0,0,1, 1,1,1,1,1, 0,0,0,0,1, 0,0,0,0,1, 0,0,0,0,1],
    // 5
    [1,1,1,1,1, 1,0,0,0,0, 1,1,1,1,0, 0,0,0,0,1, 0,0,0,0,1, 1,0,0,0,1, 0,1,1,1,0],
    // 6
    [0,0,1,1,0, 0,1,0,0,0, 1,0,0,0,0, 1,1,1,1,0, 1,0,0,0,1, 1,0,0,0,1, 0,1,1,1,0],
    // 7
    [1,1,1,1,1, 0,0,0,0,1, 0,0,0,1,0, 0,0,1,0,0, 0,1,0,0,0, 0,1,0,0,0, 0,1,0,0,0],
    // 8
    [0,1,1,1,0, 1,0,0,0,1, 1,0,0,0,1, 0,1,1,1,0, 1,0,0,0,1, 1,0,0,0,1, 0,1,1,1,0],
    // 9
    [0,1,1,1,0, 1,0,0,0,1, 1,0,0,0,1, 0,1,1,1,1, 0,0,0,0,1, 0,0,0,0,1, 0,1,1,1,0],
];

/** Build a pixel-art SVG string from a 35-bit flat digit map (5×7 grid). */
function _makeDigitSVG(bits) {
    const W = 5, H = 7;
    let rects = '';
    for (let i = 0; i < bits.length; i++) {
        if (bits[i]) {
            const x = i % W;
            const y = Math.floor(i / W);
            rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
        }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" fill="#000">${rects}</svg>`;
}

/** Pre-built inline SVGs for digits 0‑9 (no network needed). */
const DIGIT_SVGS = _DIGIT_MAPS.map(_makeDigitSVG);

export const SVG_CATEGORIES = {
    fantasy:  { label: '⚔️ Fantasy',   icon: '⚔️' },
    animals:  { label: '🐾 Animals',   icon: '🐾' },
    nature:   { label: '🌿 Nature',    icon: '🌿' },
    food:     { label: '🍕 Food',      icon: '🍕' },
    objects:  { label: '🔭 Objects',   icon: '🔭' },
    symbols:  { label: '✨ Symbols',   icon: '✨' },
    flags:    { label: '🏳️ Flags',     icon: '🏳️' },
    digits:   { label: '🎮 Numbers',   icon: '🎮' },
};

/** @type {Array<import('./SvgLibraryTypes').SvgEntry>} */
export const SVG_LIBRARY = [

    // ═══════════════════════ FANTASY / ADVENTURE ═══════════════════════

    { id: 'sword',          name: 'Sword',           category: 'fantasy', iconifyId: 'game-icons:sword',               colorMode: 'bw',    minGrid: 8,  recommendedGrid: 15, tags: ['weapon', 'blade', 'medieval', 'knight'] },
    { id: 'axe',            name: 'Battle Axe',      category: 'fantasy', iconifyId: 'game-icons:battle-axe',          colorMode: 'bw',    minGrid: 8,  recommendedGrid: 15, tags: ['weapon', 'axe', 'warrior', 'viking'] },
    { id: 'bow-arrow',      name: 'Bow & Arrow',     category: 'fantasy', iconifyId: 'game-icons:crossbow',            colorMode: 'bw',    minGrid: 10, recommendedGrid: 18, tags: ['weapon', 'bow', 'archer', 'ranged'] },
    { id: 'shield',         name: 'Shield',          category: 'fantasy', iconifyId: 'game-icons:shield',              colorMode: 'bw',    minGrid: 8,  recommendedGrid: 15, tags: ['shield', 'defense', 'knight', 'heraldry'] },
    { id: 'helmet',         name: 'Helmet',          category: 'fantasy', iconifyId: 'game-icons:visored-helm',        colorMode: 'bw',    minGrid: 10, recommendedGrid: 16, tags: ['armor', 'knight', 'medieval', 'helmet'] },
    { id: 'skull',          name: 'Skull',           category: 'fantasy', iconifyId: 'game-icons:skull',               colorMode: 'bw',    minGrid: 8,  recommendedGrid: 15, tags: ['skull', 'death', 'pirate', 'halloween'] },
    { id: 'crown',          name: 'Crown',           category: 'fantasy', iconifyId: 'game-icons:crown',               colorMode: 'bw',    minGrid: 8,  recommendedGrid: 15, tags: ['crown', 'king', 'queen', 'royalty'] },
    { id: 'key',            name: 'Key',             category: 'fantasy', iconifyId: 'game-icons:key',                 colorMode: 'bw',    minGrid: 8,  recommendedGrid: 15, tags: ['key', 'lock', 'mystery', 'treasure'] },
    { id: 'treasure-chest', name: 'Treasure Chest',  category: 'fantasy', iconifyId: 'game-icons:open-treasure-chest', colorMode: 'bw',    minGrid: 12, recommendedGrid: 18, tags: ['treasure', 'chest', 'pirate', 'loot'] },
    { id: 'potion',         name: 'Potion',          category: 'fantasy', iconifyId: 'game-icons:potion-ball',         colorMode: 'bw',    minGrid: 8,  recommendedGrid: 15, tags: ['potion', 'magic', 'alchemy', 'rpg'] },
    { id: 'dragon',         name: 'Dragon',          category: 'fantasy', iconifyId: 'game-icons:dragon',              colorMode: 'bw',    minGrid: 15, recommendedGrid: 25, tags: ['dragon', 'fantasy', 'creature', 'monster'] },
    { id: 'castle',         name: 'Castle',          category: 'fantasy', iconifyId: 'game-icons:castle',              colorMode: 'bw',    minGrid: 15, recommendedGrid: 25, tags: ['castle', 'fortress', 'medieval', 'architecture'] },
    { id: 'torch',          name: 'Torch',           category: 'fantasy', iconifyId: 'game-icons:torch',               colorMode: 'bw',    minGrid: 8,  recommendedGrid: 15, tags: ['torch', 'fire', 'light', 'dungeon'] },
    { id: 'wizard-staff',   name: 'Wizard Staff',    category: 'fantasy', iconifyId: 'game-icons:wizard-staff',        colorMode: 'bw',    minGrid: 10, recommendedGrid: 18, tags: ['wizard', 'staff', 'magic', 'sorcerer'] },
    { id: 'dragon-head',    name: 'Dragon Head',     category: 'fantasy', iconifyId: 'game-icons:dragon-head',         colorMode: 'bw',    minGrid: 12, recommendedGrid: 20, tags: ['dragon', 'head', 'fantasy', 'fire'] },
    { id: 'gem',            name: 'Gem',             category: 'fantasy', iconifyId: 'game-icons:gem',                 colorMode: 'bw',    minGrid: 8,  recommendedGrid: 12, tags: ['gem', 'diamond', 'jewel', 'crystal'] },
    { id: 'magic-wand',     name: 'Magic Wand',      category: 'fantasy', iconifyId: 'game-icons:magic-wand',          colorMode: 'bw',    minGrid: 8,  recommendedGrid: 15, tags: ['wand', 'magic', 'wizard', 'spell'] },
    { id: 'compass-rose',   name: 'Compass Rose',    category: 'fantasy', iconifyId: 'game-icons:compass',             colorMode: 'bw',    minGrid: 12, recommendedGrid: 20, tags: ['compass', 'navigation', 'adventure', 'pirate'] },

    // ═══════════════════════ ANIMALS ════════════════════════════════════

    { id: 'cat',        name: 'Cat',         category: 'animals', iconifyId: 'noto:cat',             colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['cat', 'pet', 'animal', 'kitten'] },
    { id: 'dog',        name: 'Dog',         category: 'animals', iconifyId: 'noto:dog',             colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['dog', 'pet', 'puppy', 'animal'] },
    { id: 'fox',        name: 'Fox',         category: 'animals', iconifyId: 'noto:fox',             colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['fox', 'wild', 'animal', 'cunning'] },
    { id: 'wolf',       name: 'Wolf',        category: 'animals', iconifyId: 'game-icons:wolf-head', colorMode: 'bw',    minGrid: 12, recommendedGrid: 20, tags: ['wolf', 'wild', 'animal', 'pack'] },
    { id: 'owl',        name: 'Owl',         category: 'animals', iconifyId: 'noto:owl',             colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['owl', 'bird', 'wisdom', 'night'] },
    { id: 'eagle',      name: 'Eagle',       category: 'animals', iconifyId: 'noto:eagle',           colorMode: 'color', minGrid: 15, recommendedGrid: 22, tags: ['eagle', 'bird', 'freedom', 'raptor'] },
    { id: 'fish',       name: 'Tropical Fish', category: 'animals', iconifyId: 'noto:tropical-fish', colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['fish', 'tropical', 'ocean', 'aquarium'] },
    { id: 'butterfly',  name: 'Butterfly',   category: 'animals', iconifyId: 'noto:butterfly',       colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['butterfly', 'insect', 'wing', 'nature'] },
    { id: 'elephant',   name: 'Elephant',    category: 'animals', iconifyId: 'noto:elephant',        colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['elephant', 'large', 'africa', 'animal'] },
    { id: 'bear',       name: 'Bear',        category: 'animals', iconifyId: 'noto:bear',            colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['bear', 'animal', 'forest', 'grizzly'] },
    { id: 'rabbit',     name: 'Rabbit',      category: 'animals', iconifyId: 'noto:rabbit',          colorMode: 'color', minGrid: 12, recommendedGrid: 18, tags: ['rabbit', 'bunny', 'easter', 'pet'] },
    { id: 'penguin',    name: 'Penguin',     category: 'animals', iconifyId: 'noto:penguin',         colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['penguin', 'arctic', 'bird', 'cute'] },
    { id: 'whale',      name: 'Whale',       category: 'animals', iconifyId: 'noto:whale',           colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['whale', 'ocean', 'marine', 'large'] },
    { id: 'shark',      name: 'Shark',       category: 'animals', iconifyId: 'noto:shark',           colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['shark', 'ocean', 'predator', 'fish'] },
    { id: 'crab',       name: 'Crab',        category: 'animals', iconifyId: 'noto:crab',            colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['crab', 'ocean', 'shellfish', 'claw'] },
    { id: 'octopus',    name: 'Octopus',     category: 'animals', iconifyId: 'noto:octopus',         colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['octopus', 'ocean', 'tentacle', 'squid'] },
    { id: 'bee',        name: 'Bee',         category: 'animals', iconifyId: 'noto:honeybee',        colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['bee', 'insect', 'honey', 'flower'] },
    { id: 'spider',     name: 'Spider',      category: 'animals', iconifyId: 'game-icons:spider',    colorMode: 'bw',    minGrid: 12, recommendedGrid: 20, tags: ['spider', 'insect', 'web', 'halloween'] },
    { id: 'dinosaur',   name: 'Dinosaur',    category: 'animals', iconifyId: 'noto:t-rex',           colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['dinosaur', 'trex', 'fossil', 'prehistoric'] },
    { id: 'unicorn',    name: 'Unicorn',     category: 'animals', iconifyId: 'noto:unicorn',         colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['unicorn', 'magic', 'horse', 'fantasy'] },
    { id: 'lion',       name: 'Lion',        category: 'animals', iconifyId: 'noto:lion',            colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['lion', 'animal', 'africa', 'mane'] },

    // ═══════════════════════ NATURE ══════════════════════════════════════

    { id: 'tree',         name: 'Tree',          category: 'nature', iconifyId: 'noto:deciduous-tree',  colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['tree', 'nature', 'forest', 'plant'] },
    { id: 'pine-tree',    name: 'Pine Tree',     category: 'nature', iconifyId: 'noto:evergreen-tree',  colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['pine', 'christmas', 'winter', 'forest'] },
    { id: 'rose',         name: 'Rose',          category: 'nature', iconifyId: 'noto:rose',            colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['rose', 'flower', 'love', 'red'] },
    { id: 'sunflower',    name: 'Sunflower',     category: 'nature', iconifyId: 'noto:sunflower',       colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['sunflower', 'flower', 'yellow', 'sun'] },
    { id: 'leaf',         name: 'Leaf',          category: 'nature', iconifyId: 'noto:fallen-leaf',     colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['leaf', 'autumn', 'fall', 'plant'] },
    { id: 'mushroom',     name: 'Mushroom',      category: 'nature', iconifyId: 'noto:mushroom',        colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['mushroom', 'fungus', 'forest', 'mario'] },
    { id: 'sun',          name: 'Sun',           category: 'nature', iconifyId: 'noto:sun',             colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['sun', 'star', 'sky', 'weather'] },
    { id: 'moon',         name: 'Moon',          category: 'nature', iconifyId: 'noto:full-moon',       colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['moon', 'night', 'sky', 'crescent'] },
    { id: 'cloud',        name: 'Cloud',         category: 'nature', iconifyId: 'noto:cloud',           colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['cloud', 'weather', 'sky', 'rain'] },
    { id: 'snowflake',    name: 'Snowflake',     category: 'nature', iconifyId: 'noto:snowflake',       colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['snowflake', 'winter', 'snow', 'ice'] },
    { id: 'mountain',     name: 'Mountain',      category: 'nature', iconifyId: 'game-icons:mountains', colorMode: 'bw',    minGrid: 12, recommendedGrid: 20, tags: ['mountain', 'peak', 'nature', 'hiking'] },
    { id: 'flame',        name: 'Fire',          category: 'nature', iconifyId: 'noto:fire',            colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['fire', 'flame', 'hot', 'danger'] },
    { id: 'wave',         name: 'Wave',          category: 'nature', iconifyId: 'noto:water-wave',      colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['wave', 'ocean', 'water', 'sea'] },
    { id: 'cactus',       name: 'Cactus',        category: 'nature', iconifyId: 'noto:cactus',          colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['cactus', 'desert', 'plant', 'western'] },
    { id: 'rainbow',      name: 'Rainbow',       category: 'nature', iconifyId: 'noto:rainbow',         colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['rainbow', 'color', 'sky', 'weather'] },
    { id: 'lightning',    name: 'Lightning',     category: 'nature', iconifyId: 'noto:lightning',       colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['lightning', 'storm', 'thunder', 'electric'] },

    // ═══════════════════════ FOOD ════════════════════════════════════════

    { id: 'pizza',      name: 'Pizza',         category: 'food', iconifyId: 'noto:pizza',              colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['pizza', 'food', 'italian', 'cheese'] },
    { id: 'sushi',      name: 'Sushi',         category: 'food', iconifyId: 'noto:sushi',              colorMode: 'color', minGrid: 10, recommendedGrid: 20, tags: ['sushi', 'food', 'japanese', 'fish'] },
    { id: 'ramen',      name: 'Ramen',         category: 'food', iconifyId: 'noto:steaming-bowl',      colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['ramen', 'noodle', 'japanese', 'soup'] },
    { id: 'burger',     name: 'Burger',        category: 'food', iconifyId: 'noto:hamburger',          colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['burger', 'hamburger', 'fast food', 'american'] },
    { id: 'taco',       name: 'Taco',          category: 'food', iconifyId: 'noto:taco',              colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['taco', 'mexican', 'food', 'wrap'] },
    { id: 'ice-cream',  name: 'Ice Cream',     category: 'food', iconifyId: 'noto:ice-cream',         colorMode: 'color', minGrid: 8,  recommendedGrid: 16, tags: ['ice cream', 'dessert', 'cone', 'sweet'] },
    { id: 'cake',       name: 'Birthday Cake', category: 'food', iconifyId: 'noto:birthday-cake',     colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['cake', 'birthday', 'dessert', 'celebration'] },
    { id: 'donut',      name: 'Donut',         category: 'food', iconifyId: 'noto:doughnut',          colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['donut', 'doughnut', 'dessert', 'sweet'] },
    { id: 'strawberry', name: 'Strawberry',    category: 'food', iconifyId: 'noto:strawberry',        colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['strawberry', 'fruit', 'red', 'sweet'] },
    { id: 'cherry',     name: 'Cherry',        category: 'food', iconifyId: 'noto:cherries',          colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['cherry', 'fruit', 'red', 'sweet'] },
    { id: 'apple',      name: 'Apple',         category: 'food', iconifyId: 'noto:red-apple',         colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['apple', 'fruit', 'red', 'healthy'] },
    { id: 'pineapple',  name: 'Pineapple',     category: 'food', iconifyId: 'noto:pineapple',         colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['pineapple', 'tropical', 'fruit', 'yellow'] },
    { id: 'lemon',      name: 'Lemon',         category: 'food', iconifyId: 'noto:lemon',             colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['lemon', 'citrus', 'fruit', 'yellow', 'sour'] },
    { id: 'coffee',     name: 'Coffee',        category: 'food', iconifyId: 'noto:hot-beverage',      colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['coffee', 'tea', 'drink', 'hot'] },

    // ═══════════════════════ OBJECTS ═════════════════════════════════════

    { id: 'camera',       name: 'Camera',       category: 'objects', iconifyId: 'noto:camera',             colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['camera', 'photo', 'photography', 'lens'] },
    { id: 'telescope',    name: 'Telescope',    category: 'objects', iconifyId: 'noto:telescope',          colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['telescope', 'space', 'astronomy', 'science'] },
    { id: 'hourglass',    name: 'Hourglass',    category: 'objects', iconifyId: 'noto:hourglass-done',     colorMode: 'color', minGrid: 8,  recommendedGrid: 16, tags: ['hourglass', 'time', 'sand', 'vintage'] },
    { id: 'lantern',      name: 'Lantern',      category: 'objects', iconifyId: 'noto:lantern',            colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['lantern', 'light', 'chinese', 'festival'] },
    { id: 'anchor',       name: 'Anchor',       category: 'objects', iconifyId: 'game-icons:anchor',       colorMode: 'bw',    minGrid: 10, recommendedGrid: 18, tags: ['anchor', 'ship', 'sea', 'nautical'] },
    { id: 'lighthouse',   name: 'Lighthouse',   category: 'objects', iconifyId: 'game-icons:lighthouse',   colorMode: 'bw',    minGrid: 15, recommendedGrid: 25, tags: ['lighthouse', 'sea', 'navigation', 'tower'] },
    { id: 'rocket',       name: 'Rocket',       category: 'objects', iconifyId: 'noto:rocket',             colorMode: 'color', minGrid: 10, recommendedGrid: 20, tags: ['rocket', 'space', 'launch', 'nasa'] },
    { id: 'bicycle',      name: 'Bicycle',      category: 'objects', iconifyId: 'noto:bicycle',            colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['bicycle', 'bike', 'cycling', 'transport'] },
    { id: 'book',         name: 'Book',         category: 'objects', iconifyId: 'noto:open-book',          colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['book', 'reading', 'library', 'knowledge'] },
    { id: 'magnifier',    name: 'Magnifier',    category: 'objects', iconifyId: 'noto:magnifying-glass-tilted-left', colorMode: 'color', minGrid: 8, recommendedGrid: 15, tags: ['magnifier', 'search', 'detective', 'inspect'] },
    { id: 'trophy',       name: 'Trophy',       category: 'objects', iconifyId: 'noto:trophy',             colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['trophy', 'prize', 'winner', 'gold'] },
    { id: 'chess',        name: 'Chess Knight', category: 'objects', iconifyId: 'game-icons:chess-knight', colorMode: 'bw',    minGrid: 10, recommendedGrid: 18, tags: ['chess', 'knight', 'horse', 'game'] },
    { id: 'umbrella',     name: 'Umbrella',     category: 'objects', iconifyId: 'noto:umbrella',           colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['umbrella', 'rain', 'weather', 'protection'] },
    { id: 'musical-note', name: 'Music Note',   category: 'objects', iconifyId: 'noto:musical-note',       colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['music', 'note', 'melody', 'sound'] },
    { id: 'guitar',       name: 'Guitar',       category: 'objects', iconifyId: 'noto:guitar',             colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['guitar', 'music', 'instrument', 'rock'] },

    // ═══════════════════════ SYMBOLS / GEOMETRY ══════════════════════════

    { id: 'heart',        name: 'Heart',        category: 'symbols', iconifyId: 'noto:red-heart',           colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['heart', 'love', 'valentine', 'emotion'] },
    { id: 'star',         name: 'Star',         category: 'symbols', iconifyId: 'noto:star',                colorMode: 'color', minGrid: 8,  recommendedGrid: 12, tags: ['star', 'shape', 'celestial', 'five-pointed'] },
    { id: 'yin-yang',     name: 'Yin Yang',     category: 'symbols', iconifyId: 'game-icons:yin-yang',      colorMode: 'bw',    minGrid: 10, recommendedGrid: 18, tags: ['yin yang', 'balance', 'zen', 'symbol'] },
    { id: 'peace',        name: 'Peace Sign',   category: 'symbols', iconifyId: 'noto:peace-symbol',        colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['peace', 'symbol', 'hippie', '60s'] },
    { id: 'infinity',     name: 'Infinity',     category: 'symbols', iconifyId: 'noto:infinity',            colorMode: 'color', minGrid: 8,  recommendedGrid: 15, tags: ['infinity', 'symbol', 'eternal', 'math'] },
    { id: 'snowman',      name: 'Snowman',      category: 'symbols', iconifyId: 'noto:snowman',             colorMode: 'color', minGrid: 10, recommendedGrid: 20, tags: ['snowman', 'winter', 'christmas', 'snow'] },
    { id: 'pumpkin',      name: 'Pumpkin',      category: 'symbols', iconifyId: 'noto:jack-o-lantern',      colorMode: 'color', minGrid: 12, recommendedGrid: 22, tags: ['pumpkin', 'halloween', 'lantern', 'autumn'] },
    { id: 'ghost',        name: 'Ghost',        category: 'symbols', iconifyId: 'noto:ghost',               colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['ghost', 'halloween', 'spooky', 'spirit'] },
    { id: 'alien',        name: 'Alien',        category: 'symbols', iconifyId: 'noto:alien',               colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['alien', 'space', 'ufo', 'extraterrestrial'] },
    { id: 'robot',        name: 'Robot',        category: 'symbols', iconifyId: 'noto:robot',               colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['robot', 'ai', 'machine', 'futuristic'] },

    // ═══════════════════════ FLAGS ═══════════════════════════════════════
    // colorRegions per flag is usually 2-5, ideal for color nonograms.
    // minGrid 15×10 (landscape); use rectangular grids for best results.

    { id: 'flag-usa',     name: 'USA Flag',     category: 'flags', iconifyId: 'flag:us-4x3',     colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['usa', 'america', 'flag', 'stars', 'stripes'] },
    { id: 'flag-gb',      name: 'UK Flag',      category: 'flags', iconifyId: 'flag:gb-4x3',     colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['uk', 'britain', 'england', 'flag', 'union jack'] },
    { id: 'flag-jp',      name: 'Japan Flag',   category: 'flags', iconifyId: 'flag:jp-4x3',     colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['japan', 'japanese', 'flag', 'red', 'circle'] },
    { id: 'flag-fr',      name: 'France Flag',  category: 'flags', iconifyId: 'flag:fr-4x3',     colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['france', 'french', 'flag', 'tricolor'] },
    { id: 'flag-de',      name: 'Germany Flag', category: 'flags', iconifyId: 'flag:de-4x3',     colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['germany', 'german', 'flag', 'stripes'] },
    { id: 'flag-ca',      name: 'Canada Flag',  category: 'flags', iconifyId: 'flag:ca-4x3',     colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['canada', 'canadian', 'flag', 'maple leaf'] },
    { id: 'flag-au',      name: 'Australia',    category: 'flags', iconifyId: 'flag:au-4x3',     colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['australia', 'aussie', 'flag'] },
    { id: 'flag-br',      name: 'Brazil Flag',  category: 'flags', iconifyId: 'flag:br-4x3',     colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['brazil', 'brazilian', 'flag', 'green'] },
    { id: 'flag-it',      name: 'Italy Flag',   category: 'flags', iconifyId: 'flag:it-4x3',     colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['italy', 'italian', 'flag', 'tricolor'] },
    { id: 'flag-se',      name: 'Sweden Flag',  category: 'flags', iconifyId: 'flag:se-4x3',     colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['sweden', 'swedish', 'flag', 'cross'] },
    { id: 'flag-no',      name: 'Norway Flag',  category: 'flags', iconifyId: 'flag:no-4x3',     colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['norway', 'norwegian', 'flag', 'cross'] },
    { id: 'flag-mx',      name: 'Mexico Flag',  category: 'flags', iconifyId: 'flag:mx-4x3',     colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['mexico', 'mexican', 'flag'] },
    { id: 'flag-tr',      name: 'Turkey Flag',  category: 'flags', iconifyId: 'flag:tr-4x3',     colorMode: 'color', minGrid: 12, recommendedGrid: 20, tags: ['turkey', 'turkish', 'flag', 'crescent'] },
    { id: 'flag-ch',      name: 'Swiss Flag',   category: 'flags', iconifyId: 'flag:ch-4x3',     colorMode: 'color', minGrid: 10, recommendedGrid: 18, tags: ['switzerland', 'swiss', 'flag', 'cross'] },
    { id: 'flag-za',      name: 'S Africa Flag',category: 'flags', iconifyId: 'flag:za-4x3',     colorMode: 'color', minGrid: 15, recommendedGrid: 25, tags: ['south africa', 'flag', 'rainbow'] },

    // ═══════════════════════ 8-BIT DIGITS ════════════════════════════════════
    // Inline pixel-art SVGs — no network request needed. 5×7 font, scales to any grid.

    { id: 'digit-0', name: 'Digit 0', category: 'digits', iconifyId: null, inlineSvg: DIGIT_SVGS[0], colorMode: 'bw', minGrid: 5,  recommendedGrid: 10, tags: ['0', 'zero',  'number', 'digit', '8-bit', 'pixel'] },
    { id: 'digit-1', name: 'Digit 1', category: 'digits', iconifyId: null, inlineSvg: DIGIT_SVGS[1], colorMode: 'bw', minGrid: 5,  recommendedGrid: 10, tags: ['1', 'one',   'number', 'digit', '8-bit', 'pixel'] },
    { id: 'digit-2', name: 'Digit 2', category: 'digits', iconifyId: null, inlineSvg: DIGIT_SVGS[2], colorMode: 'bw', minGrid: 5,  recommendedGrid: 10, tags: ['2', 'two',   'number', 'digit', '8-bit', 'pixel'] },
    { id: 'digit-3', name: 'Digit 3', category: 'digits', iconifyId: null, inlineSvg: DIGIT_SVGS[3], colorMode: 'bw', minGrid: 5,  recommendedGrid: 10, tags: ['3', 'three', 'number', 'digit', '8-bit', 'pixel'] },
    { id: 'digit-4', name: 'Digit 4', category: 'digits', iconifyId: null, inlineSvg: DIGIT_SVGS[4], colorMode: 'bw', minGrid: 5,  recommendedGrid: 10, tags: ['4', 'four',  'number', 'digit', '8-bit', 'pixel'] },
    { id: 'digit-5', name: 'Digit 5', category: 'digits', iconifyId: null, inlineSvg: DIGIT_SVGS[5], colorMode: 'bw', minGrid: 5,  recommendedGrid: 10, tags: ['5', 'five',  'number', 'digit', '8-bit', 'pixel'] },
    { id: 'digit-6', name: 'Digit 6', category: 'digits', iconifyId: null, inlineSvg: DIGIT_SVGS[6], colorMode: 'bw', minGrid: 5,  recommendedGrid: 10, tags: ['6', 'six',   'number', 'digit', '8-bit', 'pixel'] },
    { id: 'digit-7', name: 'Digit 7', category: 'digits', iconifyId: null, inlineSvg: DIGIT_SVGS[7], colorMode: 'bw', minGrid: 5,  recommendedGrid: 10, tags: ['7', 'seven', 'number', 'digit', '8-bit', 'pixel'] },
    { id: 'digit-8', name: 'Digit 8', category: 'digits', iconifyId: null, inlineSvg: DIGIT_SVGS[8], colorMode: 'bw', minGrid: 5,  recommendedGrid: 10, tags: ['8', 'eight', 'number', 'digit', '8-bit', 'pixel'] },
    { id: 'digit-9', name: 'Digit 9', category: 'digits', iconifyId: null, inlineSvg: DIGIT_SVGS[9], colorMode: 'bw', minGrid: 5,  recommendedGrid: 10, tags: ['9', 'nine',  'number', 'digit', '8-bit', 'pixel'] },
];

/**
 * Get all entries for a category.
 */
export function getByCategory(category) {
    return SVG_LIBRARY.filter(e => e.category === category);
}

/**
 * Search entries by name or tags.
 */
export function searchLibrary(query) {
    if (!query || !query.trim()) return SVG_LIBRARY;
    const q = query.toLowerCase().trim();
    return SVG_LIBRARY.filter(e =>
        e.name.toLowerCase().includes(q) ||
        e.tags.some(t => t.includes(q))
    );
}

/**
 * Get a single entry by id.
 */
export function getById(id) {
    return SVG_LIBRARY.find(e => e.id === id) || null;
}
