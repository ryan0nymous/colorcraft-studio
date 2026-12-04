/**
 * PixelRevealRenderer — canvas renderer for the Pixel Reveal editor.
 *
 * Draws the puzzle on a page mockup matching the book size (like the
 * nonogram editor): white page, dashed KDP margin guides, grid + legend.
 *
 * View modes:
 *  - 'puzzle'   : numbers in cells (what the reader solves)
 *  - 'solution' : symbols in cells (the filled pattern — default editing view)
 */
export class PixelRevealRenderer {
    constructor(canvas, project) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.project = project;

        this.zoom = 1;
        this.panX = 0;
        this.panY = 0;
        this.viewMode = 'solution';
        this.hoverCell = null; // {x, y}

        // Computed each render — used by screenToCell
        this.layout = null; // { gridX, gridY, cell }
    }

    /**
     * Draw one symbol centred in the cell rect (px, py, size).
     * Static so the exporter can reuse it. 'none' draws nothing.
     */
    static drawSymbol(ctx, symbol, px, py, size, color = '#000000') {
        if (!symbol || symbol === 'none') return;
        const cx = px + size / 2;
        const cy = py + size / 2;
        const lw = Math.max(1, size * 0.11);
        const inset = size * 0.24;

        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';

        switch (symbol) {
            case 'dot': {
                const r = Math.max(0.75, size * 0.09);
                ctx.beginPath();
                ctx.arc(cx, cy, r, 0, Math.PI * 2);
                ctx.fill();
                break;
            }
            case 'slash':
                ctx.beginPath();
                ctx.moveTo(px + inset, py + size - inset);
                ctx.lineTo(px + size - inset, py + inset);
                ctx.stroke();
                break;
            case 'backslash':
                // Mirror slash horizontally so both diagonals render with identical
                // anti-aliasing weight (ascending vs descending can differ otherwise)
                ctx.translate(cx, 0);
                ctx.scale(-1, 1);
                ctx.translate(-cx, 0);
                ctx.beginPath();
                ctx.moveTo(px + inset, py + size - inset);
                ctx.lineTo(px + size - inset, py + inset);
                ctx.stroke();
                break;
            case 'cross':
                ctx.beginPath();
                ctx.moveTo(px + inset, py + inset);
                ctx.lineTo(px + size - inset, py + size - inset);
                ctx.moveTo(px + inset, py + size - inset);
                ctx.lineTo(px + size - inset, py + inset);
                ctx.stroke();
                break;
            case 'star': {
                // 8-spoke asterisk: X plus +
                const r = size / 2 - inset * 0.85;
                ctx.beginPath();
                for (let i = 0; i < 4; i++) {
                    const a = (Math.PI / 4) * i;
                    ctx.moveTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r);
                    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
                }
                ctx.stroke();
                break;
            }
            case 'square': {
                const pad = size * 0.12;
                ctx.fillRect(px + pad, py + pad, size - pad * 2, size - pad * 2);
                break;
            }
            case 'plus':
                ctx.beginPath();
                ctx.moveTo(cx, py + inset);
                ctx.lineTo(cx, py + size - inset);
                ctx.moveTo(px + inset, cy);
                ctx.lineTo(px + size - inset, cy);
                ctx.stroke();
                break;
            case 'circle':
                ctx.beginPath();
                ctx.arc(cx, cy, size / 2 - inset, 0, Math.PI * 2);
                ctx.stroke();
                break;
            case 'diamond':
                ctx.beginPath();
                ctx.moveTo(cx, py + inset);
                ctx.lineTo(px + size - inset, cy);
                ctx.lineTo(cx, py + size - inset);
                ctx.lineTo(px + inset, cy);
                ctx.closePath();
                ctx.stroke();
                break;
            case 'triangle':
                ctx.beginPath();
                ctx.moveTo(cx, py + inset);
                ctx.lineTo(px + size - inset, py + size - inset);
                ctx.lineTo(px + inset, py + size - inset);
                ctx.closePath();
                ctx.stroke();
                break;
        }
        ctx.restore();
    }

    /**
     * Draw the full grid onto a context at the given origin/cell size.
     * Shared by the live editor and the exporter.
     * opts: { mode: 'puzzle'|'solution'|'hybrid', lineColor, boldEvery, lines }
     */
    static drawGrid(ctx, project, originX, originY, cell, opts = {}) {
        const mode = opts.mode || 'puzzle';
        const boldEvery = opts.boldEvery !== undefined ? opts.boldEvery : 5;
        const { cols, rows } = project.getGridDimensions();
        const w = cols * cell;
        const h = rows * cell;

        // Background
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(originX, originY, w, h);

        // Cells — empty cells (v === 0) get no mark at all
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const v = project.gridData[r][c];
                if (v <= 0) continue;
                const level = project.levels[v] || project.levels[0];
                const px = originX + c * cell;
                const py = originY + r * cell;

                if (mode === 'puzzle') {
                    // Numbers only — subtle so they guide without obscuring the fill area
                    ctx.save();
                    ctx.fillStyle = 'rgba(80,80,80,0.55)';
                    ctx.font = `400 ${Math.max(6, Math.round(cell * 0.48))}px Inter, Arial, sans-serif`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(String(v), px + cell / 2, py + cell / 2);
                    ctx.restore();
                } else {
                    // Solution — symbols in cells (default editing view)
                    PixelRevealRenderer.drawSymbol(ctx, level.symbol, px, py, cell, '#000000');
                }
            }
        }

        // Grid lines / dot grid
        if (opts.lines !== false) {
            if (opts.dotGrid) {
                // Light thin gray connecting lines
                ctx.strokeStyle = 'rgba(160,160,160,0.55)';
                ctx.lineWidth = Math.max(1.5, cell * 0.05);
                for (let c = 0; c <= cols; c++) {
                    ctx.beginPath();
                    ctx.moveTo(originX + c * cell, originY);
                    ctx.lineTo(originX + c * cell, originY + h);
                    ctx.stroke();
                }
                for (let r = 0; r <= rows; r++) {
                    ctx.beginPath();
                    ctx.moveTo(originX, originY + r * cell);
                    ctx.lineTo(originX + w, originY + r * cell);
                    ctx.stroke();
                }

                // Uniform dots at every vertex
                const dotR = Math.max(1.2, cell * 0.10);
                ctx.fillStyle = 'rgba(0,0,0,0.45)';
                ctx.beginPath();
                for (let r = 0; r <= rows; r++) {
                    for (let c = 0; c <= cols; c++) {
                        const vx = originX + c * cell, vy = originY + r * cell;
                        ctx.moveTo(vx + dotR, vy);
                        ctx.arc(vx, vy, dotR, 0, Math.PI * 2);
                    }
                }
                ctx.fill();
            } else {
                const lineColor = opts.lineColor || (mode === 'solution' ? '#bbbbbb' : '#c8c8c8');
                const boldColor = opts.boldColor || '#888888';
                const thin = Math.max(0.5, cell * 0.02);
                const bold = Math.max(1, cell * 0.045);

                for (let c = 0; c <= cols; c++) {
                    const isBold = boldEvery > 0 && (c % boldEvery === 0 || c === cols);
                    ctx.strokeStyle = isBold ? boldColor : lineColor;
                    ctx.lineWidth = isBold ? bold : thin;
                    ctx.beginPath();
                    ctx.moveTo(originX + c * cell, originY);
                    ctx.lineTo(originX + c * cell, originY + h);
                    ctx.stroke();
                }
                for (let r = 0; r <= rows; r++) {
                    const isBold = boldEvery > 0 && (r % boldEvery === 0 || r === rows);
                    ctx.strokeStyle = isBold ? boldColor : lineColor;
                    ctx.lineWidth = isBold ? bold : thin;
                    ctx.beginPath();
                    ctx.moveTo(originX, originY + r * cell);
                    ctx.lineTo(originX + w, originY + r * cell);
                    ctx.stroke();
                }
            }
        }

        // Outer border
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = Math.max(1.25, cell * 0.06);
        ctx.strokeRect(originX, originY, w, h);
    }

    /**
     * Draw the symbol legend centred in the given width.
     * Level 0 (empty) never appears — shades number 1..N.
     * ppi = pixels per inch at the current render scale.
     * kind: 'puzzle' (symbols) | 'solution' (colour swatches)
     */
    static drawLegend(ctx, project, x, y, width, ppi, kind = 'puzzle') {
        const entries = [];
        for (let i = 1; i < project.levels.length; i++) {
            entries.push({ level: project.levels[i], num: i });
        }
        if (!entries.length) return;

        const box = Math.round(0.28 * ppi);
        const gap = Math.round(0.14 * ppi);
        const numFs = Math.round(0.16 * ppi);
        ctx.font = `700 ${numFs}px Inter, Arial, sans-serif`;

        const measured = entries.map(e => {
            const tw = ctx.measureText(String(e.num)).width;
            return box + Math.round(0.05 * ppi) + tw;
        });
        const totalW = measured.reduce((a, b) => a + b, 0) + gap * (entries.length - 1);
        let cx = x + Math.round((width - totalW) / 2);

        for (let i = 0; i < entries.length; i++) {
            const e = entries[i];
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(cx, y, box, box);
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = Math.max(1, ppi * 0.006);
            ctx.strokeRect(cx, y, box, box);

            if (kind === 'solution') {
                ctx.fillStyle = e.level.hex;
                ctx.fillRect(cx + 2, y + 2, box - 4, box - 4);
            } else {
                PixelRevealRenderer.drawSymbol(ctx, e.level.symbol, cx, y, box, '#000000');
            }

            ctx.fillStyle = '#000000';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.font = `700 ${numFs}px Inter, Arial, sans-serif`;
            ctx.fillText(String(e.num), cx + box + Math.round(0.05 * ppi), y + box / 2);

            cx += measured[i] + gap;
        }
    }

    /** Editor render — page mockup with pan/zoom + hover highlight */
    render() {
        const ctx = this.ctx;
        const dpr = window.devicePixelRatio || 1;
        const cssW = this.canvas.clientWidth || this.canvas.width;
        const cssH = this.canvas.clientHeight || this.canvas.height;
        if (this.canvas.width !== Math.round(cssW * dpr) || this.canvas.height !== Math.round(cssH * dpr)) {
            this.canvas.width = Math.round(cssW * dpr);
            this.canvas.height = Math.round(cssH * dpr);
        }

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, cssW, cssH);

        const kdp = this.project.getKDPSettings();
        const pageAspect = kdp.trimWidth / kdp.trimHeight;

        // Fit page into canvas with padding, then apply zoom
        const pagePadding = 30;
        const availW = cssW - pagePadding * 2;
        const availH = cssH - pagePadding * 2;
        let pageW, pageH;
        if (availW / availH > pageAspect) {
            pageH = availH;
            pageW = pageH * pageAspect;
        } else {
            pageW = availW;
            pageH = pageW / pageAspect;
        }
        pageW *= this.zoom;
        pageH *= this.zoom;

        const pageX = (cssW - pageW) / 2 + this.panX;
        const pageY = (cssH - pageH) / 2 + this.panY;
        const ppi = pageW / kdp.trimWidth; // pixels per inch on screen

        // Page shadow + background
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(pageX, pageY, pageW, pageH);
        ctx.restore();

        // Margin guides (dashed)
        const marginL = pageX + kdp.marginLeft * ppi;
        const marginR = pageX + pageW - kdp.marginRight * ppi;
        const marginT = pageY + kdp.marginTop * ppi;
        const marginB = pageY + pageH - kdp.marginBottom * ppi;

        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(124, 58, 237, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(marginL, marginT, marginR - marginL, marginB - marginT);
        ctx.setLineDash([]);

        // ── Page content layout (mirrors the print exporter) ──
        const safeW = marginR - marginL;
        let cursorY = marginT;

        // Title intentionally omitted from editor view

        // Legend space
        const legendH = Math.round(0.55 * ppi);

        // Grid
        const { cols, rows } = this.project.getGridDimensions();
        const gridAvailH = marginB - cursorY - legendH - Math.round(0.1 * ppi);
        const cell = Math.max(1, Math.min(safeW / cols, gridAvailH / rows));
        const gridW = cell * cols;
        const gridH = cell * rows;
        const gridX = marginL + (safeW - gridW) / 2;
        const gridY = cursorY + Math.max(0, (gridAvailH - gridH) / 2);

        this.layout = { gridX, gridY, cell };

        PixelRevealRenderer.drawGrid(ctx, this.project, gridX, gridY, cell, { mode: this.viewMode, dotGrid: true });

        // Legend always shows symbols + numbers so the reader can decode the grid
        PixelRevealRenderer.drawLegend(
            ctx, this.project,
            marginL, gridY + gridH + Math.round(0.18 * ppi), safeW, ppi,
            'puzzle'
        );

        // Page border
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.lineWidth = 1;
        ctx.strokeRect(pageX, pageY, pageW, pageH);

        // Page size label
        ctx.fillStyle = 'rgba(160,160,160,0.9)';
        ctx.font = '11px Inter, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(`${kdp.trimWidth}" × ${kdp.trimHeight}"`, pageX + pageW / 2, pageY + pageH + 6);

        // Hover highlight
        if (this.hoverCell) {
            const { x, y } = this.hoverCell;
            if (x >= 0 && x < cols && y >= 0 && y < rows) {
                ctx.strokeStyle = 'rgba(124, 58, 237, 0.9)';
                ctx.lineWidth = 2;
                ctx.strokeRect(gridX + x * cell, gridY + y * cell, cell, cell);
            }
        }
        ctx.restore();
    }

    /** Convert client (CSS px) coords to cell coords; null if outside */
    screenToCell(mx, my) {
        if (!this.layout) return null;
        const { gridX, gridY, cell } = this.layout;
        const cx = Math.floor((mx - gridX) / cell);
        const cy = Math.floor((my - gridY) / cell);
        const { cols, rows } = this.project.getGridDimensions();
        if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return null;
        return { x: cx, y: cy };
    }

    /** Reset to 100% zoom, centred */
    fitToView() {
        this.zoom = 1;
        this.panX = 0;
        this.panY = 0;
    }
}
