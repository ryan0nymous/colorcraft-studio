/**
 * NonogramSVGRasterizer
 * Converts SVG sources to nonogram grids via OffscreenCanvas rasterization.
 * Supports binary (B&W) and color (palette-mapped) output modes.
 */
export class NonogramSVGRasterizer {

    /**
     * Rasterize an SVG to a nonogram grid.
     * @param {string} svgSource - SVG markup string or URL
     * @param {number} cols - Target column count
     * @param {number} rows - Target row count
     * @param {Object} options
     * @param {'binary'|'color'} options.mode - Output mode
     * @param {Array}  options.palette - Palette for color mode [{hex:'#rrggbb',...}]
     * @param {number} options.threshold - Alpha threshold 0-255 (default 80)
     * @param {boolean} options.invert - Invert binary output (dark bg → filled)
     * @returns {Promise<{grid: number[][], quality: Object}>}
     */
    static async rasterize(svgSource, cols, rows, options = {}) {
        const { mode = 'binary', palette = null, threshold = 80, invert = false } = options;

        const img = await this._loadSVG(svgSource, cols, rows);

        const canvas = new OffscreenCanvas(cols, rows);
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false; // preserve pixel art edges

        ctx.drawImage(img, 0, 0, cols, rows);

        const imageData = ctx.getImageData(0, 0, cols, rows);
        const pixels = imageData.data;

        const grid = Array.from({ length: rows }, () => Array(cols).fill(0));

        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const i = (y * cols + x) * 4;
                const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], a = pixels[i + 3];

                if (mode === 'binary') {
                    // Treat transparent pixels as white (empty)
                    const effectiveAlpha = a;
                    if (effectiveAlpha < threshold) {
                        grid[y][x] = invert ? 1 : 0;
                        continue;
                    }
                    // Luminance check: dark pixels → filled
                    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                    const isFilled = lum < 200;
                    grid[y][x] = invert ? (isFilled ? 0 : 1) : (isFilled ? 1 : 0);

                } else if (mode === 'color' && palette && palette.length > 0) {
                    if (a < threshold) {
                        grid[y][x] = 0; // transparent = background (index 0)
                        continue;
                    }
                    // Map to nearest palette color
                    grid[y][x] = this._nearestPaletteIndex(r, g, b, palette);
                }
            }
        }

        const quality = this.analyzeQuality(grid, cols, rows);
        return { grid, quality };
    }

    /**
     * Load an SVG as an HTMLImageElement, sized to exact pixel dimensions.
     * Handles both inline SVG strings and URLs.
     * @private
     */
    static _loadSVG(svgSource, width, height) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';

            img.onload = () => resolve(img);
            img.onerror = (e) => reject(new Error(`Failed to load SVG: ${e}`));

            if (typeof svgSource === 'string' && svgSource.trimStart().startsWith('<')) {
                // Inline SVG markup: inject width/height dimensions
                const sized = this._injectDimensions(svgSource, width, height);
                // Use data URI to avoid Blob URL lifecycle issues and memory leaks
                const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`;
                img.src = dataUri;
            } else {
                // URL — may be Iconify CDN, local /public/, or data URI
                img.src = svgSource;
            }
        });
    }

    /**
     * Ensure an SVG string has explicit width/height.
     * @private
     */
    static _injectDimensions(svgStr, width, height) {
        // Only modify the root <svg> tag attributes to avoid breaking internal shapes
        return svgStr.replace(/<svg([^>]*)>/i, (match, attrs) => {
            let s = attrs
                .replace(/\bwidth="[^"]*"/i, '')
                .replace(/\bheight="[^"]*"/i, '');
            return `<svg width="${width}" height="${height}" ${s}>`;
        });
    }

    /**
     * Find the nearest palette index to an RGB color using squared Euclidean distance.
     * Index 0 is reserved for "empty/background".
     * @private
     */
    static _nearestPaletteIndex(r, g, b, palette) {
        let nearest = 1; // Grid is 1-indexed
        let minDist = Infinity;

        palette.forEach((color, idx) => {
            const hex = (color.hex || '#000000').replace('#', '');
            const pr = parseInt(hex.slice(0, 2), 16) || 0;
            const pg = parseInt(hex.slice(2, 4), 16) || 0;
            const pb = parseInt(hex.slice(4, 6), 16) || 0;

            const dist = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
            if (dist < minDist) {
                minDist = dist;
                nearest = idx + 1; // Map to 1-based grid data
            }
        });

        return nearest;
    }

    /**
     * Analyze how well the rasterized grid represents the design.
     * Returns a quality score (0–1) and recommendation.
     */
    static analyzeQuality(grid, cols, rows) {
        if (!grid || grid.length === 0) {
            return { fillRatio: 0, colorRegions: 0, qualityScore: 0, recommendation: 'empty' };
        }

        const flat = grid.flat();
        const total = flat.length;
        const filled = flat.filter(v => v > 0).length;
        const fillRatio = filled / total;

        const colorIndices = new Set(flat.filter(v => v > 0));
        const colorRegions = colorIndices.size;

        // Quality scoring: 50% fill = best for puzzles; very sparse/dense is worse
        let qualityScore;
        if (fillRatio < 0.03 || fillRatio > 0.97) {
            qualityScore = 0.1; // nearly empty or fully solid
        } else if (fillRatio < 0.08 || fillRatio > 0.90) {
            qualityScore = 0.3;
        } else if (fillRatio < 0.15 || fillRatio > 0.80) {
            qualityScore = 0.6;
        } else {
            qualityScore = 0.9 + (1 - Math.abs(fillRatio - 0.5) * 2) * 0.1;
        }

        let recommendation;
        if (qualityScore < 0.3) recommendation = 'too_small'; // design lost at this resolution
        else if (qualityScore < 0.6) recommendation = 'marginal';
        else if (qualityScore < 0.8) recommendation = 'acceptable';
        else recommendation = 'good';

        // Minimum recommended grid size estimate based on color regions
        const minGridSize = colorRegions > 4 ? 20 : colorRegions > 2 ? 15 : 10;

        return { fillRatio, colorRegions, qualityScore, recommendation, minGridSize };
    }

    /**
     * Build an Iconify CDN URL for a given icon ID.
     * Format: "collection:icon-name" → https://api.iconify.design/collection/icon-name.svg
     * @param {string} iconifyId - e.g. "game-icons:sword" or "noto:pizza"
     * @param {Object} opts - { color, width, height }
     */
    static iconifyUrl(iconifyId, opts = {}) {
        const [collection, ...rest] = iconifyId.split(':');
        const name = rest.join(':');
        const params = new URLSearchParams();
        if (opts.color) params.set('color', opts.color);
        if (opts.width) params.set('width', String(opts.width));
        if (opts.height) params.set('height', String(opts.height));
        const query = params.toString();
        return `https://api.iconify.design/${collection}/${name}.svg${query ? '?' + query : ''}`;
    }
}
