import { MASTER_PALETTE } from '../constants/Colors.js';

/**
 * Pattern Generator
 * Focus: High-quality procedural patterns for Pixel Art books.
 */
export class PatternGenerator {
    constructor() {
        console.log('PatternGenerator initialized');
    }

    /**
     * Public API method called by editor
     */
    generate(type, width, height, colorCount, palette, options = {}) {
        const palettePinned = options.palettePinned || false;
        console.log(`generate() called: type=${type}, ${width}x${height}, pinned=${palettePinned}`);

        if (type === 'interference') {
            return this.generateWaveInterference(width, height, options);
        } else if (type === 'mandala') {
            return this.generateMandala(width, height, options);
        } else if (type === 'dithered_gradient') {
            return this.generateDitheredGradient(width, height, options);
        } else if (type === 'plasma') {
            return this.generatePlasma(width, height, options);
        } else if (type === 'spiral') {
            return this.generateSpiral(width, height, options);
        } else if (type === 'concentric') {
            return this.generateConcentric(width, height, options);
        } else if (type === 'fractal') {
            return this.generateFractal(width, height, options);
        } else if (type === 'perlin') {
            return this.generatePerlin(width, height, options);
        } else if (type === 'tessellation') {
            return this.generateTessellation(width, height, options);
        } else if (type === 'art_deco_sunburst') {
            return this.generateArtDecoSunburst(width, height, options);
        } else if (type === 'radio_waves') {
            return this.generateRadioWaves(width, height, colorCount, palette, options);
        } else if (type === 'dots') {
            return this.generateDots(width, height, options);
        } else if (type === 'stripes') {
            return this.generateStripes(width, height, options);
        } else if (type === 'checkerboard') {
            return this.generateCheckerboard(width, height, options);
        } else if (type === 'hatch') {
            return this.generateHatch(width, height, options);
        } else if (type === 'grid') {
            return this.generateGrid(width, height, options);
        } else if (type === 'waves') {
            return this.generateWaves(width, height, options);
        } else if (type === 'brick') {
            return this.generateBrick(width, height, options);
        } else if (type === 'diagonal_grid') {
            return this.generateDiagonalGrid(width, height, options);
        } else if (type === 'zigzag') {
            return this.generateZigzag(width, height, options);
        } else if (type === 'polka') {
            return this.generatePolka(width, height, options);
        } else if (type === 'cross') {
            return this.generateCross(width, height, options);
        }

        // Default to Voronoi
        return this.generateVoronoi(width, height, options);
    }

    /**
     * Dithered Gradient Pattern
     * Smooth transitions using Bayer 4x4 matrix.
     */
    generateDitheredGradient(width, height, options = {}) {
        console.log(`Generating Dithered Gradient: ${width}x${height}`);

        const isRadial = Math.random() < 0.5;
        const targetColorCount = 4 + Math.floor(Math.random() * 4); // 4-8 colors

        // Bayer 4x4 Dither Matrix
        const bayer4x4 = [
            [0, 8, 2, 10],
            [12, 4, 14, 6],
            [3, 11, 1, 9],
            [15, 7, 13, 5]
        ].map(row => row.map(val => val / 16));

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                let factor;
                if (isRadial) {
                    const dx = (x / width) - 0.5;
                    const dy = (y / height) - 0.5;
                    factor = Math.sqrt(dx * dx + dy * dy) * 2;
                } else {
                    factor = y / height;
                }

                // Add dither noise
                const dither = bayer4x4[y % 4][x % 4];
                const normalized = Math.max(0, Math.min(0.999, factor + (dither - 0.5) * 0.1));

                const colorIdx = 1 + Math.floor(normalized * (targetColorCount - 1));
                row.push(colorIdx);
            }
            grid.push(row);
        }

        return {
            grid: grid,
            palette: this._buildPalette(targetColorCount, options),
            width: width,
            height: height
        };
    }

    /**
     * Organic Plasma Pattern
     * Soft, cloud-like noise based on sum of sines.
     */
    generatePlasma(width, height, options = {}) {
        console.log(`Generating Organic Plasma: ${width}x${height}`);

        const targetColorCount = 6 + Math.floor(Math.random() * 6); // 6-12 colors
        const scale = 0.05 + Math.random() * 0.1;
        const phase = Math.random() * Math.PI * 2;

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                let v = Math.sin(x * scale + phase);
                v += Math.sin(y * scale + phase);
                v += Math.sin((x + y) * scale + phase);
                v += Math.sin(Math.sqrt(x * x + y * y) * scale + phase);

                const normalized = (v / 4 + 1) / 2;
                const colorIdx = 1 + Math.floor(Math.max(0, Math.min(0.999, normalized)) * (targetColorCount - 1));
                row.push(colorIdx);
            }
            grid.push(row);
        }

        return {
            grid: grid,
            palette: this._buildPalette(targetColorCount, options),
            width: width,
            height: height
        };
    }

    _buildPalette(targetColorCount, options = {}) {
        const palettePinned = options.palettePinned || false;
        const existingPalette = options.existingPalette || [];

        if (palettePinned && existingPalette.length > 1) {
            // Use sub-selection of existing palette (excluding White Index 0)
            const available = [...existingPalette].slice(1);
            const shuffle = available.sort(() => 0.5 - Math.random());
            const selected = shuffle.slice(0, targetColorCount - 1);

            return [existingPalette[0], ...selected].map((c, i) => ({
                id: `color_${i}`,
                name: c.name,
                hex: c.hex,
                number: i,
                letter: i === 0 ? 'X' : (i === 1 ? '1' : String.fromCharCode(65 + (i - 2))),
                isVisible: true
            }));
        }

        const white = MASTER_PALETTE.find(c => c.hex === '#FFFFFF') || { name: 'White', hex: '#FFFFFF' };
        // Exclude white AND black from pattern colors to avoid transparency clashes
        const colorsOnly = [...MASTER_PALETTE].filter(c => c.hex !== MASTER_PALETTE[1].hex && c.hex !== '#FFFFFF');
        const startIdx = Math.floor(Math.random() * Math.max(0, colorsOnly.length - (targetColorCount - 1)));
        const selectedColors = colorsOnly.slice(startIdx, startIdx + targetColorCount - 1);

        // Palette: Index 0 = White (X/Background), Index 1+ = Colors only (no black)
        return [white, ...selectedColors].map((c, i) => ({
            id: `color_${i}`,
            name: c.name,
            hex: c.hex,
            number: i,
            letter: i === 0 ? 'X' : (i === 1 ? '1' : String.fromCharCode(65 + (i - 2))),
            isVisible: true
        }));
    }

    /**
     * Legacy/Alternate name for Voronoi (kept for compatibility)
     */
    generateArgyle(width, height) {
        return this.generateVoronoi(width, height);
    }

    generateVoronoi(width, height, colorCount, palette, options = {}) {
        console.log(`Generating Voronoi pattern: ${width}x${height}`);

        const numSeeds = 15 + Math.floor(Math.random() * 166);
        const targetColorCount = 4 + Math.floor(Math.random() * 15);

        console.log(`🔷 Voronoi: ${numSeeds} seeds, ${targetColorCount} colors`);

        const { grid, actualSeeds } = this._applyVoronoi(width, height, numSeeds, targetColorCount - 2);

        const paletteResult = this._buildPalette(targetColorCount, options);

        // Adjust grid indices
        const shiftedGrid = grid.map(row => row.map(cell => cell + 1));

        return {
            grid: shiftedGrid,
            palette: paletteResult,
            width: width,
            height: height
        };
    }

    /**
    
     * Wave Interference Pattern (Moire/Liquid)
     * Overlapping sine waves creating rhythmic patterns.
     */
    generateWaveInterference(width, height, colorCount, palette, options = {}) {
        console.log(`Generating Advanced Wave Interference: ${width}x${height}`);

        const numSources = 2 + Math.floor(Math.random() * 2); // 2-3 sources is best for clarity
        const targetColorCount = 8 + Math.floor(Math.random() * 9); // 8-16 colors

        // Randomly select a distance metric
        const randMetric = Math.random();
        const distanceType = randMetric < 0.33 ? 'euclidean' : (randMetric < 0.66 ? 'manhattan' : 'chebyshev');

        // Randomly select wave shape: 'sine' (smooth) or 'triangle' (crystalline/linear)
        const waveType = Math.random() < 0.5 ? 'sine' : 'triangle';

        // Optional coordinate rotation (45 degrees) for architectural variety
        const rotatedGrid = Math.random() < 0.4;

        // Randomly select symmetry mode (Slightly higher weight on Quad for Mandalas)
        const symRand = Math.random();
        const symmetry = symRand < 0.3 ? 'none' : (symRand < 0.5 ? 'horizontal' : (symRand < 0.7 ? 'vertical' : 'quad'));

        console.log(`🌊 Type: ${distanceType.toUpperCase()} | Shape: ${waveType.toUpperCase()} | Symmetry: ${symmetry.toUpperCase()} ${rotatedGrid ? '| ROTATED' : ''}`);

        const freqRange = { min: 0.15, max: 0.4 }; // Slightly lower for cleaner lines

        const sources = [];
        for (let i = 0; i < numSources; i++) {
            sources.push({
                x: Math.random() * width,
                y: Math.random() * height,
                freq: freqRange.min + Math.random() * (freqRange.max - freqRange.min),
                phase: Math.random() * Math.PI * 2,
                amp: 0.7 + Math.random() * 0.3,
                attenuation: 0.03 + Math.random() * 0.04
            });
        }

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                // Apply symmetry mapping
                let sx = x;
                let sy = y;

                if (symmetry === 'horizontal') sx = x < width / 2 ? x : width - 1 - x;
                else if (symmetry === 'vertical') sy = y < height / 2 ? y : height - 1 - y;
                else if (symmetry === 'quad') {
                    sx = x < width / 2 ? x : width - 1 - x;
                    sy = y < height / 2 ? y : height - 1 - y;
                }

                // Apply coordinate rotation if requested (approx 45 degrees)
                if (rotatedGrid) {
                    const rx = (sx - width / 2) * 0.707 - (sy - height / 2) * 0.707;
                    const ry = (sx - width / 2) * 0.707 + (sy - height / 2) * 0.707;
                    sx = rx + width / 2;
                    sy = ry + height / 2;
                }

                let totalVal = 0;
                let totalAmp = 0;

                for (const s of sources) {
                    const dx = Math.abs(sx - s.x);
                    const dy = Math.abs(sy - s.y);

                    let dist;
                    if (distanceType === 'euclidean') dist = Math.sqrt(dx * dx + dy * dy);
                    else if (distanceType === 'manhattan') dist = dx + dy;
                    else dist = Math.max(dx, dy);

                    // Wave form
                    const val = dist * s.freq + s.phase;
                    let wave;
                    if (waveType === 'sine') {
                        wave = Math.sin(val);
                    } else {
                        // Triangle wave: 2 * abs(2 * (x/p - floor(x/p + 1/2))) - 1
                        const p = Math.PI * 2;
                        wave = (4 / p) * (Math.abs(((val - p / 4) % p + p) % p - p / 2) - p / 4);
                    }

                    const fade = 1.0 / (1.0 + dist * s.attenuation);
                    totalVal += wave * s.amp * fade;
                    totalAmp += s.amp * fade;
                }

                const normalized = (totalVal / (totalAmp || 1) + 1) / 2;
                // Map to 1..targetColorCount-1
                const colorIdx = 1 + Math.floor(normalized * (targetColorCount - 1) * 0.999);
                row.push(colorIdx);
            }
            grid.push(row);
        }

        return {
            grid: grid,
            palette: this._buildPalette(targetColorCount, options),
            width: width,
            height: height
        };
    }

    /**
     * Mandala Generator (Radial Symmetry)
     * Creates intricate geometric designs around a central point.
     */
    generateMandala(width, height, colorCount, palette, options = {}) {
        console.log(`Generating Mandala: ${width}x${height}`);

        const centerX = (width - 1) / 2;
        const centerY = (height - 1) / 2;

        const segmentCount = [6, 8, 10, 12, 16][Math.floor(Math.random() * 5)];
        const targetColorCount = 10 + Math.floor(Math.random() * 8);

        const circularMode = Math.random() < 0.35;
        const targetRadius = Math.min(width, height) / 2;

        const layers = [];
        const numLayers = 3 + Math.floor(Math.random() * 3);

        for (let i = 0; i < numLayers; i++) {
            layers.push({
                dist: (i / numLayers) * (circularMode ? targetRadius : Math.max(width, height) / 2.2),
                size: (circularMode ? 3 : 4) + Math.random() * (circularMode ? 6 : 12),
                freq: 0.15 + Math.random() * 0.35,
                type: Math.random() < 0.5 ? 'ring' : 'burst',
                phase: Math.random() * Math.PI * 2
            });
        }

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                const dx = x - centerX;
                const dy = y - centerY;
                const radius = Math.sqrt(dx * dx + dy * dy);

                if (circularMode && radius > targetRadius) {
                    row.push(0);
                    continue;
                }

                let angle = Math.atan2(dy, dx);
                if (angle < 0) angle += Math.PI * 2;

                const segmentAngle = (Math.PI * 2) / segmentCount;
                let localAngle = angle % segmentAngle;

                if (localAngle > segmentAngle / 2) {
                    localAngle = segmentAngle - localAngle;
                }

                const rx = radius * Math.cos(localAngle);
                const ry = radius * Math.sin(localAngle);

                let val = 0;
                for (const layer of layers) {
                    const distToLayer = Math.abs(radius - layer.dist);
                    if (layer.type === 'ring') {
                        if (distToLayer < layer.size) {
                            val += (1 - distToLayer / layer.size) * Math.sin(rx * layer.freq + ry * layer.freq + layer.phase);
                        }
                    } else {
                        if (distToLayer < layer.size * 1.5) {
                            val += Math.sin(localAngle * 12 + radius * layer.freq + layer.phase) * (1 - distToLayer / (layer.size * 1.5));
                        }
                    }
                }

                val += Math.sin(radius * 0.25) * 0.4;
                const normalized = (val + 1) / 2;
                row.push(1 + Math.floor(Math.max(0, Math.min(0.999, normalized)) * (targetColorCount - 1)));
            }
            grid.push(row);
        }

        return {
            grid: grid,
            palette: this._buildPalette(targetColorCount, options),
            width: width,
            height: height
        };
    }
    _applyVoronoi(width, height, numSeeds, colorCount) {
        const rand = Math.random();
        let distanceType = rand < 0.6 ? 'euclidean' : (rand < 0.85 ? 'manhattan' : 'chebyshev');
        const seeds = [];
        const minDist = Math.sqrt((width * height) / numSeeds) * 0.55;

        let attempts = 0;
        while (seeds.length < numSeeds && attempts < 1500) {
            const candidate = {
                x: Math.floor(Math.random() * width),
                y: Math.floor(Math.random() * height),
                colorIdx: seeds.length % colorCount
            };
            let valid = true;
            for (const s of seeds) {
                if (Math.sqrt((candidate.x - s.x) ** 2 + (candidate.y - s.y) ** 2) < minDist) {
                    valid = false;
                    break;
                }
            }
            if (valid) { seeds.push(candidate); attempts = 0; } else { attempts++; }
        }

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                let minDistVal = Infinity;
                let closestColorIdx = 0;
                for (const seed of seeds) {
                    const dx = Math.abs(x - seed.x);
                    const dy = Math.abs(y - seed.y);
                    let dist = distanceType === 'euclidean' ? Math.sqrt(dx * dx + dy * dy) :
                        (distanceType === 'manhattan' ? dx + dy : Math.max(dx, dy));
                    if (dist < minDistVal) { minDistVal = dist; closestColorIdx = seed.colorIdx; }
                }
                row.push(closestColorIdx);
            }
            grid.push(row);
        }
        return { grid, actualSeeds: seeds.length };
    }

    /**
     * Simple Fill Patterns (2-3 colors, effective in small areas)
     */

    generateDots(width, height, options = {}) {
        console.log(`Generating Dots pattern: ${width}x${height}`);

        // Random dot spacing (2-4 pixels apart)
        const spacing = 2 + Math.floor(Math.random() * 3);
        const offset = Math.random() < 0.5; // Random offset for variety

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                const isDot = (x % spacing === (offset ? 1 : 0)) && (y % spacing === (offset ? 1 : 0));
                row.push(isDot ? 1 : 0);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildSimplePalette(2, options), width, height };
    }

    generateStripes(width, height, options = {}) {
        console.log(`Generating Stripes pattern: ${width}x${height}`);

        // Random orientation and spacing
        const horizontal = Math.random() < 0.5;
        const diagonal = Math.random() < 0.3;
        const spacing = 2 + Math.floor(Math.random() * 3); // 2-4 pixels

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                let val;
                if (diagonal) {
                    val = ((x + y) % (spacing * 2)) < spacing ? 1 : 0;
                } else if (horizontal) {
                    val = (y % (spacing * 2)) < spacing ? 1 : 0;
                } else {
                    val = (x % (spacing * 2)) < spacing ? 1 : 0;
                }
                row.push(val);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildSimplePalette(2, options), width, height };
    }

    generateCheckerboard(width, height, options = {}) {
        console.log(`Generating Checkerboard pattern: ${width}x${height}`);

        // Random checker size (1-3 pixels)
        const size = 1 + Math.floor(Math.random() * 3);

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                const checkX = Math.floor(x / size) % 2;
                const checkY = Math.floor(y / size) % 2;
                row.push(checkX === checkY ? 0 : 1);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildSimplePalette(2, options), width, height };
    }

    generateHatch(width, height, options = {}) {
        console.log(`Generating Hatch pattern: ${width}x${height}`);

        // Crosshatch or single direction
        const crosshatch = Math.random() < 0.5;
        const spacing = 2 + Math.floor(Math.random() * 2); // 2-3 pixels apart

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                // Diagonal lines
                const line1 = (x - y) % (spacing * 2) === 0;
                const line2 = (x + y) % (spacing * 2) === 0;

                let val = 0;
                if (crosshatch) {
                    if (line1 && line2) val = 2; // Intersection
                    else if (line1 || line2) val = 1; // Single line
                } else {
                    val = line1 ? 1 : 0;
                }
                row.push(val);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildSimplePalette(crosshatch ? 3 : 2, options), width, height };
    }

    generateGrid(width, height, options = {}) {
        console.log(`Generating Grid pattern: ${width}x${height}`);

        // Random grid spacing (3-5 pixels)
        const spacing = 3 + Math.floor(Math.random() * 3);

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                const isVertical = x % spacing === 0;
                const isHorizontal = y % spacing === 0;
                row.push((isVertical || isHorizontal) ? 1 : 0);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildSimplePalette(2, options), width, height };
    }

    generateWaves(width, height, options = {}) {
        console.log(`Generating Waves pattern: ${width}x${height}`);

        // Small sine waves
        const horizontal = Math.random() < 0.5;
        const frequency = 0.8 + Math.random() * 0.6; // 0.8-1.4
        const amplitude = 1 + Math.floor(Math.random() * 2); // 1-2 pixels

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                let wave;
                if (horizontal) {
                    wave = Math.round(amplitude * Math.sin(x * frequency));
                    row.push(Math.abs(y % 4 - 2 - wave) < 1 ? 1 : 0);
                } else {
                    wave = Math.round(amplitude * Math.sin(y * frequency));
                    row.push(Math.abs(x % 4 - 2 - wave) < 1 ? 1 : 0);
                }
            }
            grid.push(row);
        }

        return { grid, palette: this._buildSimplePalette(2, options), width, height };
    }

    _buildSimplePalette(colorCount, options = {}) {
        const palettePinned = options.palettePinned || false;
        const existingPalette = options.existingPalette || [];

        // Check for pinned palette first
        if (palettePinned && existingPalette.length > 1) {
            // Use sub-selection of existing palette
            const available = [...existingPalette].slice(1);
            const shuffle = available.sort(() => 0.5 - Math.random());
            const selected = shuffle.slice(0, colorCount - 1);

            return [existingPalette[0], ...selected].map((c, i) => ({
                id: `color_${i}`,
                name: c.name,
                hex: c.hex,
                number: i,
                letter: i === 0 ? 'X' : (i === 1 ? '1' : String.fromCharCode(65 + (i - 2))),
                isVisible: true
            }));
        }

        // Simple palette: White background + 1-2 random colors
        const white = MASTER_PALETTE.find(c => c.hex === '#FFFFFF') || { name: 'White', hex: '#FFFFFF' };
        const colorsOnly = [...MASTER_PALETTE].filter(c => c.hex !== MASTER_PALETTE[1].hex && c.hex !== '#FFFFFF');

        // Pick random colors
        const selectedColors = [];
        for (let i = 0; i < colorCount - 1; i++) {
            const randomIdx = Math.floor(Math.random() * colorsOnly.length);
            selectedColors.push(colorsOnly.splice(randomIdx, 1)[0]);
        }

        return [white, ...selectedColors].map((c, i) => ({
            id: `color_${i}`,
            name: c.name,
            hex: c.hex,
            number: i,
            letter: i === 0 ? 'X' : (i === 1 ? '1' : String.fromCharCode(65 + (i - 2))),
            isVisible: true
        }));
    }

    generateBrick(width, height, options = {}) {
        console.log(`Generating Brick pattern: ${width}x${height}`);

        // Brick dimensions (random 3-5 wide, 2-3 tall)
        const brickW = 3 + Math.floor(Math.random() * 3);
        const brickH = 2 + Math.floor(Math.random() * 2);

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            const rowInBrick = y % brickH;
            const isTop = rowInBrick === 0;
            const isBottom = rowInBrick === brickH - 1;

            for (let x = 0; x < width; x++) {
                // Offset every other row for brick pattern
                const offset = Math.floor(y / brickH) % 2 === 0 ? 0 : Math.floor(brickW / 2);
                const xPos = (x + offset) % brickW;

                // Draw mortar lines
                const isMortar = isTop || isBottom || xPos === 0;
                row.push(isMortar ? 1 : 0);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildSimplePalette(2), width, height };
    }

    generateDiagonalGrid(width, height, options = {}) {
        console.log(`Generating Diagonal Grid pattern: ${width}x${height}`);

        // Diamond grid spacing (4-6 pixels)
        const spacing = 4 + Math.floor(Math.random() * 3);

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                // Create diamond/diagonal grid
                const line1 = (x + y) % spacing === 0;
                const line2 = (x - y + height) % spacing === 0;
                row.push((line1 || line2) ? 1 : 0);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildSimplePalette(2), width, height };
    }

    generateZigzag(width, height, options = {}) {
        console.log(`Generating Zigzag pattern: ${width}x${height}`);

        // Zigzag parameters
        const horizontal = Math.random() < 0.5;
        const amplitude = 2 + Math.floor(Math.random() * 2); // 2-3 pixels
        const wavelength = 4 + Math.floor(Math.random() * 3); // 4-6 pixels

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                let val;
                if (horizontal) {
                    const zigzag = Math.floor(Math.abs((x % (wavelength * 2)) - wavelength) / wavelength * amplitude);
                    val = (y % (amplitude * 2 + 1)) === zigzag ? 1 : 0;
                } else {
                    const zigzag = Math.floor(Math.abs((y % (wavelength * 2)) - wavelength) / wavelength * amplitude);
                    val = (x % (amplitude * 2 + 1)) === zigzag ? 1 : 0;
                }
                row.push(val);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildSimplePalette(2), width, height };
    }

    generatePolka(width, height, options = {}) {
        console.log(`Generating Polka Dots pattern: ${width}x${height}`);

        // Larger dots with random placement
        const spacing = 5 + Math.floor(Math.random() * 4); // 5-8 pixels
        const dotSize = 1 + Math.floor(Math.random() * 2); // 1-2 pixel radius

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            const rowIndex = Math.floor(y / spacing);
            const isEvenRow = rowIndex % 2 === 0;

            for (let x = 0; x < width; x++) {
                // Stagger every other row by half spacing (hexagonal arrangement)
                const xOffset = isEvenRow ? 0 : Math.floor(spacing / 2);

                // Center of dots
                const centerX = Math.floor((x + xOffset) / spacing) * spacing + (isEvenRow ? 0 : Math.floor(spacing / 2));
                const centerY = Math.floor(y / spacing) * spacing;

                // Distance from center
                const dx = Math.abs(x - centerX);
                const dy = Math.abs(y - centerY);
                const dist = Math.sqrt(dx * dx + dy * dy);

                row.push(dist <= dotSize ? 1 : 0);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildSimplePalette(2), width, height };
    }

    generateCross(width, height, options = {}) {
        console.log(`Generating Cross/Plus pattern: ${width}x${height}`);

        // Cross/plus spacing (4-6 pixels)
        const spacing = 4 + Math.floor(Math.random() * 3);
        const crossSize = 1; // 1 pixel thick

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                const inGridX = x % spacing < crossSize || x % spacing >= spacing - crossSize;
                const inGridY = y % spacing < crossSize || y % spacing >= spacing - crossSize;
                const centerX = x % spacing === Math.floor(spacing / 2);
                const centerY = y % spacing === Math.floor(spacing / 2);

                // Draw cross/plus at grid intersections
                row.push((centerX && inGridY) || (centerY && inGridX) ? 1 : 0);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildSimplePalette(2), width, height };
    }


    // ========== COMPLEX PATTERN GENERATORS ==========

    generateSpiral(width, height, colorCount, palette, options = {}) {
        console.log(`Generating Spiral pattern: ${width}x${height}`);

        const centerX = width / 2;
        const centerY = height / 2;
        const maxDist = Math.sqrt(centerX * centerX + centerY * centerY);

        // Random spiral parameters
        const spiralTightness = 0.05 + Math.random() * 0.1; // 0.05-0.15
        const armCount = 1 + Math.floor(Math.random() * 3); // 1-3 arms
        const targetColorCount = 5 + Math.floor(Math.random() * 4); // 5-8 colors

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                const dx = x - centerX;
                const dy = y - centerY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const angle = Math.atan2(dy, dx);

                // Logarithmic spiral: r = a * e^(b*θ)
                const spiralAngle = angle + dist * spiralTightness;
                const colorIndex = Math.floor((spiralAngle * armCount / (Math.PI * 2) + targetColorCount * 10) % targetColorCount);

                row.push(colorIndex);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildPalette(targetColorCount, options), width, height };
    }

    generateConcentric(width, height, colorCount, palette, options = {}) {
        console.log(`Generating Concentric pattern: ${width}x${height}`);

        const centerX = width / 2 + (Math.random() - 0.5) * width * 0.2; // Slight offset
        const centerY = height / 2 + (Math.random() - 0.5) * height * 0.2;

        // Ring parameters
        const ringWidth = 2 + Math.floor(Math.random() * 4); // 2-5 pixels
        const targetColorCount = 6 + Math.floor(Math.random() * 6); // 6-11 colors
        const waveAmplitude = Math.random() < 0.5 ? 0 : 2 + Math.random() * 3; // 0 or 2-5
        const waveFrequency = 0.1 + Math.random() * 0.2;

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                const dx = x - centerX;
                const dy = y - centerY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const angle = Math.atan2(dy, dx);

                // Add wave distortion
                const wave = Math.sin(angle * 5) * waveAmplitude;
                const adjustedDist = dist + wave;

                const ring = Math.floor(adjustedDist / ringWidth) % targetColorCount;
                row.push(ring);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildPalette(targetColorCount, options), width, height };
    }

    generateFractal(width, height, colorCount, palette, options = {}) {
        console.log(`Generating Fractal pattern: ${width}x${height}`);

        // Sierpinski triangle-inspired fractal
        const iterations = 4 + Math.floor(Math.random() * 3); // 4-6 iterations
        const targetColorCount = 6 + Math.floor(Math.random() * 4); // 6-9 colors

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                let value = 0;
                let scale = 1;

                // Layer multiple fractal octaves
                for (let i = 0; i < iterations; i++) {
                    const fx = Math.floor(x / scale) % 3;
                    const fy = Math.floor(y / scale) % 3;

                    // Sierpinski-like pattern
                    if ((fx + fy) % 2 === 0) {
                        value += Math.pow(2, i);
                    }

                    scale *= 2;
                }

                const colorIndex = value % targetColorCount;
                row.push(colorIndex);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildPalette(targetColorCount, options), width, height };
    }

    generatePerlin(width, height, colorCount, palette, options = {}) {
        console.log(`Generating Perlin-style pattern: ${width}x${height}`);

        // More detailed noise with smaller features
        const targetColorCount = 10 + Math.floor(Math.random() * 8); // 10-17 colors for finer gradations

        // Higher frequencies for smaller blobs
        const scale1 = 0.08 + Math.random() * 0.06; // 0.08-0.14 (was 0.02-0.05)
        const scale2 = 0.15 + Math.random() * 0.1;  // 0.15-0.25 (was 0.05-0.1)
        const scale3 = 0.25 + Math.random() * 0.15; // 0.25-0.4 (was 0.1-0.2)
        const scale4 = 0.4 + Math.random() * 0.2;   // 0.4-0.6 (new high frequency layer)

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                // Layer multiple frequency noise with more octaves
                const noise1 = Math.sin(x * scale1) * Math.cos(y * scale1);
                const noise2 = Math.sin(x * scale2 + 100) * Math.cos(y * scale2 + 100);
                const noise3 = Math.sin(x * scale3 + 200) * Math.cos(y * scale3 + 200);
                const noise4 = Math.sin(x * scale4 + 300) * Math.cos(y * scale4 + 300);

                // Combine octaves - added 4th layer to break up blobs
                const combined = noise1 * 0.4 + noise2 * 0.3 + noise3 * 0.2 + noise4 * 0.1;

                // Map to color index
                const normalized = (combined + 1) / 2; // 0-1
                const colorIndex = Math.floor(normalized * targetColorCount) % targetColorCount;

                row.push(colorIndex);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildPalette(targetColorCount, options), width, height };
    }

    generateTessellation(width, height, colorCount, palette, options = {}) {
        console.log(`Generating Tessellation pattern: ${width}x${height}`);

        // Islamic/geometric tile pattern
        const tileSize = 6 + Math.floor(Math.random() * 6); // 6-11 pixels
        const targetColorCount = 6 + Math.floor(Math.random() * 4); // 6-9 colors
        const symmetry = 4 + Math.floor(Math.random() * 5); // 4-8 fold symmetry

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                // Local coordinates within tile
                const localX = x % tileSize;
                const localY = y % tileSize;
                const tileX = Math.floor(x / tileSize);
                const tileY = Math.floor(y / tileSize);

                // Create symmetric pattern within tile
                const centerX = tileSize / 2;
                const centerY = tileSize / 2;
                const dx = localX - centerX;
                const dy = localY - centerY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const angle = Math.atan2(dy, dx);

                // Rotational symmetry
                const symmetricAngle = Math.floor((angle + Math.PI) / (Math.PI * 2 / symmetry));

                // Combine distance and angle for pattern
                const colorIndex = (Math.floor(dist) + symmetricAngle) % targetColorCount;
                row.push(colorIndex);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildPalette(targetColorCount, options), width, height };
    }

    // ========== VINTAGE 1930s-1940s PATTERNS ==========

    generateArtDecoSunburst(width, height, colorCount, palette, options = {}) {
        console.log(`Generating Art Deco Sunburst pattern: ${width}x${height}`);

        const centerX = width / 2 + (Math.random() - 0.5) * width * 0.3;
        const centerY = height / 2 + (Math.random() - 0.5) * height * 0.3;

        // Vintage Art Deco palette (golds, browns, creams, teals)
        const targetColorCount = 4 + Math.floor(Math.random() * 3); // 4-6 colors
        const rayCount = 12 + Math.floor(Math.random() * 13); // 12-24 rays
        const hasAlternating = Math.random() < 0.7; // 70% chance of alternating colors

        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                const dx = x - centerX;
                const dy = y - centerY;
                const angle = Math.atan2(dy, dx);
                const dist = Math.sqrt(dx * dx + dy * dy);

                // Determine ray number
                const rayIndex = Math.floor((angle + Math.PI) / (Math.PI * 2) * rayCount);

                // Combine ray with distance rings for depth
                const ring = Math.floor(dist / 3) % 2;
                const colorIndex = hasAlternating
                    ? (rayIndex % 2 + ring) % targetColorCount
                    : (rayIndex + ring) % targetColorCount;

                row.push(colorIndex);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildVintagePalette(targetColorCount, options), width, height };
    }

    generateRadioWaves(width, height, colorCount, palette, options = {}) {
        console.log(`Generating Radio Waves pattern: ${width}x${height}`);

        const sources = [];
        const sourceCount = 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < sourceCount; i++) {
            sources.push({
                x: Math.random() * width,
                y: Math.random() * height,
                freq: 0.1 + Math.random() * 0.1
            });
        }

        const targetColorCount = 5 + Math.floor(Math.random() * 3);
        const grid = [];
        for (let y = 0; y < height; y++) {
            const row = [];
            for (let x = 0; x < width; x++) {
                let combined = 0;
                sources.forEach(source => {
                    const dx = x - source.x;
                    const dy = y - source.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    combined += Math.sin(dist * source.freq);
                });
                const normalized = (combined / sourceCount + 1) / 2;
                const colorIndex = Math.floor(normalized * targetColorCount) % targetColorCount;
                row.push(colorIndex);
            }
            grid.push(row);
        }

        return { grid, palette: this._buildVintagePalette(targetColorCount, options), width, height };
    }

    _buildVintagePalette(targetColorCount, options = {}) {
        const palettePinned = options.palettePinned || false;
        const existingPalette = options.existingPalette || [];

        if (palettePinned && existingPalette.length > 1) {
            return this._buildPalette(targetColorCount, options);
        }

        // Authentic 1930s-1940s color palette: muted earth tones, creams, teals, burgundy
        const vintageColors = MASTER_PALETTE.filter(c => {
            const hex = c.hex.toLowerCase();
            return hex !== '#ffffff' && hex !== '#000000' &&
                !hex.includes('ff00') && !hex.includes('00ff'); // Exclude pure bright colors
        });

        // Shuffle and select
        const shuffled = [...vintageColors].sort(() => 0.5 - Math.random());
        const selectedColors = shuffled.slice(0, targetColorCount - 1);

        // Always include cream/white as background
        const white = MASTER_PALETTE.find(c => c.hex === '#FFFFFF') || { name: 'White', hex: '#FFFFFF' };

        return [white, ...selectedColors].map((c, i) => ({
            id: `color_${i}`,
            name: c.name,
            hex: c.hex,
            number: i,
            letter: i === 0 ? 'X' : (i === 1 ? '1' : String.fromCharCode(65 + (i - 2))),
            isVisible: true
        }));
    }
}
