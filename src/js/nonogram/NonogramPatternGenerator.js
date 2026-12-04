/**
 * NonogramPatternGenerator — Procedural drawing engine for nonogram designs.
 * Uses scalable drawing primitives so recipes work at any grid size.
 */
export class NonogramPatternGenerator {
    constructor(size) {
        this.size = size;
        this.grid = Array.from({ length: size }, () => Array(size).fill(0));
    }

    // ── Drawing Primitives ──────────────────────────────

    /** Scale a 0-1 coordinate to grid space */
    s(v) { return Math.round(v * (this.size - 1)); }

    set(x, y, v = 1) {
        x = Math.round(x); y = Math.round(y);
        if (x >= 0 && x < this.size && y >= 0 && y < this.size) this.grid[y][x] = v;
    }

    get(x, y) {
        x = Math.round(x); y = Math.round(y);
        if (x >= 0 && x < this.size && y >= 0 && y < this.size) return this.grid[y][x];
        return -1;
    }

    clear() { this.grid = Array.from({ length: this.size }, () => Array(this.size).fill(0)); }

    rect(x, y, w, h, filled = true) {
        for (let r = y; r < y + h; r++) {
            for (let c = x; c < x + w; c++) {
                if (filled || r === y || r === y + h - 1 || c === x || c === x + w - 1) {
                    this.set(c, r);
                }
            }
        }
    }

    circle(cx, cy, r, filled = true) {
        for (let y = -r; y <= r; y++) {
            for (let x = -r; x <= r; x++) {
                const dist = Math.sqrt(x * x + y * y);
                if (filled ? dist <= r : Math.abs(dist - r) < 0.8) {
                    this.set(cx + x, cy + y);
                }
            }
        }
    }

    ellipse(cx, cy, rx, ry, filled = true) {
        for (let y = -ry; y <= ry; y++) {
            for (let x = -rx; x <= rx; x++) {
                const d = (x * x) / (rx * rx) + (y * y) / (ry * ry);
                if (filled ? d <= 1 : Math.abs(d - 1) < 0.15) {
                    this.set(cx + x, cy + y);
                }
            }
        }
    }

    line(x1, y1, x2, y2) {
        const dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1);
        const sx = x1 < x2 ? 1 : -1, sy = y1 < y2 ? 1 : -1;
        let err = dx - dy;
        while (true) {
            this.set(x1, y1);
            if (x1 === x2 && y1 === y2) break;
            const e2 = 2 * err;
            if (e2 > -dy) { err -= dy; x1 += sx; }
            if (e2 < dx) { err += dx; y1 += sy; }
        }
    }

    triangle(x1, y1, x2, y2, x3, y3, filled = true) {
        if (!filled) {
            this.line(x1, y1, x2, y2);
            this.line(x2, y2, x3, y3);
            this.line(x3, y3, x1, y1);
            return;
        }
        const minY = Math.min(y1, y2, y3), maxY = Math.max(y1, y2, y3);
        const minX = Math.min(x1, x2, x3), maxX = Math.max(x1, x2, x3);
        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                if (this._pointInTriangle(x, y, x1, y1, x2, y2, x3, y3)) this.set(x, y);
            }
        }
    }

    _pointInTriangle(px, py, x1, y1, x2, y2, x3, y3) {
        const d1 = (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
        const d2 = (px - x3) * (y2 - y3) - (x2 - x3) * (py - y3);
        const d3 = (px - x1) * (y3 - y1) - (x3 - x1) * (py - y1);
        const hasNeg = (d1 < 0) || (d2 < 0) || (d3 < 0);
        const hasPos = (d1 > 0) || (d2 > 0) || (d3 > 0);
        return !(hasNeg && hasPos);
    }

    floodFill(x, y) {
        x = Math.round(x); y = Math.round(y);
        if (this.get(x, y) !== 0) return;
        const stack = [[x, y]];
        while (stack.length) {
            const [cx, cy] = stack.pop();
            if (this.get(cx, cy) !== 0) continue;
            this.set(cx, cy);
            if (cx > 0) stack.push([cx - 1, cy]);
            if (cx < this.size - 1) stack.push([cx + 1, cy]);
            if (cy > 0) stack.push([cx, cy - 1]);
            if (cy < this.size - 1) stack.push([cx, cy + 1]);
        }
    }

    mirrorH() {
        const h = this.size;
        const half = Math.floor(this.size / 2);
        for (let r = 0; r < h; r++) {
            for (let c = 0; c < half; c++) {
                this.grid[r][this.size - 1 - c] = this.grid[r][c];
            }
        }
    }

    mirrorV() {
        const half = Math.floor(this.size / 2);
        for (let r = 0; r < half; r++) {
            this.grid[this.size - 1 - r] = [...this.grid[r]];
        }
    }

    invert() {
        for (let r = 0; r < this.size; r++)
            for (let c = 0; c < this.size; c++)
                this.grid[r][c] = this.grid[r][c] ? 0 : 1;
    }

    getGrid() { return this.grid.map(r => [...r]); }

    // ── Static catalog ──────────────────────────────────

    static CATEGORIES = {
        animals: {
            label: '🐾 Animals',
            designs: ['Cat Face', 'Dog', 'Bird', 'Fish', 'Butterfly', 'Rabbit', 'Turtle', 'Owl']
        },
        nature: {
            label: '🌿 Nature',
            designs: ['Tree', 'Flower', 'Sun', 'Cloud', 'Mountain', 'Leaf', 'Mushroom', 'Cactus']
        },
        objects: {
            label: '🏠 Objects',
            designs: ['House', 'Car', 'Heart', 'Star', 'Cup', 'Key', 'Umbrella', 'Anchor']
        },
        symbols: {
            label: '⚡ Symbols',
            designs: ['Smiley', 'Music Note', 'Skull', 'Crown', 'Diamond', 'Lightning', 'Peace', 'Arrow']
        },
        scenes: {
            label: '🏔️ Scenes',
            designs: ['Lighthouse', 'Sailboat', 'Cityscape', 'Castle', 'Rocket', 'Island', 'Windmill', 'Train']
        }
    };

    /**
     * Generate a pattern
     * @param {string} category - category key
     * @param {string} design - design name
     * @param {number} size - grid size
     * @returns {number[][]} binary grid
     */
    static generate(category, design, size) {
        const gen = new NonogramPatternGenerator(size);
        const key = `${category}_${design.toLowerCase().replace(/\s+/g, '')}`;
        const fn = RECIPES[key];
        if (fn) {
            fn(gen, size);
        } else {
            // Fallback: generate a simple geometric pattern
            gen.circle(Math.floor(size / 2), Math.floor(size / 2), Math.floor(size / 3), true);
        }
        return gen.getGrid();
    }

    static generateRandom(size) {
        const cats = Object.keys(NonogramPatternGenerator.CATEGORIES);
        const cat = cats[Math.floor(Math.random() * cats.length)];
        const designs = NonogramPatternGenerator.CATEGORIES[cat].designs;
        const design = designs[Math.floor(Math.random() * designs.length)];
        return {
            category: cat,
            design,
            grid: NonogramPatternGenerator.generate(cat, design, size)
        };
    }
}

// ── Recipe functions ────────────────────────────────────
// Each takes (gen, size). Use gen.s(0-1) for scalable coords.

const RECIPES = {};
const R = (key, fn) => { RECIPES[key] = fn; };

// ═══════════════════ ANIMALS ═══════════════════════════

R('animals_catface', (g, n) => {
    const c = Math.floor(n / 2), r = Math.floor(n * 0.35);
    // Head
    g.circle(c, Math.floor(n * 0.5), r, true);
    // Ears
    const earW = Math.floor(r * 0.5);
    g.triangle(c - r, Math.floor(n * 0.5) - r, c - r + earW, Math.floor(n * 0.5) - r - earW * 2, c - r + earW * 2, Math.floor(n * 0.5) - r, true);
    g.triangle(c + r, Math.floor(n * 0.5) - r, c + r - earW, Math.floor(n * 0.5) - r - earW * 2, c + r - earW * 2, Math.floor(n * 0.5) - r, true);
    // Eyes (hollow)
    const eyeR = Math.max(1, Math.floor(r * 0.15));
    g.circle(c - Math.floor(r * 0.4), Math.floor(n * 0.45), eyeR, false);
    g.circle(c + Math.floor(r * 0.4), Math.floor(n * 0.45), eyeR, false);
    // Nose
    g.set(c, Math.floor(n * 0.55));
    // Mouth
    const mY = Math.floor(n * 0.6);
    g.line(c, Math.floor(n * 0.55) + 1, c - Math.floor(r * 0.2), mY);
    g.line(c, Math.floor(n * 0.55) + 1, c + Math.floor(r * 0.2), mY);
    // Whiskers
    const wLen = Math.floor(r * 0.6);
    g.line(c - Math.floor(r * 0.3), Math.floor(n * 0.55), c - Math.floor(r * 0.3) - wLen, Math.floor(n * 0.52));
    g.line(c - Math.floor(r * 0.3), Math.floor(n * 0.57), c - Math.floor(r * 0.3) - wLen, Math.floor(n * 0.57));
    g.line(c + Math.floor(r * 0.3), Math.floor(n * 0.55), c + Math.floor(r * 0.3) + wLen, Math.floor(n * 0.52));
    g.line(c + Math.floor(r * 0.3), Math.floor(n * 0.57), c + Math.floor(r * 0.3) + wLen, Math.floor(n * 0.57));
});

R('animals_dog', (g, n) => {
    const c = Math.floor(n / 2), hy = Math.floor(n * 0.4);
    const hr = Math.floor(n * 0.3);
    g.ellipse(c, hy, hr, Math.floor(hr * 0.85), true);
    // Floppy ears
    const earR = Math.floor(hr * 0.35);
    g.ellipse(c - hr + earR - 1, hy + Math.floor(hr * 0.3), earR, Math.floor(earR * 1.5), true);
    g.ellipse(c + hr - earR + 1, hy + Math.floor(hr * 0.3), earR, Math.floor(earR * 1.5), true);
    // Eyes
    const eyeOff = Math.floor(hr * 0.35);
    g.circle(c - eyeOff, hy - Math.floor(hr * 0.15), Math.max(1, Math.floor(hr * 0.1)), true);
    g.circle(c + eyeOff, hy - Math.floor(hr * 0.15), Math.max(1, Math.floor(hr * 0.1)), true);
    // Snout
    const snoutR = Math.floor(hr * 0.35);
    g.ellipse(c, hy + Math.floor(hr * 0.35), snoutR, Math.floor(snoutR * 0.6), false);
    g.set(c, hy + Math.floor(hr * 0.2));
    // Body
    g.ellipse(c, Math.floor(n * 0.72), Math.floor(n * 0.22), Math.floor(n * 0.18), true);
    // Legs
    const legW = Math.max(2, Math.floor(n * 0.06));
    g.rect(c - Math.floor(n * 0.15), Math.floor(n * 0.82), legW, Math.floor(n * 0.15), true);
    g.rect(c + Math.floor(n * 0.1), Math.floor(n * 0.82), legW, Math.floor(n * 0.15), true);
});

R('animals_bird', (g, n) => {
    const c = Math.floor(n / 2);
    // Body
    g.ellipse(c, Math.floor(n * 0.5), Math.floor(n * 0.25), Math.floor(n * 0.15), true);
    // Head
    g.circle(c + Math.floor(n * 0.2), Math.floor(n * 0.33), Math.floor(n * 0.1), true);
    // Beak
    const bx = c + Math.floor(n * 0.32);
    g.triangle(bx, Math.floor(n * 0.33), bx + Math.floor(n * 0.1), Math.floor(n * 0.33), bx, Math.floor(n * 0.36), true);
    // Eye
    g.set(c + Math.floor(n * 0.23), Math.floor(n * 0.31), 0);
    // Wing
    g.ellipse(c - Math.floor(n * 0.05), Math.floor(n * 0.47), Math.floor(n * 0.18), Math.floor(n * 0.08), false);
    // Tail
    g.triangle(c - Math.floor(n * 0.25), Math.floor(n * 0.48), c - Math.floor(n * 0.4), Math.floor(n * 0.4), c - Math.floor(n * 0.38), Math.floor(n * 0.55), true);
    // Legs
    g.line(c, Math.floor(n * 0.63), c - Math.floor(n * 0.04), Math.floor(n * 0.75));
    g.line(c + Math.floor(n * 0.08), Math.floor(n * 0.63), c + Math.floor(n * 0.12), Math.floor(n * 0.75));
});

R('animals_fish', (g, n) => {
    const c = Math.floor(n / 2), cy = Math.floor(n / 2);
    g.ellipse(c, cy, Math.floor(n * 0.35), Math.floor(n * 0.18), true);
    // Tail
    const tx = c - Math.floor(n * 0.35);
    g.triangle(tx, cy, tx - Math.floor(n * 0.15), cy - Math.floor(n * 0.15), tx - Math.floor(n * 0.15), cy + Math.floor(n * 0.15), true);
    // Eye
    g.circle(c + Math.floor(n * 0.18), cy - Math.floor(n * 0.03), Math.max(1, Math.floor(n * 0.04)), false);
    // Fin top
    g.triangle(c, cy - Math.floor(n * 0.18), c - Math.floor(n * 0.08), cy - Math.floor(n * 0.32), c + Math.floor(n * 0.08), cy - Math.floor(n * 0.18), true);
    // Scales pattern
    for (let i = 0; i < 3; i++) {
        const sx = c - Math.floor(n * 0.1) + i * Math.floor(n * 0.1);
        g.set(sx, cy, 0);
    }
});

R('animals_butterfly', (g, n) => {
    const c = Math.floor(n / 2), cy = Math.floor(n / 2);
    // Body
    g.rect(c - 1, Math.floor(n * 0.25), Math.min(3, Math.ceil(n * 0.08)), Math.floor(n * 0.5), true);
    // Upper wings
    const wr = Math.floor(n * 0.28);
    g.ellipse(c - Math.floor(n * 0.2), cy - Math.floor(n * 0.1), wr, Math.floor(wr * 0.65), true);
    g.ellipse(c + Math.floor(n * 0.2), cy - Math.floor(n * 0.1), wr, Math.floor(wr * 0.65), true);
    // Lower wings
    const lr = Math.floor(n * 0.2);
    g.ellipse(c - Math.floor(n * 0.15), cy + Math.floor(n * 0.15), lr, Math.floor(lr * 0.7), true);
    g.ellipse(c + Math.floor(n * 0.15), cy + Math.floor(n * 0.15), lr, Math.floor(lr * 0.7), true);
    // Wing patterns (hollow circles inside wings)
    const pr = Math.max(2, Math.floor(n * 0.08));
    g.circle(c - Math.floor(n * 0.2), cy - Math.floor(n * 0.1), pr, false);
    g.circle(c + Math.floor(n * 0.2), cy - Math.floor(n * 0.1), pr, false);
    // Antennae
    g.line(c, Math.floor(n * 0.25), c - Math.floor(n * 0.12), Math.floor(n * 0.1));
    g.line(c, Math.floor(n * 0.25), c + Math.floor(n * 0.12), Math.floor(n * 0.1));
});

R('animals_rabbit', (g, n) => {
    const c = Math.floor(n / 2);
    // Head
    g.circle(c, Math.floor(n * 0.45), Math.floor(n * 0.2), true);
    // Ears
    const earH = Math.floor(n * 0.22), earW = Math.max(2, Math.floor(n * 0.06));
    g.ellipse(c - Math.floor(n * 0.1), Math.floor(n * 0.2), earW, earH, true);
    g.ellipse(c + Math.floor(n * 0.1), Math.floor(n * 0.2), earW, earH, true);
    // Eyes
    g.set(c - Math.floor(n * 0.08), Math.floor(n * 0.42));
    g.set(c + Math.floor(n * 0.08), Math.floor(n * 0.42));
    // Nose
    g.set(c, Math.floor(n * 0.48));
    // Body
    g.ellipse(c, Math.floor(n * 0.72), Math.floor(n * 0.18), Math.floor(n * 0.15), true);
    // Feet
    g.ellipse(c - Math.floor(n * 0.12), Math.floor(n * 0.88), Math.floor(n * 0.08), Math.floor(n * 0.04), true);
    g.ellipse(c + Math.floor(n * 0.12), Math.floor(n * 0.88), Math.floor(n * 0.08), Math.floor(n * 0.04), true);
});

R('animals_turtle', (g, n) => {
    const c = Math.floor(n / 2), cy = Math.floor(n * 0.55);
    // Shell
    const sr = Math.floor(n * 0.28);
    g.ellipse(c, cy, sr, Math.floor(sr * 0.7), true);
    // Shell pattern
    g.ellipse(c, cy, Math.floor(sr * 0.6), Math.floor(sr * 0.4), false);
    g.line(c, cy - Math.floor(sr * 0.7), c, cy + Math.floor(sr * 0.7));
    g.line(c - sr, cy, c + sr, cy);
    // Head
    g.circle(c + Math.floor(n * 0.3), cy - Math.floor(n * 0.05), Math.floor(n * 0.08), true);
    g.set(c + Math.floor(n * 0.33), cy - Math.floor(n * 0.07));
    // Legs
    const legR = Math.floor(n * 0.06);
    g.ellipse(c - Math.floor(n * 0.22), cy + Math.floor(n * 0.15), legR, Math.floor(legR * 0.6), true);
    g.ellipse(c + Math.floor(n * 0.22), cy + Math.floor(n * 0.15), legR, Math.floor(legR * 0.6), true);
    g.ellipse(c - Math.floor(n * 0.18), cy - Math.floor(n * 0.12), legR, Math.floor(legR * 0.6), true);
    g.ellipse(c + Math.floor(n * 0.18), cy - Math.floor(n * 0.12), legR, Math.floor(legR * 0.6), true);
    // Tail
    g.line(c - Math.floor(n * 0.28), cy, c - Math.floor(n * 0.36), cy + Math.floor(n * 0.04));
});

R('animals_owl', (g, n) => {
    const c = Math.floor(n / 2), hy = Math.floor(n * 0.4);
    // Body
    g.ellipse(c, Math.floor(n * 0.55), Math.floor(n * 0.22), Math.floor(n * 0.3), true);
    // Head
    g.circle(c, hy, Math.floor(n * 0.2), true);
    // Ear tufts
    const eH = Math.floor(n * 0.1);
    g.triangle(c - Math.floor(n * 0.15), hy - Math.floor(n * 0.15), c - Math.floor(n * 0.1), hy - Math.floor(n * 0.15) - eH, c - Math.floor(n * 0.05), hy - Math.floor(n * 0.15), true);
    g.triangle(c + Math.floor(n * 0.05), hy - Math.floor(n * 0.15), c + Math.floor(n * 0.1), hy - Math.floor(n * 0.15) - eH, c + Math.floor(n * 0.15), hy - Math.floor(n * 0.15), true);
    // Big eyes
    const er = Math.max(2, Math.floor(n * 0.07));
    g.circle(c - Math.floor(n * 0.09), hy, er, false);
    g.circle(c + Math.floor(n * 0.09), hy, er, false);
    g.set(c - Math.floor(n * 0.09), hy);
    g.set(c + Math.floor(n * 0.09), hy);
    // Beak
    g.triangle(c, hy + Math.floor(n * 0.06), c - Math.floor(n * 0.04), hy + Math.floor(n * 0.04), c + Math.floor(n * 0.04), hy + Math.floor(n * 0.04), true);
    // Feet
    g.line(c - Math.floor(n * 0.08), Math.floor(n * 0.85), c - Math.floor(n * 0.12), Math.floor(n * 0.9));
    g.line(c - Math.floor(n * 0.08), Math.floor(n * 0.85), c - Math.floor(n * 0.04), Math.floor(n * 0.9));
    g.line(c + Math.floor(n * 0.08), Math.floor(n * 0.85), c + Math.floor(n * 0.04), Math.floor(n * 0.9));
    g.line(c + Math.floor(n * 0.08), Math.floor(n * 0.85), c + Math.floor(n * 0.12), Math.floor(n * 0.9));
});

// ═══════════════════ NATURE ════════════════════════════

R('nature_tree', (g, n) => {
    const c = Math.floor(n / 2);
    // Trunk
    const tw = Math.max(2, Math.floor(n * 0.08));
    g.rect(c - Math.floor(tw / 2), Math.floor(n * 0.6), tw, Math.floor(n * 0.35), true);
    // Canopy layers
    const cr = Math.floor(n * 0.3);
    g.circle(c, Math.floor(n * 0.35), cr, true);
    g.circle(c - Math.floor(n * 0.15), Math.floor(n * 0.45), Math.floor(cr * 0.7), true);
    g.circle(c + Math.floor(n * 0.15), Math.floor(n * 0.45), Math.floor(cr * 0.7), true);
});

R('nature_flower', (g, n) => {
    const c = Math.floor(n / 2), cy = Math.floor(n * 0.4);
    const pr = Math.floor(n * 0.12);
    // Petals
    g.circle(c, cy - pr, pr, true);
    g.circle(c, cy + pr, pr, true);
    g.circle(c - pr, cy, pr, true);
    g.circle(c + pr, cy, pr, true);
    // Diagonal petals
    const d = Math.floor(pr * 0.7);
    g.circle(c - d, cy - d, pr, true);
    g.circle(c + d, cy - d, pr, true);
    g.circle(c - d, cy + d, pr, true);
    g.circle(c + d, cy + d, pr, true);
    // Center
    g.circle(c, cy, Math.floor(pr * 0.6), false);
    // Stem
    g.line(c, cy + pr + Math.floor(pr * 0.5), c, Math.floor(n * 0.9));
    // Leaves
    g.ellipse(c - Math.floor(n * 0.08), Math.floor(n * 0.72), Math.floor(n * 0.06), Math.floor(n * 0.03), true);
    g.ellipse(c + Math.floor(n * 0.08), Math.floor(n * 0.65), Math.floor(n * 0.06), Math.floor(n * 0.03), true);
});

R('nature_sun', (g, n) => {
    const c = Math.floor(n / 2);
    g.circle(c, c, Math.floor(n * 0.2), true);
    // Rays
    const inner = Math.floor(n * 0.24), outer = Math.floor(n * 0.42);
    for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI * 2) / 12;
        g.line(c + Math.round(Math.cos(a) * inner), c + Math.round(Math.sin(a) * inner),
            c + Math.round(Math.cos(a) * outer), c + Math.round(Math.sin(a) * outer));
    }
});

R('nature_cloud', (g, n) => {
    const cy = Math.floor(n * 0.45);
    const c = Math.floor(n / 2);
    g.ellipse(c, cy, Math.floor(n * 0.25), Math.floor(n * 0.12), true);
    g.circle(c - Math.floor(n * 0.15), cy - Math.floor(n * 0.05), Math.floor(n * 0.1), true);
    g.circle(c + Math.floor(n * 0.1), cy - Math.floor(n * 0.08), Math.floor(n * 0.12), true);
    g.circle(c - Math.floor(n * 0.05), cy - Math.floor(n * 0.1), Math.floor(n * 0.1), true);
});

R('nature_mountain', (g, n) => {
    const c = Math.floor(n / 2), base = Math.floor(n * 0.85);
    // Main peak
    g.triangle(c, Math.floor(n * 0.15), Math.floor(n * 0.1), base, Math.floor(n * 0.9), base, true);
    // Snow cap
    g.triangle(c, Math.floor(n * 0.15), c - Math.floor(n * 0.1), Math.floor(n * 0.35), c + Math.floor(n * 0.1), Math.floor(n * 0.35), false);
    // Second smaller peak
    g.triangle(Math.floor(n * 0.25), Math.floor(n * 0.4), Math.floor(n * 0.05), base, Math.floor(n * 0.45), base, true);
});

R('nature_leaf', (g, n) => {
    const c = Math.floor(n / 2);
    // Leaf shape (two overlapping ellipses)
    g.ellipse(c, Math.floor(n * 0.4), Math.floor(n * 0.2), Math.floor(n * 0.32), true);
    // Central vein
    g.line(c, Math.floor(n * 0.1), c, Math.floor(n * 0.75));
    // Side veins
    for (let i = 1; i <= 4; i++) {
        const y = Math.floor(n * (0.2 + i * 0.1));
        const spread = Math.floor(n * 0.12 * (1 - i * 0.15));
        g.line(c, y, c - spread, y - Math.floor(n * 0.05));
        g.line(c, y, c + spread, y - Math.floor(n * 0.05));
    }
    // Stem
    g.line(c, Math.floor(n * 0.72), c + Math.floor(n * 0.05), Math.floor(n * 0.88));
});

R('nature_mushroom', (g, n) => {
    const c = Math.floor(n / 2);
    // Cap
    g.ellipse(c, Math.floor(n * 0.4), Math.floor(n * 0.3), Math.floor(n * 0.18), true);
    // Cap bottom (flat)
    g.rect(c - Math.floor(n * 0.3), Math.floor(n * 0.4), Math.floor(n * 0.6), Math.floor(n * 0.05), true);
    // Spots on cap
    g.circle(c - Math.floor(n * 0.12), Math.floor(n * 0.32), Math.max(1, Math.floor(n * 0.05)), false);
    g.circle(c + Math.floor(n * 0.1), Math.floor(n * 0.3), Math.max(1, Math.floor(n * 0.04)), false);
    g.circle(c, Math.floor(n * 0.26), Math.max(1, Math.floor(n * 0.03)), false);
    // Stem
    g.ellipse(c, Math.floor(n * 0.65), Math.floor(n * 0.1), Math.floor(n * 0.2), true);
    // Ground
    g.line(c - Math.floor(n * 0.25), Math.floor(n * 0.85), c + Math.floor(n * 0.25), Math.floor(n * 0.85));
});

R('nature_cactus', (g, n) => {
    const c = Math.floor(n / 2), w = Math.max(3, Math.floor(n * 0.1));
    // Main body
    g.rect(c - Math.floor(w / 2), Math.floor(n * 0.15), w, Math.floor(n * 0.7), true);
    g.ellipse(c, Math.floor(n * 0.15), Math.floor(w / 2), Math.floor(w / 3), true);
    // Left arm
    g.rect(c - Math.floor(n * 0.2), Math.floor(n * 0.35), Math.floor(n * 0.15), w, true);
    g.rect(c - Math.floor(n * 0.2), Math.floor(n * 0.25), w, Math.floor(n * 0.12), true);
    // Right arm
    g.rect(c + Math.floor(w / 2), Math.floor(n * 0.5), Math.floor(n * 0.18), w, true);
    g.rect(c + Math.floor(n * 0.2), Math.floor(n * 0.38), w, Math.floor(n * 0.14), true);
    // Pot
    g.rect(c - Math.floor(n * 0.15), Math.floor(n * 0.85), Math.floor(n * 0.3), Math.floor(n * 0.12), true);
    g.rect(c - Math.floor(n * 0.18), Math.floor(n * 0.83), Math.floor(n * 0.36), Math.floor(n * 0.04), true);
});

// ═══════════════════ OBJECTS ═══════════════════════════

R('objects_house', (g, n) => {
    const c = Math.floor(n / 2);
    // Walls
    g.rect(Math.floor(n * 0.2), Math.floor(n * 0.45), Math.floor(n * 0.6), Math.floor(n * 0.45), true);
    // Roof
    g.triangle(c, Math.floor(n * 0.15), Math.floor(n * 0.12), Math.floor(n * 0.45), Math.floor(n * 0.88), Math.floor(n * 0.45), true);
    // Door
    const dw = Math.max(3, Math.floor(n * 0.12));
    g.rect(c - Math.floor(dw / 2), Math.floor(n * 0.7), dw, Math.floor(n * 0.2), false);
    // Windows
    const wSize = Math.max(2, Math.floor(n * 0.08));
    g.rect(Math.floor(n * 0.28), Math.floor(n * 0.52), wSize, wSize, false);
    g.rect(Math.floor(n * 0.62), Math.floor(n * 0.52), wSize, wSize, false);
    // Chimney
    g.rect(Math.floor(n * 0.65), Math.floor(n * 0.12), Math.max(2, Math.floor(n * 0.07)), Math.floor(n * 0.2), true);
});

R('objects_car', (g, n) => {
    const c = Math.floor(n / 2), cy = Math.floor(n * 0.55);
    // Body
    g.rect(Math.floor(n * 0.1), cy, Math.floor(n * 0.8), Math.floor(n * 0.2), true);
    // Cabin
    g.rect(Math.floor(n * 0.25), cy - Math.floor(n * 0.15), Math.floor(n * 0.45), Math.floor(n * 0.16), true);
    // Windows
    g.rect(Math.floor(n * 0.28), cy - Math.floor(n * 0.12), Math.floor(n * 0.15), Math.floor(n * 0.1), false);
    g.rect(Math.floor(n * 0.5), cy - Math.floor(n * 0.12), Math.floor(n * 0.15), Math.floor(n * 0.1), false);
    // Wheels
    const wr = Math.max(2, Math.floor(n * 0.08));
    g.circle(Math.floor(n * 0.25), cy + Math.floor(n * 0.2), wr, true);
    g.circle(Math.floor(n * 0.72), cy + Math.floor(n * 0.2), wr, true);
    // Hubcaps
    g.circle(Math.floor(n * 0.25), cy + Math.floor(n * 0.2), Math.max(1, Math.floor(wr * 0.4)), false);
    g.circle(Math.floor(n * 0.72), cy + Math.floor(n * 0.2), Math.max(1, Math.floor(wr * 0.4)), false);
    // Headlights
    g.set(Math.floor(n * 0.88), cy + Math.floor(n * 0.05));
    g.set(Math.floor(n * 0.12), cy + Math.floor(n * 0.05));
});

R('objects_heart', (g, n) => {
    const c = Math.floor(n / 2), r = Math.floor(n * 0.18);
    // Two circles for the top bumps
    g.circle(c - r, Math.floor(n * 0.35), r, true);
    g.circle(c + r, Math.floor(n * 0.35), r, true);
    // Triangle bottom
    g.triangle(c - r * 2, Math.floor(n * 0.35), c + r * 2, Math.floor(n * 0.35), c, Math.floor(n * 0.82), true);
    // Fill gap
    g.rect(c - r * 2 + 1, Math.floor(n * 0.33), r * 4 - 1, Math.floor(n * 0.08), true);
});

R('objects_star', (g, n) => {
    const c = Math.floor(n / 2), cy = Math.floor(n / 2);
    const outerR = Math.floor(n * 0.4);
    const innerR = Math.floor(n * 0.16);
    // 5-point star
    for (let i = 0; i < 5; i++) {
        const a1 = (i * 72 - 90) * Math.PI / 180;
        const a2 = ((i + 1) * 72 - 90) * Math.PI / 180;
        const aMid = (a1 + a2) / 2;
        const ox = c + Math.round(Math.cos(a1) * outerR);
        const oy = cy + Math.round(Math.sin(a1) * outerR);
        const mx = c + Math.round(Math.cos(aMid) * innerR);
        const my = cy + Math.round(Math.sin(aMid) * innerR);
        const ox2 = c + Math.round(Math.cos(a2) * outerR);
        const oy2 = cy + Math.round(Math.sin(a2) * outerR);
        g.triangle(c, cy, ox, oy, mx, my, true);
        g.triangle(c, cy, mx, my, ox2, oy2, true);
    }
});

R('objects_cup', (g, n) => {
    const c = Math.floor(n / 2);
    // Cup body
    g.rect(Math.floor(n * 0.25), Math.floor(n * 0.3), Math.floor(n * 0.4), Math.floor(n * 0.45), true);
    // Slight taper at bottom
    g.rect(Math.floor(n * 0.28), Math.floor(n * 0.7), Math.floor(n * 0.34), Math.floor(n * 0.05), true);
    // Handle
    const hx = Math.floor(n * 0.65);
    g.ellipse(hx, Math.floor(n * 0.48), Math.floor(n * 0.08), Math.floor(n * 0.12), false);
    // Rim
    g.rect(Math.floor(n * 0.22), Math.floor(n * 0.28), Math.floor(n * 0.46), Math.max(2, Math.floor(n * 0.04)), true);
    // Saucer
    g.ellipse(c, Math.floor(n * 0.82), Math.floor(n * 0.3), Math.floor(n * 0.05), true);
    // Steam
    g.line(c - Math.floor(n * 0.06), Math.floor(n * 0.22), c - Math.floor(n * 0.08), Math.floor(n * 0.12));
    g.line(c + Math.floor(n * 0.06), Math.floor(n * 0.22), c + Math.floor(n * 0.08), Math.floor(n * 0.12));
});

R('objects_key', (g, n) => {
    const c = Math.floor(n / 2);
    // Key head (circle with hole)
    const hr = Math.floor(n * 0.15);
    g.circle(c, Math.floor(n * 0.25), hr, true);
    g.circle(c, Math.floor(n * 0.25), Math.max(1, Math.floor(hr * 0.45)), false);
    // Shaft
    const sw = Math.max(2, Math.floor(n * 0.05));
    g.rect(c - Math.floor(sw / 2), Math.floor(n * 0.4), sw, Math.floor(n * 0.45), true);
    // Teeth
    const tw = Math.floor(n * 0.08);
    g.rect(c + Math.floor(sw / 2), Math.floor(n * 0.72), tw, Math.max(2, Math.floor(n * 0.04)), true);
    g.rect(c + Math.floor(sw / 2), Math.floor(n * 0.8), tw, Math.max(2, Math.floor(n * 0.04)), true);
    g.rect(c + Math.floor(sw / 2), Math.floor(n * 0.65), Math.floor(tw * 0.7), Math.max(2, Math.floor(n * 0.04)), true);
});

R('objects_umbrella', (g, n) => {
    const c = Math.floor(n / 2);
    // Canopy (half circle)
    for (let y = 0; y <= Math.floor(n * 0.3); y++) {
        for (let x = -Math.floor(n * 0.38); x <= Math.floor(n * 0.38); x++) {
            const r = Math.floor(n * 0.38);
            if (x * x + y * y <= r * r) g.set(c + x, Math.floor(n * 0.3) - y);
        }
    }
    // Scalloped edge
    const sR = Math.floor(n * 0.1);
    for (let i = 0; i < 4; i++) {
        const sx = Math.floor(n * 0.2) + i * Math.floor(n * 0.18);
        g.circle(sx, Math.floor(n * 0.32), sR, false);
    }
    // Handle
    const hw = Math.max(1, Math.floor(n * 0.03));
    g.rect(c - Math.floor(hw / 2), Math.floor(n * 0.32), hw + 1, Math.floor(n * 0.5), true);
    // Hook
    g.ellipse(c - Math.floor(n * 0.04), Math.floor(n * 0.84), Math.floor(n * 0.05), Math.floor(n * 0.04), false);
});

R('objects_anchor', (g, n) => {
    const c = Math.floor(n / 2);
    // Ring at top
    g.circle(c, Math.floor(n * 0.15), Math.max(2, Math.floor(n * 0.07)), false);
    // Vertical shaft
    const sw = Math.max(2, Math.floor(n * 0.04));
    g.rect(c - Math.floor(sw / 2), Math.floor(n * 0.22), sw, Math.floor(n * 0.55), true);
    // Cross bar
    g.rect(Math.floor(n * 0.25), Math.floor(n * 0.38), Math.floor(n * 0.5), sw, true);
    // Bottom curve
    g.ellipse(c, Math.floor(n * 0.72), Math.floor(n * 0.25), Math.floor(n * 0.12), false);
    // Flukes
    g.line(Math.floor(n * 0.22), Math.floor(n * 0.72), Math.floor(n * 0.15), Math.floor(n * 0.65));
    g.line(Math.floor(n * 0.78), Math.floor(n * 0.72), Math.floor(n * 0.85), Math.floor(n * 0.65));
});

// ═══════════════════ SYMBOLS ══════════════════════════

R('symbols_smiley', (g, n) => {
    const c = Math.floor(n / 2);
    g.circle(c, c, Math.floor(n * 0.38), false);
    // Eyes
    const er = Math.max(1, Math.floor(n * 0.04));
    g.circle(c - Math.floor(n * 0.13), c - Math.floor(n * 0.1), er, true);
    g.circle(c + Math.floor(n * 0.13), c - Math.floor(n * 0.1), er, true);
    // Smile arc
    for (let a = 20; a <= 160; a += 2) {
        const rad = a * Math.PI / 180;
        const sr = Math.floor(n * 0.22);
        const sx = c + Math.round(Math.cos(rad) * sr);
        const sy = c + Math.floor(n * 0.05) + Math.round(Math.sin(rad) * Math.floor(sr * 0.6));
        g.set(sx, sy);
    }
});

R('symbols_musicnote', (g, n) => {
    const c = Math.floor(n / 2);
    // Note head
    g.ellipse(c - Math.floor(n * 0.08), Math.floor(n * 0.72), Math.floor(n * 0.1), Math.floor(n * 0.07), true);
    // Stem
    g.rect(c + Math.floor(n * 0.01), Math.floor(n * 0.2), Math.max(1, Math.floor(n * 0.03)), Math.floor(n * 0.53), true);
    // Flag
    g.line(c + Math.floor(n * 0.03), Math.floor(n * 0.2), c + Math.floor(n * 0.18), Math.floor(n * 0.3));
    g.line(c + Math.floor(n * 0.03), Math.floor(n * 0.28), c + Math.floor(n * 0.15), Math.floor(n * 0.38));
});

R('symbols_skull', (g, n) => {
    const c = Math.floor(n / 2);
    // Cranium
    g.ellipse(c, Math.floor(n * 0.35), Math.floor(n * 0.28), Math.floor(n * 0.25), true);
    // Jaw
    g.rect(c - Math.floor(n * 0.2), Math.floor(n * 0.55), Math.floor(n * 0.4), Math.floor(n * 0.12), true);
    // Eyes
    const er = Math.max(2, Math.floor(n * 0.08));
    g.circle(c - Math.floor(n * 0.12), Math.floor(n * 0.33), er, false);
    g.circle(c + Math.floor(n * 0.12), Math.floor(n * 0.33), er, false);
    // Nose
    g.triangle(c, Math.floor(n * 0.48), c - Math.floor(n * 0.04), Math.floor(n * 0.42), c + Math.floor(n * 0.04), Math.floor(n * 0.42), false);
    // Teeth
    for (let i = 0; i < 4; i++) {
        const tx = c - Math.floor(n * 0.12) + i * Math.floor(n * 0.08);
        g.rect(tx, Math.floor(n * 0.6), Math.max(2, Math.floor(n * 0.04)), Math.floor(n * 0.08), false);
    }
    // Crossbones
    g.line(Math.floor(n * 0.15), Math.floor(n * 0.75), Math.floor(n * 0.85), Math.floor(n * 0.92));
    g.line(Math.floor(n * 0.85), Math.floor(n * 0.75), Math.floor(n * 0.15), Math.floor(n * 0.92));
});

R('symbols_crown', (g, n) => {
    const c = Math.floor(n / 2);
    // Base band
    g.rect(Math.floor(n * 0.15), Math.floor(n * 0.55), Math.floor(n * 0.7), Math.floor(n * 0.15), true);
    // Points
    const baseY = Math.floor(n * 0.55);
    g.triangle(Math.floor(n * 0.15), baseY, Math.floor(n * 0.22), Math.floor(n * 0.25), Math.floor(n * 0.3), baseY, true);
    g.triangle(Math.floor(n * 0.3), baseY, c, Math.floor(n * 0.18), Math.floor(n * 0.7), baseY, true);
    g.triangle(Math.floor(n * 0.7), baseY, Math.floor(n * 0.78), Math.floor(n * 0.25), Math.floor(n * 0.85), baseY, true);
    // Gems
    g.circle(Math.floor(n * 0.3), Math.floor(n * 0.58), Math.max(1, Math.floor(n * 0.03)), false);
    g.circle(c, Math.floor(n * 0.58), Math.max(1, Math.floor(n * 0.03)), false);
    g.circle(Math.floor(n * 0.7), Math.floor(n * 0.58), Math.max(1, Math.floor(n * 0.03)), false);
});

R('symbols_diamond', (g, n) => {
    const c = Math.floor(n / 2), cy = Math.floor(n / 2);
    const w = Math.floor(n * 0.35), h = Math.floor(n * 0.4);
    g.triangle(c, cy - h, c - w, cy, c + w, cy, true);
    g.triangle(c, cy + h, c - w, cy, c + w, cy, true);
    // Inner facets
    g.line(c, cy - h, c - Math.floor(w * 0.5), cy);
    g.line(c, cy - h, c + Math.floor(w * 0.5), cy);
    g.line(c - w, cy, c + w, cy);
});

R('symbols_lightning', (g, n) => {
    const c = Math.floor(n / 2);
    const pts = [
        [c + Math.floor(n * 0.05), Math.floor(n * 0.08)],
        [c - Math.floor(n * 0.15), Math.floor(n * 0.45)],
        [c + Math.floor(n * 0.02), Math.floor(n * 0.45)],
        [c - Math.floor(n * 0.1), Math.floor(n * 0.9)],
        [c + Math.floor(n * 0.2), Math.floor(n * 0.42)],
        [c + Math.floor(n * 0.02), Math.floor(n * 0.42)],
        [c + Math.floor(n * 0.18), Math.floor(n * 0.08)]
    ];
    // Draw as filled polygon via triangles
    for (let i = 1; i < pts.length - 1; i++) {
        g.triangle(pts[0][0], pts[0][1], pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], true);
    }
});

R('symbols_peace', (g, n) => {
    const c = Math.floor(n / 2), r = Math.floor(n * 0.38);
    g.circle(c, c, r, false);
    // Vertical line
    g.line(c, c - r, c, c + r);
    // Diagonal lines
    g.line(c, c, c - Math.floor(r * 0.7), c + Math.floor(r * 0.7));
    g.line(c, c, c + Math.floor(r * 0.7), c + Math.floor(r * 0.7));
});

R('symbols_arrow', (g, n) => {
    const c = Math.floor(n / 2);
    // Shaft
    const sw = Math.max(2, Math.floor(n * 0.06));
    g.rect(Math.floor(n * 0.15), c - Math.floor(sw / 2), Math.floor(n * 0.6), sw, true);
    // Arrowhead
    g.triangle(Math.floor(n * 0.75), c - Math.floor(n * 0.2), Math.floor(n * 0.92), c, Math.floor(n * 0.75), c + Math.floor(n * 0.2), true);
    // Fletching
    g.line(Math.floor(n * 0.15), c, Math.floor(n * 0.08), c - Math.floor(n * 0.08));
    g.line(Math.floor(n * 0.15), c, Math.floor(n * 0.08), c + Math.floor(n * 0.08));
});

// ═══════════════════ SCENES ═══════════════════════════

R('scenes_lighthouse', (g, n) => {
    const c = Math.floor(n / 2);
    // Tower
    g.rect(c - Math.floor(n * 0.08), Math.floor(n * 0.2), Math.floor(n * 0.16), Math.floor(n * 0.55), true);
    // Light room
    g.rect(c - Math.floor(n * 0.12), Math.floor(n * 0.15), Math.floor(n * 0.24), Math.floor(n * 0.08), true);
    // Roof
    g.triangle(c, Math.floor(n * 0.08), c - Math.floor(n * 0.14), Math.floor(n * 0.15), c + Math.floor(n * 0.14), Math.floor(n * 0.15), true);
    // Stripes
    for (let s = 0; s < 4; s++) {
        const sy = Math.floor(n * 0.3) + s * Math.floor(n * 0.12);
        g.rect(c - Math.floor(n * 0.08), sy, Math.floor(n * 0.16), Math.floor(n * 0.04), false);
    }
    // Light beams
    g.line(c - Math.floor(n * 0.12), Math.floor(n * 0.18), Math.floor(n * 0.05), Math.floor(n * 0.1));
    g.line(c + Math.floor(n * 0.12), Math.floor(n * 0.18), Math.floor(n * 0.95), Math.floor(n * 0.1));
    // Base / rocks
    g.ellipse(c, Math.floor(n * 0.8), Math.floor(n * 0.3), Math.floor(n * 0.08), true);
    // Water line
    g.line(0, Math.floor(n * 0.85), n - 1, Math.floor(n * 0.85));
});

R('scenes_sailboat', (g, n) => {
    const c = Math.floor(n / 2);
    // Hull
    g.triangle(Math.floor(n * 0.1), Math.floor(n * 0.65), Math.floor(n * 0.9), Math.floor(n * 0.65), c, Math.floor(n * 0.78), true);
    // Mast
    g.rect(c - 1, Math.floor(n * 0.12), Math.max(2, Math.floor(n * 0.03)), Math.floor(n * 0.53), true);
    // Main sail
    g.triangle(c + 1, Math.floor(n * 0.15), c + 1, Math.floor(n * 0.6), c + Math.floor(n * 0.3), Math.floor(n * 0.6), true);
    // Jib sail
    g.triangle(c - 1, Math.floor(n * 0.2), c - 1, Math.floor(n * 0.55), c - Math.floor(n * 0.2), Math.floor(n * 0.55), true);
    // Water
    for (let w = 0; w < 3; w++) {
        const wy = Math.floor(n * 0.83) + w * Math.floor(n * 0.05);
        g.line(Math.floor(n * 0.05) + w * 3, wy, Math.floor(n * 0.4) + w * 3, wy);
        g.line(Math.floor(n * 0.55) - w * 2, wy, Math.floor(n * 0.9) - w * 2, wy);
    }
});

R('scenes_cityscape', (g, n) => {
    const base = Math.floor(n * 0.85);
    // Ground
    g.rect(0, base, n, n - base, true);
    // Buildings at various heights
    const buildings = [
        [0.05, 0.45, 0.12], [0.18, 0.35, 0.1], [0.3, 0.25, 0.12],
        [0.44, 0.5, 0.1], [0.56, 0.3, 0.14], [0.72, 0.4, 0.1],
        [0.84, 0.38, 0.12]
    ];
    buildings.forEach(([x, h, w]) => {
        const bx = Math.floor(n * x), bh = Math.floor(n * h);
        const bw = Math.floor(n * w);
        g.rect(bx, base - bh, bw, bh, true);
        // Windows
        const wSize = Math.max(1, Math.floor(n * 0.02));
        for (let wy = base - bh + wSize * 2; wy < base - wSize * 2; wy += wSize * 3) {
            for (let wx = bx + wSize; wx < bx + bw - wSize; wx += wSize * 3) {
                g.rect(wx, wy, wSize, wSize, false);
            }
        }
    });
    // Antenna on tallest building
    g.line(Math.floor(n * 0.36), Math.floor(n * (0.85 - 0.25)), Math.floor(n * 0.36), Math.floor(n * 0.12));
});

R('scenes_castle', (g, n) => {
    const c = Math.floor(n / 2), base = Math.floor(n * 0.85);
    // Main wall
    g.rect(Math.floor(n * 0.2), Math.floor(n * 0.4), Math.floor(n * 0.6), base - Math.floor(n * 0.4), true);
    // Towers
    const tw = Math.floor(n * 0.12);
    g.rect(Math.floor(n * 0.12), Math.floor(n * 0.25), tw, base - Math.floor(n * 0.25), true);
    g.rect(Math.floor(n * 0.76), Math.floor(n * 0.25), tw, base - Math.floor(n * 0.25), true);
    // Battlements
    for (let i = 0; i < 6; i++) {
        const bx = Math.floor(n * 0.2) + i * Math.floor(n * 0.1);
        g.rect(bx, Math.floor(n * 0.35), Math.floor(n * 0.05), Math.floor(n * 0.05), false);
    }
    // Tower cone roofs
    g.triangle(Math.floor(n * 0.18), Math.floor(n * 0.12), Math.floor(n * 0.12), Math.floor(n * 0.25), Math.floor(n * 0.24), Math.floor(n * 0.25), true);
    g.triangle(Math.floor(n * 0.82), Math.floor(n * 0.12), Math.floor(n * 0.76), Math.floor(n * 0.25), Math.floor(n * 0.88), Math.floor(n * 0.25), true);
    // Gate
    const gw = Math.floor(n * 0.1);
    g.rect(c - Math.floor(gw / 2), Math.floor(n * 0.65), gw, Math.floor(n * 0.2), false);
    // Gate arch
    g.ellipse(c, Math.floor(n * 0.65), Math.floor(gw / 2), Math.floor(gw / 3), false);
});

R('scenes_rocket', (g, n) => {
    const c = Math.floor(n / 2);
    // Body
    g.rect(c - Math.floor(n * 0.08), Math.floor(n * 0.2), Math.floor(n * 0.16), Math.floor(n * 0.5), true);
    // Nose cone
    g.triangle(c, Math.floor(n * 0.08), c - Math.floor(n * 0.08), Math.floor(n * 0.22), c + Math.floor(n * 0.08), Math.floor(n * 0.22), true);
    // Window
    g.circle(c, Math.floor(n * 0.35), Math.max(2, Math.floor(n * 0.05)), false);
    // Fins
    g.triangle(c - Math.floor(n * 0.08), Math.floor(n * 0.6), c - Math.floor(n * 0.2), Math.floor(n * 0.72), c - Math.floor(n * 0.08), Math.floor(n * 0.72), true);
    g.triangle(c + Math.floor(n * 0.08), Math.floor(n * 0.6), c + Math.floor(n * 0.2), Math.floor(n * 0.72), c + Math.floor(n * 0.08), Math.floor(n * 0.72), true);
    // Flame
    g.triangle(c, Math.floor(n * 0.88), c - Math.floor(n * 0.06), Math.floor(n * 0.7), c + Math.floor(n * 0.06), Math.floor(n * 0.7), true);
    g.triangle(c, Math.floor(n * 0.82), c - Math.floor(n * 0.03), Math.floor(n * 0.72), c + Math.floor(n * 0.03), Math.floor(n * 0.72), false);
});

R('scenes_island', (g, n) => {
    const c = Math.floor(n / 2);
    // Water
    g.rect(0, Math.floor(n * 0.65), n, Math.floor(n * 0.35), true);
    // Island mound
    g.ellipse(c, Math.floor(n * 0.65), Math.floor(n * 0.3), Math.floor(n * 0.1), true);
    // Palm trunk
    g.line(c - Math.floor(n * 0.05), Math.floor(n * 0.58), c + Math.floor(n * 0.05), Math.floor(n * 0.3));
    // Palm fronds
    g.ellipse(c + Math.floor(n * 0.15), Math.floor(n * 0.28), Math.floor(n * 0.14), Math.floor(n * 0.04), true);
    g.ellipse(c - Math.floor(n * 0.1), Math.floor(n * 0.26), Math.floor(n * 0.12), Math.floor(n * 0.04), true);
    g.ellipse(c + Math.floor(n * 0.05), Math.floor(n * 0.23), Math.floor(n * 0.1), Math.floor(n * 0.03), true);
    // Sun
    g.circle(Math.floor(n * 0.8), Math.floor(n * 0.15), Math.floor(n * 0.08), true);
});

R('scenes_windmill', (g, n) => {
    const c = Math.floor(n / 2);
    // Tower
    g.rect(c - Math.floor(n * 0.1), Math.floor(n * 0.35), Math.floor(n * 0.2), Math.floor(n * 0.55), true);
    // Roof
    g.triangle(c, Math.floor(n * 0.22), c - Math.floor(n * 0.14), Math.floor(n * 0.38), c + Math.floor(n * 0.14), Math.floor(n * 0.38), true);
    // Blades
    const hubY = Math.floor(n * 0.32);
    g.set(c, hubY);
    g.rect(c - 1, hubY - Math.floor(n * 0.22), 3, Math.floor(n * 0.22), true);
    g.rect(c - 1, hubY, 3, Math.floor(n * 0.22), true);
    g.rect(c - Math.floor(n * 0.22), hubY - 1, Math.floor(n * 0.22), 3, true);
    g.rect(c, hubY - 1, Math.floor(n * 0.22), 3, true);
    // Door
    g.rect(c - Math.floor(n * 0.04), Math.floor(n * 0.75), Math.floor(n * 0.08), Math.floor(n * 0.15), false);
    // Window
    g.circle(c, Math.floor(n * 0.55), Math.max(1, Math.floor(n * 0.04)), false);
});

R('scenes_train', (g, n) => {
    const base = Math.floor(n * 0.75);
    // Engine body
    g.rect(Math.floor(n * 0.05), Math.floor(n * 0.45), Math.floor(n * 0.35), base - Math.floor(n * 0.45), true);
    // Cabin
    g.rect(Math.floor(n * 0.3), Math.floor(n * 0.3), Math.floor(n * 0.15), Math.floor(n * 0.15), true);
    // Roof
    g.rect(Math.floor(n * 0.28), Math.floor(n * 0.28), Math.floor(n * 0.19), Math.max(2, Math.floor(n * 0.04)), true);
    // Smokestack
    g.rect(Math.floor(n * 0.12), Math.floor(n * 0.3), Math.max(2, Math.floor(n * 0.06)), Math.floor(n * 0.15), true);
    g.ellipse(Math.floor(n * 0.15), Math.floor(n * 0.28), Math.floor(n * 0.05), Math.floor(n * 0.03), true);
    // Carriages
    g.rect(Math.floor(n * 0.48), Math.floor(n * 0.48), Math.floor(n * 0.22), base - Math.floor(n * 0.48), true);
    g.rect(Math.floor(n * 0.73), Math.floor(n * 0.48), Math.floor(n * 0.22), base - Math.floor(n * 0.48), true);
    // Carriage windows
    g.rect(Math.floor(n * 0.52), Math.floor(n * 0.52), Math.floor(n * 0.06), Math.floor(n * 0.06), false);
    g.rect(Math.floor(n * 0.6), Math.floor(n * 0.52), Math.floor(n * 0.06), Math.floor(n * 0.06), false);
    g.rect(Math.floor(n * 0.77), Math.floor(n * 0.52), Math.floor(n * 0.06), Math.floor(n * 0.06), false);
    g.rect(Math.floor(n * 0.85), Math.floor(n * 0.52), Math.floor(n * 0.06), Math.floor(n * 0.06), false);
    // Wheels
    const wr = Math.max(2, Math.floor(n * 0.05));
    g.circle(Math.floor(n * 0.15), base, wr, true);
    g.circle(Math.floor(n * 0.3), base, wr, true);
    g.circle(Math.floor(n * 0.55), base, wr, true);
    g.circle(Math.floor(n * 0.65), base, wr, true);
    g.circle(Math.floor(n * 0.8), base, wr, true);
    g.circle(Math.floor(n * 0.9), base, wr, true);
    // Rail
    g.rect(0, base + wr + 1, n, Math.max(1, Math.floor(n * 0.02)), true);
    // Smoke
    g.circle(Math.floor(n * 0.08), Math.floor(n * 0.2), Math.floor(n * 0.05), false);
    g.circle(Math.floor(n * 0.15), Math.floor(n * 0.12), Math.floor(n * 0.06), false);
});
