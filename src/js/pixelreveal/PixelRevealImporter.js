import { hexToRgb } from '../models/PixelRevealProject.js';

/**
 * PixelRevealImporter — converts images and existing library designs
 * (nonograms / pixel projects) into shade-level grids.
 */
export class PixelRevealImporter {
    /**
     * Load an image File/Blob into an ImageBitmap-ish (HTMLImageElement).
     */
    static loadImageFile(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
            img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
            img.src = url;
        });
    }

    /**
     * Extract a design name from a filename, matching the nonogram editor's
     * convention: «name», <<name>>, or the bare filename without extension.
     */
    static nameFromFile(file) {
        if (!(file instanceof File) || !file.name) return '';
        const fileName = file.name;
        const guillemetMatch = fileName.match(/«(.*?)»/);
        const chevronMatch = fileName.match(/<<(.*?)>>/);
        if (guillemetMatch) return guillemetMatch[1];
        if (chevronMatch) return chevronMatch[1];
        const dotIndex = fileName.lastIndexOf('.');
        return dotIndex !== -1 ? fileName.substring(0, dotIndex) : fileName;
    }

    /**
     * Detect the nonogram clue-stack area and return the crop rect for the
     * puzzle grid only.
     *
     * Color nonogram images have a solid blank square in the top-left corner
     * (the intersection of row and column clue headers). We detect it by
     * scanning the top edge rightward and the left edge downward until we
     * hit a colour that differs significantly from that blank square.
     *
     * Returns { x, y, w, h } for the grid-only region, or null if no
     * recognisable clue area is found (safe to fall back to cropToContent).
     */
    static detectNonogramGridArea(img) {
        const W = img.naturalWidth || img.width;
        const H = img.naturalHeight || img.height;

        const oc = document.createElement('canvas');
        oc.width = W; oc.height = H;
        const ctx = oc.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, W, H).data;

        const px = (x, y) => {
            const i = (y * W + x) * 4;
            return [data[i], data[i + 1], data[i + 2]];
        };
        const diff = ([r1, g1, b1], [r2, g2, b2]) =>
            Math.max(Math.abs(r1 - r2), Math.abs(g1 - g2), Math.abs(b1 - b2));

        // Sample the blank corner colour several pixels in from the corner to
        // avoid any thin border artefacts.
        const blank = px(6, 6);
        const THRESH = 28;

        // Find clueX: scan rightward along the top edge (y=6).
        // The moment the colour differs from blank we've left the empty corner.
        let clueX = 0;
        for (let x = 7; x < Math.round(W * 0.85); x++) {
            if (diff(px(x, 6), blank) > THRESH) { clueX = x; break; }
        }

        // Find clueY: scan downward along the left edge (x=6).
        let clueY = 0;
        for (let y = 7; y < Math.round(H * 0.85); y++) {
            if (diff(px(6, y), blank) > THRESH) { clueY = y; break; }
        }

        // Require both dimensions to be at least 5 % of the image — a smaller
        // "corner" almost certainly means no clue area (regular photo, etc.).
        if (clueX < W * 0.05 || clueY < H * 0.05) return null;

        return { x: clueX, y: clueY, w: W - clueX, h: H - clueY };
    }

    /**
     * Crop an image to the bounding box of its non-background content
     * (background = the lightest pixel, like the nonogram PNG importer).
     * Returns a canvas, or the original image if no crop is needed.
     */
    static cropToContent(img) {
        const w = img.width, h = img.height;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const pixels = ctx.getImageData(0, 0, w, h).data;

        // Find lightest pixel = background colour
        let bgR = 255, bgG = 255, bgB = 255, maxL = -1;
        for (let i = 0; i < pixels.length; i += 4) {
            const l = pixels[i] + pixels[i + 1] + pixels[i + 2];
            if (l > maxL) {
                maxL = l; bgR = pixels[i]; bgG = pixels[i + 1]; bgB = pixels[i + 2];
                if (maxL === 765) break;
            }
        }

        // Column/row content density
        const xSums = new Int32Array(w);
        const ySums = new Int32Array(h);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const idx = (y * w + x) * 4;
                const dist = Math.sqrt((bgR - pixels[idx]) ** 2 + (bgG - pixels[idx + 1]) ** 2 + (bgB - pixels[idx + 2]) ** 2);
                if (pixels[idx + 3] > 128 && dist > 30) { xSums[x]++; ySums[y]++; }
            }
        }
        const thX = h * 0.02, thY = w * 0.02;
        let boxL = 0; while (boxL < w && xSums[boxL] < thX) boxL++;
        let boxR = w - 1; while (boxR >= 0 && xSums[boxR] < thX) boxR--;
        let boxT = 0; while (boxT < h && ySums[boxT] < thY) boxT++;
        let boxB = h - 1; while (boxB >= 0 && ySums[boxB] < thY) boxB--;
        if (boxL >= boxR || boxT >= boxB) return canvas;

        const cw = boxR - boxL + 1, ch = boxB - boxT + 1;
        const out = document.createElement('canvas');
        out.width = cw;
        out.height = ch;
        out.getContext('2d').drawImage(canvas, boxL, boxT, cw, ch, 0, 0, cw, ch);
        return out;
    }

    /**
     * Trim rows/columns from all four edges where the mean pixel is nearly white
     * (avg R, G, B all > 235). Thin grid border lines alone won't save a row;
     * only rows with actual colored cells are kept.
     */
    static trimNearlyWhiteEdges(canvas) {
        const w = canvas.width, h = canvas.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const d = ctx.getImageData(0, 0, w, h).data;

        const rowMeanIsLight = (y) => {
            let rSum = 0, gSum = 0, bSum = 0;
            for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4;
                rSum += d[i]; gSum += d[i + 1]; bSum += d[i + 2];
            }
            return (rSum / w > 235) && (gSum / w > 235) && (bSum / w > 235);
        };
        const colMeanIsLight = (x) => {
            let rSum = 0, gSum = 0, bSum = 0;
            for (let y = 0; y < h; y++) {
                const i = (y * w + x) * 4;
                rSum += d[i]; gSum += d[i + 1]; bSum += d[i + 2];
            }
            return (rSum / h > 235) && (gSum / h > 235) && (bSum / h > 235);
        };

        let t = 0, b = h, l = 0, r = w;
        while (t < b && rowMeanIsLight(t)) t++;
        while (b > t && rowMeanIsLight(b - 1)) b--;
        while (l < r && colMeanIsLight(l)) l++;
        while (r > l && colMeanIsLight(r - 1)) r--;

        if (t === 0 && b === h && l === 0 && r === w) return canvas;
        const cw = r - l, ch = b - t;
        const out = document.createElement('canvas');
        out.width = cw; out.height = ch;
        out.getContext('2d').drawImage(canvas, l, t, cw, ch, 0, 0, cw, ch);
        return out;
    }

    /**
     * Full drop/paste pipeline (mirrors the nonogram editor):
     * filename → project name, auto-crop to content, sample into the current
     * grid size and quantize into shade levels. Mutates the project.
     */
    static async parseImageFileIntoProject(file, project, opts = {}) {
        const designName = this.nameFromFile(file);
        if (designName) {
            project.name = designName;
            project.collectionId = null;
            project.id = project.generateId();
        }

        const img = await this.loadImageFile(file);
        let source;
        if (opts.crop === false) {
            source = img;
        } else {
            // Try to strip nonogram clue stacks (blank corner in top-left).
            // Falls back to generic content-crop if no clue area is detected.
            const gridArea = this.detectNonogramGridArea(img);
            if (gridArea) {
                const gc = document.createElement('canvas');
                gc.width = gridArea.w; gc.height = gridArea.h;
                gc.getContext('2d').drawImage(img, gridArea.x, gridArea.y, gridArea.w, gridArea.h, 0, 0, gridArea.w, gridArea.h);
                // Trim nearly-white edges (e.g. blank bottom row with only thin grid lines)
                source = this.trimNearlyWhiteEdges(gc);
            } else {
                source = this.cropToContent(img);
            }
        }
        // Store a compact copy of the cropped source so fit can be changed later
        // without the original file.  Cap at 400 px on the long side; PNG works
        // well for flat-colour nonogram grids.
        project.importSource = this._encodeSource(source);
        project.importFit    = opts.fit || 'contain';
        project.cropAnchorX  = opts.anchorX ?? 0.5;
        project.cropAnchorY  = opts.anchorY ?? 0.5;

        const { cols, rows } = project.getGridDimensions();
        const sampled = this.sampleImage(source, cols, rows, project.importFit, project.cropAnchorX, project.cropAnchorY);

        if (project.mode === 'duo' && !opts.forceMono) {
            project.gridData = this.quantize(sampled, project, opts);
        } else {
            // Mono: store raw luminance before post-processing so settings can be
            // re-applied later (different gamma / white-cut) without the original file.
            const rawLuma = this.computeRawLuma(sampled, !!opts.invert);
            project.importLuma = Array.from(rawLuma);
            project.gridData = this.applyProcessingAndQuantize(rawLuma, project, opts);
        }

        project.updatedAt = new Date().toISOString();
        return img;
    }

    /** Encode a source image/canvas as a compact PNG data URL (≤400 px long side). */
    static _encodeSource(source) {
        try {
            const sw = source.naturalWidth || source.width;
            const sh = source.naturalHeight || source.height;
            const MAX = 400;
            const scale = Math.min(1, MAX / Math.max(sw, sh));
            const oc = document.createElement('canvas');
            oc.width  = Math.round(sw * scale);
            oc.height = Math.round(sh * scale);
            oc.getContext('2d').drawImage(source, 0, 0, oc.width, oc.height);
            return oc.toDataURL('image/png');
        } catch { return null; }
    }

    /**
     * Re-apply full pipeline (including fit) from the stored compact source image.
     * Supports all opts: fit, invert, autoContrast, whiteCutoff, gamma.
     * Updates importLuma so subsequent cheap reapplyFromLuma calls reflect the new fit.
     * Returns a Promise<boolean>.
     */
    static async reapplyFromSource(project, opts = {}) {
        if (!project.importSource) return false;
        const img = await new Promise((resolve, reject) => {
            const i = new Image();
            i.onload  = () => resolve(i);
            i.onerror = reject;
            i.src = project.importSource;
        });
        const { cols, rows } = project.getGridDimensions();
        const ax  = opts.anchorX ?? project.cropAnchorX ?? 0.5;
        const ay  = opts.anchorY ?? project.cropAnchorY ?? 0.5;
        const fit = opts.fit     ?? project.importFit   ?? 'contain';
        const sampled  = this.sampleImage(img, cols, rows, fit, ax, ay);
        const rawLuma  = this.computeRawLuma(sampled, !!opts.invert);
        project.importLuma  = Array.from(rawLuma);
        project.importFit   = fit;
        project.cropAnchorX = ax;
        project.cropAnchorY = ay;
        project.gridData    = this.applyProcessingAndQuantize(rawLuma, project, opts);
        project.updatedAt  = new Date().toISOString();
        return true;
    }

    /**
     * Sample an image into a cols×rows grid of average RGB cells.
     * fit: 'contain' (letterbox to white) | 'cover' (crop)
     */
    /**
     * Area-average sample: for each output cell, compute the true average of all
     * source pixels that fall inside that cell's footprint. Much more accurate
     * than bicubic scaling at the small grid sizes used here (44×60 etc.).
     * Works with HTMLImageElement and HTMLCanvasElement.
     * fit: 'contain' (letterbox to white) | 'cover' (crop)
     * anchorX/anchorY: 0=left/top, 0.5=centre, 1=right/bottom (cover mode only)
     */
    static sampleImage(img, cols, rows, fit = 'contain', anchorX = 0.5, anchorY = 0.5) {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;

        // Render source at native resolution so we read exact pixel values
        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = srcW;
        srcCanvas.height = srcH;
        const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
        srcCtx.drawImage(img, 0, 0);
        const pixels = srcCtx.getImageData(0, 0, srcW, srcH).data;

        const scale = fit === 'cover'
            ? Math.max(cols / srcW, rows / srcH)
            : Math.min(cols / srcW, rows / srcH);
        const dw = srcW * scale, dh = srcH * scale;
        // For cover, anchor controls which part of the overflow gets cropped.
        // For contain, anchor shifts the image within the letterbox padding.
        const offsetX = (cols - dw) * anchorX;
        const offsetY = (rows - dh) * anchorY;

        const result = new ImageData(cols, rows);

        for (let cy = 0; cy < rows; cy++) {
            for (let cx = 0; cx < cols; cx++) {
                const sx0 = (cx - offsetX) / scale;
                const sy0 = (cy - offsetY) / scale;
                const sx1 = (cx + 1 - offsetX) / scale;
                const sy1 = (cy + 1 - offsetY) / scale;

                const isx0 = Math.max(0, Math.floor(sx0));
                const isy0 = Math.max(0, Math.floor(sy0));
                const isx1 = Math.min(srcW, Math.ceil(sx1));
                const isy1 = Math.min(srcH, Math.ceil(sy1));

                const oi = (cy * cols + cx) * 4;
                if (isx1 <= isx0 || isy1 <= isy0) {
                    // Letterbox / outside image → white
                    result.data[oi] = result.data[oi + 1] = result.data[oi + 2] = 255;
                    result.data[oi + 3] = 255;
                    continue;
                }

                let sumR = 0, sumG = 0, sumB = 0, sumA = 0, count = 0;
                for (let py = isy0; py < isy1; py++) {
                    for (let px = isx0; px < isx1; px++) {
                        const si = (py * srcW + px) * 4;
                        sumR += pixels[si];
                        sumG += pixels[si + 1];
                        sumB += pixels[si + 2];
                        sumA += pixels[si + 3];
                        count++;
                    }
                }
                result.data[oi] = sumR / count;
                result.data[oi + 1] = sumG / count;
                result.data[oi + 2] = sumB / count;
                result.data[oi + 3] = sumA / count;
            }
        }
        return result;
    }

    /**
     * Quantize sampled image data into level indices 0..N.
     * opts: { mode, invert, dither, autoContrast, whiteCutoff, gamma }
     *   autoContrast  — stretch tonal range to use all shade levels (default true)
     *   whiteCutoff   — darkness values below this snap to empty (default 0.06)
     *   gamma         — tonal curve power (>1 lifts shadows; default 1.2 for photos)
     * - mono: luminance buckets; Floyd–Steinberg dithering optional.
     * - duo: nearest level colour by RGB distance.
     */
    static quantize(imageData, project, opts = {}) {
        const { width: cols, height: rows, data } = imageData;
        const n = project.levels.length - 1; // shade levels
        const invert = !!opts.invert;
        const grid = Array.from({ length: rows }, () => Array(cols).fill(0));

        if (project.mode === 'duo' && !opts.forceMono) {
            const palette = project.levels.map(l => hexToRgb(l.hex));
            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) {
                    const i = (y * cols + x) * 4;
                    let r = data[i], g = data[i + 1], b = data[i + 2];
                    const a = data[i + 3] / 255;
                    // composite on white
                    r = r * a + 255 * (1 - a);
                    g = g * a + 255 * (1 - a);
                    b = b * a + 255 * (1 - a);
                    if (invert) { r = 255 - r; g = 255 - g; b = 255 - b; }

                    let best = 0, bestD = Infinity;
                    for (let p = 0; p < palette.length; p++) {
                        const dr = r - palette[p].r, dg = g - palette[p].g, db = b - palette[p].b;
                        const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
                        if (d < bestD) { bestD = d; best = p; }
                    }
                    grid[y][x] = best;
                }
            }
            return grid;
        }

        // Monochrome: darkness 0..1 → level 0..n
        const dark = new Float32Array(rows * cols);
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const i = (y * cols + x) * 4;
                const a = data[i + 3] / 255;
                const lum = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) * a + 255 * (1 - a);
                let d = 1 - lum / 255;
                if (invert) d = 1 - d;
                dark[y * cols + x] = d;
            }
        }

        // ── Post-processing pipeline ──────────────────────────────────────

        // 1. White cutoff: snap near-white cells to empty before stretching
        const whiteCut = opts.whiteCutoff !== undefined ? opts.whiteCutoff : 0.06;
        if (whiteCut > 0) {
            for (let i = 0; i < dark.length; i++) {
                if (dark[i] < whiteCut) dark[i] = 0;
            }
        }

        // 2. Auto-contrast: stretch the non-empty range to fill 0–1 so all
        //    shade levels get used regardless of the image's raw tonal range.
        if (opts.autoContrast !== false) {
            let minD = Infinity, maxD = -Infinity;
            for (const d of dark) {
                if (d > 0) { minD = Math.min(minD, d); maxD = Math.max(maxD, d); }
            }
            if (minD < Infinity && maxD > minD + 0.01) {
                const range = maxD - minD;
                for (let i = 0; i < dark.length; i++) {
                    if (dark[i] > 0) {
                        dark[i] = Math.max(0, Math.min(1, (dark[i] - minD) / range));
                    }
                }
            }
        }

        // 3. Gamma: reshape the tonal curve.  gamma > 1 lifts shadows (good for
        //    photos), gamma < 1 compresses them (makes output darker overall).
        const gamma = opts.gamma !== undefined ? opts.gamma : 1.2;
        if (gamma !== 1) {
            for (let i = 0; i < dark.length; i++) {
                if (dark[i] > 0) dark[i] = Math.pow(dark[i], 1 / gamma);
            }
        }

        // ─────────────────────────────────────────────────────────────────

        if (opts.dither) {
            // Floyd–Steinberg on the darkness channel
            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) {
                    const idx = y * cols + x;
                    const old = dark[idx];
                    const level = Math.max(0, Math.min(n, Math.round(old * n)));
                    grid[y][x] = level;
                    const err = old - level / n;
                    if (x + 1 < cols) dark[idx + 1] += err * 7 / 16;
                    if (y + 1 < rows) {
                        if (x > 0) dark[idx + cols - 1] += err * 3 / 16;
                        dark[idx + cols] += err * 5 / 16;
                        if (x + 1 < cols) dark[idx + cols + 1] += err * 1 / 16;
                    }
                }
            }
        } else {
            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) {
                    grid[y][x] = Math.max(0, Math.min(n, Math.round(dark[y * cols + x] * n)));
                }
            }
        }
        return grid;
    }

    /** Extract raw per-cell luminance from sampled ImageData, before any post-processing. */
    static computeRawLuma(imageData, invert = false) {
        const { width: cols, height: rows, data } = imageData;
        const dark = new Float32Array(rows * cols);
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const i = (y * cols + x) * 4;
                const a = data[i + 3] / 255;
                const lum = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) * a + 255 * (1 - a);
                let d = 1 - lum / 255;
                if (invert) d = 1 - d;
                dark[y * cols + x] = d;
            }
        }
        return dark;
    }

    /**
     * Apply white-cut → auto-contrast → gamma → quantize to a raw luma array.
     * Always copies the input so the stored raw luma is never mutated.
     */
    static applyProcessingAndQuantize(rawDark, project, opts = {}) {
        const n = project.levels.length - 1;
        const { cols, rows } = project.getGridDimensions();
        const dark = new Float32Array(rawDark); // copy — never mutate stored luma

        const whiteCut = opts.whiteCutoff !== undefined ? opts.whiteCutoff : 0.06;
        if (whiteCut > 0) {
            for (let i = 0; i < dark.length; i++) if (dark[i] < whiteCut) dark[i] = 0;
        }

        if (opts.autoContrast !== false) {
            let minD = Infinity, maxD = -Infinity;
            for (const d of dark) if (d > 0) { minD = Math.min(minD, d); maxD = Math.max(maxD, d); }
            if (minD < Infinity && maxD > minD + 0.01) {
                const range = maxD - minD;
                for (let i = 0; i < dark.length; i++) {
                    if (dark[i] > 0) dark[i] = Math.max(0, Math.min(1, (dark[i] - minD) / range));
                }
            }
        }

        const gamma = opts.gamma !== undefined ? opts.gamma : 1.2;
        if (gamma !== 1) {
            for (let i = 0; i < dark.length; i++) if (dark[i] > 0) dark[i] = Math.pow(dark[i], 1 / gamma);
        }

        const grid = Array.from({ length: rows }, () => Array(cols).fill(0));
        if (opts.dither) {
            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) {
                    const idx = y * cols + x;
                    const old = dark[idx];
                    const level = Math.max(0, Math.min(n, Math.round(old * n)));
                    grid[y][x] = level;
                    const err = old - level / n;
                    if (x + 1 < cols) dark[idx + 1] += err * 7 / 16;
                    if (y + 1 < rows) {
                        if (x > 0) dark[idx + cols - 1] += err * 3 / 16;
                        dark[idx + cols] += err * 5 / 16;
                        if (x + 1 < cols) dark[idx + cols + 1] += err * 1 / 16;
                    }
                }
            }
        } else {
            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) {
                    grid[y][x] = Math.max(0, Math.min(n, Math.round(dark[y * cols + x] * n)));
                }
            }
        }
        return grid;
    }

    /**
     * Re-apply post-processing settings to the stored raw luminance without the original file.
     * Returns true on success, false if no luma data is stored on the project.
     */
    static reapplyFromLuma(project, opts = {}) {
        if (!project.importLuma?.length) return false;
        project.gridData = this.applyProcessingAndQuantize(new Float32Array(project.importLuma), project, opts);
        project.updatedAt = new Date().toISOString();
        return true;
    }

    /**
     * Trim empty (level-0) rows and columns from the border of a level grid,
     * returning the tightest bounding box around the actual content.
     */
    static cropGridToContent(grid, srcCols, srcRows) {
        let minX = srcCols, maxX = -1, minY = srcRows, maxY = -1;
        for (let y = 0; y < srcRows; y++) {
            for (let x = 0; x < srcCols; x++) {
                if (grid[y][x] !== 0) {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX < 0) return { grid, cols: srcCols, rows: srcRows }; // all empty
        const cols = maxX - minX + 1;
        const rows = maxY - minY + 1;
        const cropped = Array.from({ length: rows }, (_, y) =>
            Array.from({ length: cols }, (_, x) => grid[minY + y][minX + x])
        );
        return { grid: cropped, cols, rows };
    }

    /**
     * Resample a level grid to a new size using area-weighted averaging.
     * Each destination cell accumulates a weighted sum of every source cell
     * whose footprint overlaps it — identical to the image area-average sampler.
     * This eliminates aliasing when downsampling (e.g. 60×80 → 44×60).
     * For upsampling the footprint is sub-cell and it degrades to nearest-neighbor.
     *
     * mode:   'fit' (letterbox with 0-padding) | 'fill' (crop to center)
     * margin: empty-cell border reserved on each side in fit mode (default 1)
     */
    static resampleGrid(grid, srcCols, srcRows, dstCols, dstRows, mode = 'fit', margin = 1) {
        const m = mode === 'fill' ? 0 : margin;
        const effCols = dstCols - 2 * m;
        const effRows = dstRows - 2 * m;

        const scale = mode === 'fill'
            ? Math.max(effCols / srcCols, effRows / srcRows)
            : Math.min(effCols / srcCols, effRows / srcRows);

        const scaledW = srcCols * scale;
        const scaledH = srcRows * scale;
        const offsetX = m + (effCols - scaledW) / 2;
        const offsetY = m + (effRows - scaledH) / 2;

        const out = Array.from({ length: dstRows }, () => Array(dstCols).fill(0));

        for (let cy = 0; cy < dstRows; cy++) {
            for (let cx = 0; cx < dstCols; cx++) {
                // Source footprint of this destination cell
                const sx0 = (cx - offsetX) / scale;
                const sx1 = (cx + 1 - offsetX) / scale;
                const sy0 = (cy - offsetY) / scale;
                const sy1 = (cy + 1 - offsetY) / scale;

                const isx0 = Math.max(0, Math.floor(sx0));
                const isx1 = Math.min(srcCols, Math.ceil(sx1));
                const isy0 = Math.max(0, Math.floor(sy0));
                const isy1 = Math.min(srcRows, Math.ceil(sy1));

                if (isx1 <= isx0 || isy1 <= isy0) continue; // padding cell → stays 0

                let weightedSum = 0, totalWeight = 0;
                for (let py = isy0; py < isy1; py++) {
                    for (let px = isx0; px < isx1; px++) {
                        const ow = Math.min(px + 1, sx1) - Math.max(px, sx0);
                        const oh = Math.min(py + 1, sy1) - Math.max(py, sy0);
                        const w = Math.max(0, ow) * Math.max(0, oh);
                        weightedSum += grid[py][px] * w;
                        totalWeight += w;
                    }
                }
                if (totalWeight > 0) {
                    out[cy][cx] = Math.round(weightedSum / totalWeight);
                }
            }
        }
        return out;
    }

    /**
     * Convert an existing library collection (nonogram or pixel) into a
     * level grid for the given project. Always resamples to the project's
     * current grid size so every puzzle page is consistent.
     * opts.resampleMode: 'fit' (default, letterbox) | 'fill' (crop centre)
     * Returns { grid, cols, rows, usedColorCount, levelColors } or null.
     */
    static fromCollection(collection, project, opts = {}) {
        if (!collection || !collection.gridData) return null;
        const src = collection.gridData;
        const srcRows = src.length;
        const srcCols = src[0]?.length || 0;
        if (!srcRows || !srcCols) return null;

        const { cols: dstCols, rows: dstRows } = project.getGridDimensions();
        const resampleMode = opts.resampleMode || 'fit';
        const n = project.levels.length - 1;
        const rawGrid = Array.from({ length: srcRows }, () => Array(srcCols).fill(0));

        if (collection.type === 'nonogram' && !collection.isColorMode) {
            // Binary: filled → darkest level (2 is the X-mark = empty)
            for (let y = 0; y < srcRows; y++) {
                for (let x = 0; x < srcCols; x++) {
                    const v = src[y][x];
                    rawGrid[y][x] = (v && v !== 2) ? n : 0;
                }
            }
            const { grid: cropped, cols: cCols, rows: cRows } = this.cropGridToContent(rawGrid, srcCols, srcRows);
            const grid = this.resampleGrid(cropped, cCols, cRows, dstCols, dstRows, resampleMode);
            return { grid, cols: dstCols, rows: dstRows };
        }

        // Palette-indexed (colour nonogram or pixel project).
        const palette = collection.palette || [];

        // 1. Discover which palette indices appear in the grid
        const usedSet = new Set();
        for (let y = 0; y < srcRows; y++) {
            for (let x = 0; x < srcCols; x++) {
                const v = src[y][x];
                if (v && v !== 2) usedSet.add(v);
            }
        }

        // 2. Sort used indices lightest → darkest by luminance
        const usedSorted = [...usedSet].map(idx => {
            const entry = palette[idx];
            let lum = 0.5;
            if (entry && entry.hex) {
                const { r, g, b } = hexToRgb(entry.hex);
                lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
            }
            return { idx, lum };
        }).sort((a, b) => b.lum - a.lum); // lightest first

        // 3. Map each colour to a shade level by luminance position
        const k = usedSorted.length;
        const indexToLevel = new Map();
        const levelColors = [];
        usedSorted.forEach(({ idx, lum }) => {
            const level = Math.max(1, Math.min(n, Math.round((1 - lum) * n)));
            indexToLevel.set(idx, level);
            const entry = palette[idx];
            if (entry && entry.hex) levelColors.push({ level, hex: entry.hex });
        });

        // 4. Fill the raw source grid
        for (let y = 0; y < srcRows; y++) {
            for (let x = 0; x < srcCols; x++) {
                const v = src[y][x];
                rawGrid[y][x] = (!v || v === 2) ? 0 : (indexToLevel.get(v) ?? n);
            }
        }

        // 5. Crop empty border rows/cols, then resample to target size
        const { grid: cropped, cols: cCols, rows: cRows } = this.cropGridToContent(rawGrid, srcCols, srcRows);
        const grid = this.resampleGrid(cropped, cCols, cRows, dstCols, dstRows, resampleMode);
        return { grid, cols: dstCols, rows: dstRows, usedColorCount: k, levelColors };
    }
}
