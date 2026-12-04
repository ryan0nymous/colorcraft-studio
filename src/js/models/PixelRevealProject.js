/**
 * PixelRevealProject data model
 * Stores "pixel reveal" coloring page data: a grid where each cell holds a
 * shading level (0 = blank, 1..N = increasingly dark). Each level is mapped to
 * a printable symbol (slash, cross, star, solid square...) on the puzzle page
 * and to a real shade/colour on the solution page.
 *
 * Supports monochrome (single ink ramp) and duotone (two ink ramps) modes.
 */

// Symbols available for levels, in the canonical "density" order used by the
// classic pixel-reveal style: dot (lightest), /, \, X, asterisk, solid square.
// Empty cells (level 0) get no symbol at all.
export const SYMBOL_ORDER = ['dot', 'slash', 'backslash', 'cross', 'star', 'square', 'plus', 'circle', 'diamond', 'triangle'];

export const SYMBOL_LABELS = {
    dot: 'Dot ·',
    slash: 'Slash /',
    backslash: 'Backslash \\',
    cross: 'Cross X',
    star: 'Star ✳',
    square: 'Solid ■',
    plus: 'Plus +',
    circle: 'Circle ○',
    diamond: 'Diamond ◇',
    triangle: 'Triangle △'
};

function hexToRgb(hex) {
    const h = hex.replace('#', '');
    const v = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    return {
        r: parseInt(v.substr(0, 2), 16),
        g: parseInt(v.substr(2, 2), 16),
        b: parseInt(v.substr(4, 2), 16)
    };
}

function rgbToHex(r, g, b) {
    const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${c(r)}${c(g)}${c(b)}`;
}

/** Mix a colour towards white: t=1 → full colour, t=0 → white */
function tint(hex, t) {
    const { r, g, b } = hexToRgb(hex);
    return rgbToHex(255 + (r - 255) * t, 255 + (g - 255) * t, 255 + (b - 255) * t);
}

export class PixelRevealProject {
    constructor(options = {}) {
        this.id = options.id || this.generateId();
        this.name = options.name || 'Untitled Pixel Reveal';
        this.type = 'pixelreveal';
        this.createdAt = options.createdAt || new Date().toISOString();
        this.updatedAt = options.updatedAt || new Date().toISOString();
        this.workspaceName = options.workspaceName || options.name || 'Untitled Workspace';
        this.collectionId = options.collectionId || null;
        this.workspaceId = options.workspaceId || null;
        this.folderId = options.folderId || null;

        // KDP settings
        this.bookSize = options.bookSize || '8.5x11';

        // Grid settings
        this.gridSize = options.gridSize || '30x30';
        this.gridData = options.gridData || this.createEmptyGrid();

        // Shading config
        this.mode = options.mode || 'mono'; // 'mono' | 'duo'
        this.shadeCount = options.shadeCount || 6; // shade levels (excluding empty)
        this.penColor = options.penColor || '#000000'; // single ink colour (mono mode)
        this.duoColors = options.duoColors || ['#1d4ed8', '#dc2626'];

        // levels[0] is always the EMPTY level (no symbol, never in the legend);
        // levels[1..N] are the shade levels, numbered 1..N on the page.
        this.levels = options.levels || this.buildLevels();
        // Raw per-cell luminance stored at import time (before post-processing).
        // Enables re-quantize with different settings without the original file.
        this.importLuma   = options.importLuma   || null;
        this.importSource = options.importSource || null;
        this.importFit    = options.importFit    || 'contain';
        this.cropAnchorX  = options.cropAnchorX  ?? 0.5;
        this.cropAnchorY  = options.cropAnchorY  ?? 0.5;
        // Heal projects saved before "empty" and "dot" were separated
        if (this.levels[0] && this.levels[0].symbol !== 'none') {
            this.levels[0] = { symbol: 'none', hex: '#FFFFFF', name: 'Empty' };
        }

        this.title = options.title || '';
        this.importWarnings = options.importWarnings || [];

        this.currentLevelIndex = 1;
    }

    generateId() {
        return `pxr_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    getGridDimensions() {
        const [cols, rows] = this.gridSize.split('x').map(Number);
        return { cols, rows };
    }

    createEmptyGrid() {
        const { cols, rows } = this.getGridDimensions();
        return Array.from({ length: rows }, () => Array(cols).fill(0));
    }

    getKDPSettings() {
        const bleed = 0.125;
        const marginTop = 0.25;
        const marginBottom = 0.25;
        const marginLeft = 0.5;
        const marginRight = 0.5;

        const [bookWidth, bookHeight] = this.bookSize.split('x').map(Number);

        return {
            bleed,
            marginTop,
            marginBottom,
            marginLeft,
            marginRight,
            trimWidth: bookWidth,
            trimHeight: bookHeight,
            bleedWidth: bookWidth + (2 * bleed),
            bleedHeight: bookHeight + (2 * bleed),
            safeWidth: bookWidth - marginLeft - marginRight,
            safeHeight: bookHeight - marginTop - marginBottom
        };
    }

    /**
     * Build the level table (empty + shadeCount shading levels) from the
     * current mode. Monochrome: light→dark grey ramp ending near black.
     * Duotone: first half tints of duoColors[0], second half of duoColors[1].
     */
    buildLevels() {
        const n = this.shadeCount;
        const levels = [{ symbol: 'none', hex: '#FFFFFF', name: 'Empty' }];

        // Symbol ramp in density order, starting at the dot (lightest).
        // Up to 6 levels the darkest is always the solid square.
        let symbols;
        if (n <= 6) {
            symbols = SYMBOL_ORDER.slice(0, n - 1);
            symbols.push('square');
        } else {
            symbols = SYMBOL_ORDER.slice(0, n);
        }

        if (this.mode === 'duo') {
            const nA = Math.ceil(n / 2);
            const nB = n - nA;
            for (let i = 0; i < nA; i++) {
                const t = nA === 1 ? 1 : 0.4 + 0.6 * (i / (nA - 1));
                levels.push({ symbol: symbols[i], hex: tint(this.duoColors[0], t), name: `Level ${i + 1}` });
            }
            for (let i = 0; i < nB; i++) {
                const t = nB === 1 ? 1 : 0.4 + 0.6 * (i / (nB - 1));
                levels.push({ symbol: symbols[nA + i], hex: tint(this.duoColors[1], t), name: `Level ${nA + i + 1}` });
            }
        } else {
            // Mono: tint ramp from penColor light→full saturation (level 1 = faintest, level n = full ink).
            // Identical to old grey ramp when penColor is black; supports any single ink colour.
            const ink = this.penColor || '#000000';
            for (let i = 1; i <= n; i++) {
                const t = n === 1 ? 0.95 : 0.12 + 0.83 * ((i - 1) / (n - 1));
                levels.push({ symbol: symbols[i - 1], hex: tint(ink, t), name: `Level ${i}` });
            }
        }
        return levels;
    }

    /** Change shade count and rebuild ramp, clamping grid values */
    setShadeCount(n) {
        this.shadeCount = Math.max(1, Math.min(8, n));
        this.levels = this.buildLevels();
        const max = this.levels.length - 1;
        for (let y = 0; y < this.gridData.length; y++) {
            for (let x = 0; x < this.gridData[y].length; x++) {
                if (this.gridData[y][x] > max) this.gridData[y][x] = max;
            }
        }
        if (this.currentLevelIndex > max) this.currentLevelIndex = max;
        this.updatedAt = new Date().toISOString();
    }

    setMode(mode) {
        this.mode = mode === 'duo' ? 'duo' : 'mono';
        this.levels = this.buildLevels();
        this.updatedAt = new Date().toISOString();
    }

    setCell(x, y, value) {
        const { cols, rows } = this.getGridDimensions();
        if (x >= 0 && x < cols && y >= 0 && y < rows) {
            this.gridData[y][x] = value;
            this.updatedAt = new Date().toISOString();
        }
    }

    getCell(x, y) {
        const { cols, rows } = this.getGridDimensions();
        if (x >= 0 && x < cols && y >= 0 && y < rows) {
            return this.gridData[y][x];
        }
        return 0;
    }

    clearGrid() {
        this.gridData = this.createEmptyGrid();
        this.updatedAt = new Date().toISOString();
    }

    resizeGrid(newGridSize) {
        const [newCols, newRows] = newGridSize.split('x').map(Number);
        const { cols: oldCols, rows: oldRows } = this.getGridDimensions();

        const newData = Array.from({ length: newRows }, (_, r) =>
            Array.from({ length: newCols }, (_, c) => {
                if (r < oldRows && c < oldCols) {
                    return this.gridData[r][c];
                }
                return 0;
            })
        );

        this.gridSize = newGridSize;
        this.gridData = newData;
        this.updatedAt = new Date().toISOString();
    }

    /** Per-level usage counts (index aligned with levels) */
    getUsageCounts() {
        const counts = new Array(this.levels.length).fill(0);
        for (const row of this.gridData) {
            for (const v of row) {
                if (counts[v] !== undefined) counts[v]++;
            }
        }
        return counts;
    }

    toJSON() {
        return {
            id: this.id,
            collectionId: this.collectionId,
            workspaceId: this.workspaceId,
            folderId: this.folderId,
            workspaceName: this.workspaceName,
            name: this.name,
            type: this.type,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
            bookSize: this.bookSize,
            gridSize: this.gridSize,
            gridData: this.gridData,
            mode: this.mode,
            shadeCount: this.shadeCount,
            penColor: this.penColor,
            duoColors: this.duoColors,
            importLuma:   this.importLuma,
            importSource: this.importSource,
            importFit:    this.importFit,
            cropAnchorX:  this.cropAnchorX,
            cropAnchorY:  this.cropAnchorY,
            levels: this.levels,
            title: this.title,
            importWarnings: this.importWarnings
        };
    }

    static fromJSON(json) {
        return new PixelRevealProject(json);
    }
}

export { hexToRgb, rgbToHex, tint };
