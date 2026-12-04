import { MASTER_PALETTE } from '../constants/Colors.js';

// Pre-compute a lookup table for hexToRgb on MASTER_PALETTE at module load time
// Avoids repeated regex parsing inside hot loops
const MASTER_PALETTE_RGB = MASTER_PALETTE.map(c => {
    const bigint = parseInt(c.hex.slice(1), 16);
    return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 };
});

// Pre-build a 6-bit (64-entry per channel) color quantization cache for findNearestMasterColor.
// Reduces perceptual distance calls from O(palette) to O(1) after first hit.
const COLOR_CACHE_BITS = 5; // 32 buckets per channel → 32768 entries
const COLOR_CACHE_SIZE = 1 << (COLOR_CACHE_BITS * 3);
const _colorCacheNormal = new Int16Array(COLOR_CACHE_SIZE).fill(-1);
const _colorCacheGray = new Int16Array(COLOR_CACHE_SIZE).fill(-1);

function _cacheKey(r, g, b) {
    return ((r >> (8 - COLOR_CACHE_BITS)) << (COLOR_CACHE_BITS * 2))
        | ((g >> (8 - COLOR_CACHE_BITS)) << COLOR_CACHE_BITS)
        | (b >> (8 - COLOR_CACHE_BITS));
}

export class ImageProcessor {
    constructor() {
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    }

    // ─────────────────────────────────────────────────────────────
    //  PUBLIC API
    // ─────────────────────────────────────────────────────────────

    async processImage(file, options) {
        const {
            width,
            height,
            quantize,
            ditherMode = 'none',
            ditherStrength = 1.0,   // NEW: 0–1 scale multiplied onto error spread
            clarity = 5,
        } = options;

        const img = await this.loadImage(file);

        // ── 1. Source detection ───────────────────────────────────
        this.canvas.width = img.width;
        this.canvas.height = img.height;
        this.ctx.drawImage(img, 0, 0);
        const sourceData = this.ctx.getImageData(0, 0, img.width, img.height);
        const isPixelArt = this._detectPixelArt(sourceData.data, img.width, img.height);

        // ── 2. Resize (stretch-to-fill) ───────────────────────────
        this.canvas.width = width;
        this.canvas.height = height;
        this.ctx.fillStyle = '#FFFFFF';
        this.ctx.fillRect(0, 0, width, height);
        this.ctx.imageSmoothingEnabled = !isPixelArt;
        if (!isPixelArt) this.ctx.imageSmoothingQuality = 'high';
        this.ctx.drawImage(img, 0, 0, width, height);

        const imageData = this.ctx.getImageData(0, 0, width, height);
        // Float32 so error-diffusion can accumulate without clamping mid-pass
        let data = new Float32Array(imageData.data);

        // ── 3. Pre-processing ────────────────────────────────────
        if (quantize && !isPixelArt) {
            // Apply Noise Reduction (Median) for all modes
            // For dithered modes, we apply a slightly more aggressive filter if clarity is high
            // to prevent JPEG artifacts from triggering dither "sparkle"
            const medianThreshold = ditherMode === 'none' ? 2 : 3;
            if (clarity > medianThreshold) {
                const filtered = this._applyMedianFilter(data, width, height);
                data.set(filtered);
            }

            // Contrast & Sharpening
            if (ditherMode === 'none') {
                // Aggressive contrast for solid imports
                const contrastFactor = 1.0 + (clarity * 0.08);
                if (contrastFactor > 1.0) this._applyContrast(data, contrastFactor);

                if (clarity > 5) {
                    this._applySharpen(data, width, height, (clarity - 4) * 0.2);
                }
            } else {
                // Balanced contrast for dithered imports (needs to preserve tonal range)
                const contrastFactor = 1.0 + (clarity * 0.04);
                if (contrastFactor > 1.0) this._applyContrast(data, contrastFactor);

                // Sharpening for dithered output anchored to edges
                if (clarity > 4) {
                    this._applySharpen(data, width, height, (clarity - 3) * 0.1);
                }
            }
        }

        // ── 4. Quantize / map to palette ─────────────────────────
        let finalPalette = [];
        let grid = Array.from({ length: height }, () => new Int16Array(width));
        const usedColors = new Set();
        const isGray = this._isNearlyGrayscale(data, width, height);

        if (quantize) {
            // Scale-aware dither auto-strength: lower strength for smaller grids
            const totalPixels = width * height;
            const autoStrength = totalPixels < 6000
                ? 0.60  // approx. 58x76 "Fine Detail" - Increased for better accuracy
                : totalPixels < 20000
                    ? 0.75  // Medium
                    : 0.85; // Large/Full scale

            const dither = options.ditherStrength ?? autoStrength;

            switch (ditherMode) {
                case 'floyd':
                    this._ditherErrorDiffusion(data, grid, width, height, usedColors, isGray, dither,
                        [{ dx: 1, dy: 0, w: 7 }, { dx: -1, dy: 1, w: 3 }, { dx: 0, dy: 1, w: 5 }, { dx: 1, dy: 1, w: 1 }],
                        16);
                    break;

                case 'stucki':
                    this._ditherErrorDiffusion(data, grid, width, height, usedColors, isGray, dither,
                        [
                            { dx: 1, dy: 0, w: 8 }, { dx: 2, dy: 0, w: 4 },
                            { dx: -2, dy: 1, w: 2 }, { dx: -1, dy: 1, w: 4 }, { dx: 0, dy: 1, w: 8 },
                            { dx: 1, dy: 1, w: 4 }, { dx: 2, dy: 1, w: 2 },
                            { dx: -2, dy: 2, w: 1 }, { dx: -1, dy: 2, w: 2 }, { dx: 0, dy: 2, w: 4 },
                            { dx: 1, dy: 2, w: 2 }, { dx: 2, dy: 2, w: 1 },
                        ],
                        42);
                    break;

                case 'sierra':
                    this._ditherErrorDiffusion(data, grid, width, height, usedColors, isGray, dither,
                        [
                            { dx: 1, dy: 0, w: 5 }, { dx: 2, dy: 0, w: 3 },
                            { dx: -2, dy: 1, w: 2 }, { dx: -1, dy: 1, w: 4 }, { dx: 0, dy: 1, w: 5 },
                            { dx: 1, dy: 1, w: 4 }, { dx: 2, dy: 1, w: 2 },
                            { dx: -1, dy: 2, w: 2 }, { dx: 0, dy: 2, w: 3 }, { dx: 1, dy: 2, w: 2 },
                        ],
                        32);
                    break;

                case 'atkinson':
                    // Atkinson deliberately propagates only 3/4 of error for cleaner highlights
                    this._ditherErrorDiffusion(data, grid, width, height, usedColors, isGray, dither,
                        [
                            { dx: 1, dy: 0, w: 1 }, { dx: 2, dy: 0, w: 1 },
                            { dx: -1, dy: 1, w: 1 }, { dx: 0, dy: 1, w: 1 }, { dx: 1, dy: 1, w: 1 },
                            { dx: 0, dy: 2, w: 1 },
                        ],
                        8);
                    break;

                case 'bayer':
                    this._applyBayerDither(data, grid, width, height, usedColors, isGray, dither);
                    break;

                case 'jarvis':
                    // Jarvis-Judice-Ninke: excellent for smooth gradients, fewer worm artefacts than Stucki
                    this._ditherErrorDiffusion(data, grid, width, height, usedColors, isGray, dither,
                        [
                            { dx: 1, dy: 0, w: 7 }, { dx: 2, dy: 0, w: 5 },
                            { dx: -2, dy: 1, w: 3 }, { dx: -1, dy: 1, w: 5 }, { dx: 0, dy: 1, w: 7 },
                            { dx: 1, dy: 1, w: 5 }, { dx: 2, dy: 1, w: 3 },
                            { dx: -2, dy: 2, w: 1 }, { dx: -1, dy: 2, w: 3 }, { dx: 0, dy: 2, w: 5 },
                            { dx: 1, dy: 2, w: 3 }, { dx: 2, dy: 2, w: 1 },
                        ],
                        48);
                    break;

                case 'snap-smooth':
                    // Non-dithered mode that softens only ambiguous transition zones
                    for (let y = 0; y < height; y++) {
                        for (let x = 0; x < width; x++) {
                            const pi = (y * width + x) * 4;
                            const idx = this._findNearest(data[pi], data[pi + 1], data[pi + 2], isGray);
                            grid[y][x] = idx;
                            usedColors.add(idx);
                        }
                    }
                    grid = this._snapWithEdgeSoftening(data, grid, width, height, isGray, 80);
                    break;

                default: // 'none' – nearest-neighbour
                    for (let y = 0; y < height; y++) {
                        for (let x = 0; x < width; x++) {
                            const pi = (y * width + x) * 4;
                            const idx = this._findNearest(data[pi], data[pi + 1], data[pi + 2], isGray);
                            grid[y][x] = idx;
                            usedColors.add(idx);
                        }
                    }
            }

            // ── 5. Post-quantize cleanup ──────────────────────────
            // Cull colours used in < threshold pixels (reduces palette bloat)
            if (!isPixelArt) {
                grid = this._cullRareColors(grid, width, height, 8);
            }

            // Merge isolated specks (only for non-dithered output)
            if (!isPixelArt && ditherMode === 'none') {
                const mergeThreshold = Math.max(1, Math.round(8 - clarity * 0.5));
                grid = this._mergeSmallRegions(grid, width, height, mergeThreshold);
            }

            // ── 6. Build local palette ────────────────────────────
            const finalUsedColors = new Set();
            for (let y = 0; y < height; y++)
                for (let x = 0; x < width; x++)
                    finalUsedColors.add(grid[y][x]);

            const usedIndices = Array.from(finalUsedColors).filter(i => i !== 0).sort((a, b) => a - b);
            const emptyColor = { hex: '#FFFFFF', name: 'White Ink' };
            finalPalette = [emptyColor, ...usedIndices.map(i => ({ hex: MASTER_PALETTE[i].hex, name: MASTER_PALETTE[i].name }))];

            // Remap master → local indices
            const masterToLocal = new Map([[0, 0]]);
            usedIndices.forEach((mi, li) => masterToLocal.set(mi, li + 1));
            for (let y = 0; y < height; y++)
                for (let x = 0; x < width; x++)
                    grid[y][x] = masterToLocal.get(grid[y][x]) ?? 0;

        } else {
            finalPalette = MASTER_PALETTE;
        }

        // ── 7. Enforce palette structure: 0=White, 1=Black, 2+=rest ──
        const white = finalPalette.find(c => c.hex.toLowerCase() === '#ffffff');
        const black = finalPalette.find(c => c.hex.toLowerCase() === MASTER_PALETTE[1].hex.toLowerCase());
        const others = finalPalette.filter(c =>
            c.hex.toLowerCase() !== '#ffffff' &&
            c.hex.toLowerCase() !== MASTER_PALETTE[1].hex.toLowerCase()
        );

        const indexMap = new Map();
        const reorderedPalette = [];

        if (white) { indexMap.set(finalPalette.indexOf(white), 0); reorderedPalette.push(white); }
        if (black) { indexMap.set(finalPalette.indexOf(black), reorderedPalette.length); reorderedPalette.push(black); }
        others.forEach(c => { indexMap.set(finalPalette.indexOf(c), reorderedPalette.length); reorderedPalette.push(c); });

        const remappedGrid = grid.map(row =>
            Array.from(row, v => indexMap.get(v) ?? v)
        );

        const ts = Date.now();
        const projectPalette = reorderedPalette.map((p, i) => ({
            id: `color_${ts}_${i}`,
            name: p.name || `Color ${i + 1}`,
            hex: p.hex,
            number: i,
            letter: i === 0 ? 'X' : (i === 1 ? '1' : String.fromCharCode(65 + (i - 2))),
            isVisible: true,
        }));

        return { grid: remappedGrid, palette: projectPalette };
    }

    extractGridFromArea(pixels, imgW, imgH, area, cols, rows) {
        const { gridX, gridY, gridW, gridH } = area;
        const cellW = gridW / cols;
        const cellH = gridH / rows;

        // Sample background reference (lightest pixel)
        let padBgR = 255, padBgG = 255, padBgB = 255;
        let maxL = -1;
        for (let i = 0; i < pixels.length; i += 4) {
            const l = pixels[i] + pixels[i + 1] + pixels[i + 2];
            if (l > maxL) {
                maxL = l;
                padBgR = pixels[i]; padBgG = pixels[i + 1]; padBgB = pixels[i + 2];
                if (maxL === 765) break;
            }
        }

        const grid = Array.from({ length: rows }, () => new Int16Array(cols));
        const isGray = this._isNearlyGrayscale(pixels, imgW, imgH);
        
        const localPalette = [];
        localPalette.push({ r: 255, g: 255, b: 255, hex: '#FFFFFF', name: 'Background' });

        const distanceSq = (r1, g1, b1, r2, g2, b2) => {
             const rMean = (r1 + r2) * 0.5;
             const dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
             return (2 + rMean / 256) * dr * dr + 4.15 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
        };

        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const px = Math.floor(gridX + c * cellW + cellW / 2);
                const py = Math.floor(gridY + r * cellH + cellH / 2);

                if (px >= 0 && px < imgW && py >= 0 && py < imgH) {
                    const idx = (py * imgW + px) * 4;
                    const rVal = pixels[idx], gVal = pixels[idx + 1], bVal = pixels[idx + 2];

                    if (isGray) {
                        const luminance = (rVal + gVal + bVal) / 3;
                        if (luminance < 185) {
                            if (localPalette.length === 1) {
                                localPalette.push({ r: 0, g: 0, b: 0, hex: '#000000', name: 'Black' });
                            }
                            grid[r][c] = 1;
                        } else {
                            grid[r][c] = 0;
                        }
                    } else {
                        // For multi-color nonograms
                        if (rVal > 240 && gVal > 240 && bVal > 240) {
                            grid[r][c] = 0;
                            continue;
                        }

                        let foundIdx = -1;
                        let minDist = Infinity;
                        for (let i = 0; i < localPalette.length; i++) {
                            const p = localPalette[i];
                            const dist = distanceSq(rVal, gVal, bVal, p.r, p.g, p.b);
                            if (dist < minDist) {
                                minDist = dist;
                                foundIdx = i;
                            }
                        }

                        // Threshold ~3000 prevents noise duplicates but keeps real colors separate
                        if (foundIdx !== -1 && minDist < 3000) {
                            grid[r][c] = foundIdx;
                        } else {
                            foundIdx = localPalette.length;
                            const hex = this.rgbToHex(rVal, gVal, bVal);
                            
                            // Get nearest display name from MASTER_PALETTE
                            let bestName = `Color ${foundIdx}`;
                            let bestMasterDist = Infinity;
                            for (let i = 0; i < MASTER_PALETTE_RGB.length; i++) {
                                const mp = MASTER_PALETTE_RGB[i];
                                const d = distanceSq(rVal, gVal, bVal, mp.r, mp.g, mp.b);
                                if (d < bestMasterDist) {
                                    bestMasterDist = d;
                                    if (MASTER_PALETTE[i]) bestName = MASTER_PALETTE[i].name;
                                }
                            }

                            localPalette.push({ r: rVal, g: gVal, b: bVal, hex: hex, name: bestName });
                            grid[r][c] = foundIdx;
                        }
                    }
                } else {
                    grid[r][c] = 0;
                }
            }
        }

        const ts = Date.now();
        const projectPalette = localPalette.map((p, i) => ({
            id: `color_${ts}_${i}`,
            name: p.name,
            hex: p.hex,
            number: i,
            letter: i === 0 ? 'X' : (i === 1 ? '1' : String.fromCharCode(65 + (i - 2))),
            isVisible: true,
        }));

        return { grid: grid, palette: projectPalette };
    }

    // ─────────────────────────────────────────────────────────────
    //  DITHERING
    // ─────────────────────────────────────────────────────────────

    /**
     * Unified serpentine error-diffusion ditherer.
     * All Floyd-Steinberg / Stucki / Sierra / Atkinson / Jarvis share this path.
     *
     * @param {number}   dampening   – multiplier on error before propagation (0–1).
     *                                 Lower = fewer artefacts, less faithful colour reproduction.
     *                                 Original code hard-coded 0.85; this is now exposed as ditherStrength.
     * @param {object[]} kernel      – array of { dx, dy, w } where w is the integer weight.
     * @param {number}   divisor     – kernel weight sum.
     */
    _ditherErrorDiffusion(data, grid, width, height, usedColors, isGray, dampening, kernel, divisor) {
        // Error-threshold: ignore near-zero errors to keep solid colours flat.
        const errThreshold = 10;
        const scale = dampening / divisor;

        for (let y = 0; y < height; y++) {
            const rev = y % 2 === 1; // serpentine scan

            for (let xBase = 0; xBase < width; xBase++) {
                const x = rev ? width - 1 - xBase : xBase;
                const pi = (y * width + x) * 4;

                const oldR = data[pi], oldG = data[pi + 1], oldB = data[pi + 2];
                const idx = this._findNearest(oldR, oldG, oldB, isGray);
                const { r: nr, g: ng, b: nb } = MASTER_PALETTE_RGB[idx];

                grid[y][x] = idx;
                usedColors.add(idx);

                // Chroma-weighted error: damp color shifts in neutral pixels
                const chroma = Math.max(oldR, oldG, oldB) - Math.min(oldR, oldG, oldB);
                const isNeutral = chroma < 15; // Relaxed threshold

                // If neutral, we damp R and B errors slightly to kill noise without flattening detail
                const chromaDamp = isNeutral ? 0.90 : 1.0;

                const errR = (oldR - nr) * dampening * chromaDamp;
                const errG = (oldG - ng) * dampening; // Keep luminance error high for detail
                const errB = (oldB - nb) * dampening * chromaDamp;

                const absErr = Math.abs(errR) + Math.abs(errG) + Math.abs(errB);
                if (absErr < errThreshold) continue;

                const dir = rev ? -1 : 1;

                for (const { dx, dy, w } of kernel) {
                    const nx = x + dx * dir;
                    const ny = y + dy;
                    if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
                    const ni = (ny * width + nx) * 4;
                    const f = (w / divisor) * dampening;

                    data[ni] += errR * (w / divisor);
                    data[ni + 1] += errG * (w / divisor);
                    data[ni + 2] += errB * (w / divisor);
                }
            }
        }
    }

    /**
     * Ordered (Bayer) dithering.
     * Uses an 8×8 Bayer matrix (vs the original 4×4) for finer, more uniform halftone patterns.
     * `strength` (0–1) scales the threshold offset – lower = subtler texture.
     */
    _applyBayerDither(data, grid, width, height, usedColors, isGray, strength = 0.5) {
        // Standard 8x8 Bayer / ordered dither matrix, values 0–63
        const M = [
            0, 32, 8, 40, 2, 34, 10, 42,
            48, 16, 56, 24, 50, 18, 58, 26,
            12, 44, 4, 36, 14, 46, 6, 38,
            60, 28, 52, 20, 62, 30, 54, 22,
            3, 35, 11, 43, 1, 33, 9, 41,
            51, 19, 59, 27, 49, 17, 57, 25,
            15, 47, 7, 39, 13, 45, 5, 37,
            63, 31, 55, 23, 61, 29, 53, 21,
        ];

        const sz = 8;
        // Map 0–63 to -127.5..127.5 range then scale by strength
        const scale = strength * (255 / 64);

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const pi = (y * width + x) * 4;
                const t = (M[(y % sz) * sz + (x % sz)] - 31.5) * scale;
                const idx = this._findNearest(
                    data[pi] + t,
                    data[pi + 1] + t,
                    data[pi + 2] + t,
                    isGray
                );
                grid[y][x] = idx;
                usedColors.add(idx);
            }
        }
    }

    // ─────────────────────────────────────────────────────────────
    //  COLOUR MATCHING
    // ─────────────────────────────────────────────────────────────

    /**
     * Returns the index of the closest MASTER_PALETTE entry.
     * Uses perceptual (redmean) distance in RGB, with a fast lookup cache.
     * Forces very-light, near-achromatic pixels to White (index 0) to avoid
     * pale-cream / light-grey entries cluttering the palette.
     */
    _findNearest(r, g, b, isGray) {
        // Clamp (error diffusion can push values outside 0-255)
        r = r < 0 ? 0 : r > 255 ? 255 : r;
        g = g < 0 ? 0 : g > 255 ? 255 : g;
        b = b < 0 ? 0 : b > 255 ? 255 : b;

        // 1. Light near-achromatic → white
        if ((r + g + b) / 3 > 200 && Math.max(r, g, b) - Math.min(r, g, b) < 15) return 0;

        // 2. Identify "Neutral" pixels (low saturation)
        // Helps prevent chroma noise (e.g. pink dots in gray stone)
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        const isNeutral = chroma < 25;

        const key = _cacheKey(r, g, b);
        const cache = isGray ? _colorCacheGray : _colorCacheNormal;
        if (cache[key] !== -1) return cache[key];

        let minDist = Infinity;
        let nearest = 0;

        for (let i = 0; i < MASTER_PALETTE_RGB.length; i++) {
            const { r: pr, g: pg, b: pb } = MASTER_PALETTE_RGB[i];
            const pChroma = Math.max(pr, pg, pb) - Math.min(pr, pg, pb);

            // 3. Skip/Bias logic
            if (isGray || (isNeutral && pChroma > 60)) {
                // If pixel is gray/neutral, skip vibrant palette entries
                if (pChroma > 25) continue;
            }

            // 4. Enhanced Redmean Perceptual Distance
            // Weights balanced for both edge-detail and color fidelity
            const rMean = (r + pr) * 0.5;
            const dr = r - pr, dg = g - pg, db = b - pb;

            const d = (2 + rMean / 256) * dr * dr
                + 4.15 * dg * dg // Rebalanced weight
                + (2 + (255 - rMean) / 256) * db * db;

            if (d < minDist) { minDist = d; nearest = i; }
        }

        return (cache[key] = nearest);
    }

    // ─────────────────────────────────────────────────────────────
    //  IMAGE ANALYSIS
    // ─────────────────────────────────────────────────────────────

    /**
     * Snap + Edge Softening
     * Snaps every pixel to nearest color, then runs a majority vote
     * only on "uncertain" pixels (high error distance matches).
     */
    _snapWithEdgeSoftening(data, grid, width, height, isGray, distThreshold) {
        const out = grid.map(row => Int16Array.from(row));
        const threshSq = distThreshold * distThreshold;

        for (let y = 1; y < height - 1; y++) {
            for (let x = 1; x < width - 1; x++) {
                const pi = (y * width + x) * 4;
                const r = data[pi], g = data[pi + 1], b = data[pi + 2];
                const idx = grid[y][x];
                const { r: pr, g: pg, b: pb } = MASTER_PALETTE_RGB[idx];

                // Perceptual distance to nearest match
                const rMean = (r + pr) * 0.5;
                const dr = r - pr, dg = g - pg, db = b - pb;
                const dist = (2 + rMean / 256) * dr * dr
                    + 4 * dg * dg
                    + (2 + (255 - rMean) / 256) * db * db;

                if (dist < threshSq) continue; // clean snap, leave it

                // Ambiguous pixel — take majority vote from neighbours
                const votes = {};
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        if (!dx && !dy) continue;
                        const v = grid[y + dy][x + dx];
                        votes[v] = (votes[v] || 0) + 1;
                    }
                }

                let best = idx, bestN = 0;
                for (const v in votes) {
                    if (votes[v] > bestN) {
                        bestN = votes[v];
                        best = +v;
                    }
                }
                out[y][x] = best;
            }
        }
        return out;
    }

    _detectPixelArt(data, width, height) {
        // Fast colour-count check (sample every 4th pixel)
        const colorSet = new Set();
        for (let i = 0; i < data.length; i += 16)
            colorSet.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);

        if (colorSet.size >= 100) return false;

        // Hard-edge density check
        let hardEdges = 0, total = 0;
        for (let y = 0; y < height - 1; y++) {
            for (let x = 0; x < width - 1; x++) {
                const i = (y * width + x) * 4;
                const iR = i + 4, iD = i + width * 4;
                const dH = Math.abs(data[i] - data[iR]) + Math.abs(data[i + 1] - data[iR + 1]) + Math.abs(data[i + 2] - data[iR + 2]);
                const dV = Math.abs(data[i] - data[iD]) + Math.abs(data[i + 1] - data[iD + 1]) + Math.abs(data[i + 2] - data[iD + 2]);
                total += 2;
                if (dH > 100) hardEdges++;
                if (dV > 100) hardEdges++;
            }
        }
        return (hardEdges / total) > 0.2;
    }

    _isNearlyGrayscale(data, width, height, threshold = 25) {
        let colorPixels = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 16) { // sample every 4th pixel
            const chroma = Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
            // A strictly gray image will have chroma ~0-15 due to compression artifacts.
            // Anything > 25 is definitively a color pixel.
            if (chroma > threshold) {
                colorPixels++;
            }
            count++;
        }
        // If fewer than 0.5% of pixels possess significant color, assume it's meant to be grayscale.
        // This protects mostly-white nonogram puzzles with small colored sprites.
        return (colorPixels / count) < 0.005;
    }

    // ─────────────────────────────────────────────────────────────
    //  FILTERS / PRE-PROCESSING
    // ─────────────────────────────────────────────────────────────

    _applyContrast(data, factor) {
        const intercept = 128 * (1 - factor);
        for (let i = 0; i < data.length; i += 4) {
            data[i] = Math.min(255, Math.max(0, data[i] * factor + intercept));
            data[i + 1] = Math.min(255, Math.max(0, data[i + 1] * factor + intercept));
            data[i + 2] = Math.min(255, Math.max(0, data[i + 2] * factor + intercept));
        }
    }

    _applyMedianFilter(data, width, height) {
        const output = new Float32Array(data);
        for (let y = 1; y < height - 1; y++) {
            for (let x = 1; x < width - 1; x++) {
                const i = (y * width + x) * 4;
                const r = [], g = [], b = [];
                for (let ky = -1; ky <= 1; ky++) {
                    for (let kx = -1; kx <= 1; kx++) {
                        const ki = ((y + ky) * width + (x + kx)) * 4;
                        r.push(data[ki]); g.push(data[ki + 1]); b.push(data[ki + 2]);
                    }
                }
                r.sort((a, b) => a - b); g.sort((a, b) => a - b); b.sort((a, b) => a - b);
                output[i] = r[4]; output[i + 1] = g[4]; output[i + 2] = b[4];
            }
        }
        return output;
    }

    /**
     * Unsharp mask: more accurate than the original 3×3 kernel which
     * didn't properly re-read from `data` after writing `output`.
     */
    _applySharpen(data, width, height, weight = 0.5) {
        const snap = new Float32Array(data); // frozen copy
        for (let y = 1; y < height - 1; y++) {
            for (let x = 1; x < width - 1; x++) {
                const i = (y * width + x) * 4;
                for (let c = 0; c < 3; c++) {
                    const sharpened =
                        snap[i + c] * 5
                        - snap[((y - 1) * width + x) * 4 + c]
                        - snap[((y + 1) * width + x) * 4 + c]
                        - snap[(y * width + (x - 1)) * 4 + c]
                        - snap[(y * width + (x + 1)) * 4 + c];
                    data[i + c] = snap[i + c] * (1 - weight) + Math.min(255, Math.max(0, sharpened)) * weight;
                }
            }
        }
    }

    // ─────────────────────────────────────────────────────────────
    //  POST-QUANTIZE CLEANUP
    // ─────────────────────────────────────────────────────────────

    /**
     * Replace pixels whose colour appears globally fewer than `threshold` times
     * with the most-frequent non-rare neighbour in a 3×3 window.
     */
    _cullRareColors(grid, width, height, threshold = 8) {
        const counts = new Map();
        for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
                const v = grid[y][x];
                if (v !== 0) counts.set(v, (counts.get(v) || 0) + 1);
            }

        const rare = new Set();
        for (const [idx, cnt] of counts)
            if (cnt < threshold) rare.add(idx);

        if (rare.size === 0) return grid;

        const out = grid.map(row => Int16Array.from(row));

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (!rare.has(grid[y][x])) continue;
                const neighbors = {};
                let best = 0, bestCnt = 0;
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        if (!dx && !dy) continue;
                        const ny = y + dy, nx = x + dx;
                        if (ny < 0 || ny >= height || nx < 0 || nx >= width) continue;
                        const nv = grid[ny][nx];
                        if (rare.has(nv)) continue;
                        const nc = (neighbors[nv] = (neighbors[nv] || 0) + 1);
                        if (nc > bestCnt) { bestCnt = nc; best = nv; }
                    }
                }
                out[y][x] = best;
            }
        }
        return out;
    }

    /**
     * Flood-fill–based isolated-region merger.
     * Uses Int16Array rows and Uint8Array visited for lower memory pressure.
     */
    _mergeSmallRegions(grid, width, height, threshold = 3) {
        for (let pass = 0; pass < 3; pass++) {
            const visited = new Uint8Array(width * height);
            let changed = false;

            for (let py = 0; py < height; py++) {
                for (let px = 0; px < width; px++) {
                    if (visited[py * width + px]) continue;

                    const val = grid[py][px];
                    const blob = [];
                    const stk = [[px, py]];
                    visited[py * width + px] = 1;

                    while (stk.length) {
                        const [cx, cy] = stk.pop();
                        blob.push([cx, cy]);
                        for (const [nx, ny] of [
                            [cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1],
                            [cx + 1, cy + 1], [cx - 1, cy - 1], [cx + 1, cy - 1], [cx - 1, cy + 1],
                        ]) {
                            if (nx >= 0 && nx < width && ny >= 0 && ny < height
                                && !visited[ny * width + nx] && grid[ny][nx] === val) {
                                visited[ny * width + nx] = 1;
                                stk.push([nx, ny]);
                            }
                        }
                    }

                    if (blob.length >= threshold) continue;

                    const nc = {};
                    for (const [bx, by] of blob) {
                        for (const [nx, ny] of [
                            [bx + 1, by], [bx - 1, by], [bx, by + 1], [bx, by - 1],
                            [bx + 1, by + 1], [bx - 1, by - 1], [bx + 1, by - 1], [bx - 1, by + 1],
                        ]) {
                            if (nx >= 0 && nx < width && ny >= 0 && ny < height && grid[ny][nx] !== val)
                                nc[grid[ny][nx]] = (nc[grid[ny][nx]] || 0) + 1;
                        }
                    }

                    let maxC = -1, maxN = -1;
                    for (const c in nc) if (nc[c] > maxN) { maxN = nc[c]; maxC = +c; }
                    if (maxC === -1) continue;

                    for (const [bx, by] of blob) grid[by][bx] = maxC;
                    changed = true;
                }
            }
            if (!changed) break;
        }
        return grid;
    }

    // ─────────────────────────────────────────────────────────────
    //  UTILITIES (kept for external call-sites)
    // ─────────────────────────────────────────────────────────────

    detectPixelArt(data, width, height) { return this._detectPixelArt(data, width, height); }

    loadImage(file) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => { URL.revokeObjectURL(img.src); resolve(img); };
            img.onerror = reject;
            img.src = URL.createObjectURL(file);
        });
    }

    hexToRgb(hex) {
        const bigint = parseInt(hex.replace('#', ''), 16);
        return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 };
    }

    rgbToHex(r, g, b) {
        return '#' + ((1 << 24) + (Math.round(r) << 16) + (Math.round(g) << 8) + Math.round(b))
            .toString(16).slice(1).toUpperCase();
    }

    rgbToHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        let h, s, l = (max + min) / 2;
        if (max === min) { h = s = 0; }
        else {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
                case r: h = (g - b) / d + (g < b ? 6 : 0); break;
                case g: h = (b - r) / d + 2; break;
                case b: h = (r - g) / d + 4; break;
            }
            h /= 6;
        }
        return { h: h * 360, s, l };
    }

    sortPalette(palette) {
        return palette.map(c => {
            const { r, g, b } = this.hexToRgb(c.hex);
            const hsl = this.rgbToHsl(r, g, b);
            return { ...c, ...hsl };
        }).sort((a, b) => (a.h - b.h) || (a.l - b.l));
    }

    isNearlyGrayscale(data, width, height, threshold) {
        return this._isNearlyGrayscale(data, width, height, threshold);
    }
}
