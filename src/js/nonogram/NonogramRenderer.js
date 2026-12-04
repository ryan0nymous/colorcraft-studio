/**
 * NonogramRenderer — Canvas-based renderer for nonogram puzzles.
 * Handles design view (filled cells), solver/puzzle view (blank + clues),
 * and solution view (filled + clues). Supports zoom/pan.
 */
export class NonogramRenderer {
    constructor(canvas, project) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.project = project;

        // Rendering config
        this.cellSize = 28;
        this.zoom = 1;
        this.panX = 0;
        this.panY = 0;

        // Clue area dimensions (computed dynamically)
        this.clueTopHeight = 0;
        this.showDesign = true;


        // Colors
        this.colors = {
            bg: '#1a1a2e',
            gridBg: '#ffffff',
            cellFilled: '#1a1a2e',
            cellEmpty: '#ffffff',
            gridLine: '#cccccc',
            gridLineThick: '#666666',
            gridBorder: '#333333',
            clueText: '#333333',
            clueBg: '#f0f0f5',
            clueSeparator: '#ddd',
        };

        this.setupCanvas();
    }

    /** Returns '#000000' or '#ffffff' for readable contrast over the given hex colour. */
    _contrastColor(hex) {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        return luminance > 0.5 ? '#000000' : '#ffffff';
    }

    setupCanvas() {
        const container = this.canvas.parentElement;
        if (!container) return;

        const dpr = window.devicePixelRatio || 1;
        const rect = container.getBoundingClientRect();

        this.canvas.width = rect.width * dpr;
        this.canvas.height = rect.height * dpr;
        this.canvas.style.width = rect.width + 'px';
        this.canvas.style.height = rect.height + 'px';

        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.displayWidth = rect.width;
        this.displayHeight = rect.height;
    }

    /**
     * Compute clue area sizes based on longest clues
     */
    computeClueAreas() {
        const { rowClues, colClues } = this.project;
        if (!rowClues.length || !colClues.length) {
            this.clueLeftWidth = 0;
            this.clueTopHeight = 0;
            return;
        }

        const fontSize = Math.max(10, Math.min(14, this.cellSize * this.zoom * 0.45));

        // Row clue width: max number of clue values × cell width
        const maxRowClueLen = Math.max(...rowClues.map(c => c.length));
        this.clueLeftWidth = maxRowClueLen * (fontSize * 1.5) + 12;

        // Column clue height: max number of clue values × cell height
        const maxColClueLen = Math.max(...colClues.map(c => c.length));
        this.clueTopHeight = maxColClueLen * (fontSize * 0.9) + 12; // 0.9 matches tight line spacing
    }

    /**
     * Calculates the exact width and height needed for row and column clues.
     */
    _calculateExactClueDimensions(ctx, fontSize, cellSize, isColorMode, rightPad, bottomPad) {
        const activeCtx = ctx || this.ctx || document.createElement('canvas').getContext('2d');
        const { cols, rows } = this.project.getGridDimensions();
        this.project.computeClues();

        // 1. Calculate Row Clue Width
        let maxRowW = 30; // minimum fallback width
        if (isColorMode && this.project.rowColorClues && this.project.rowColorClues.length) {
            const spacing = fontSize * 1.65;
            for (let r = 0; r < rows; r++) {
                const clue = this.project.rowColorClues[r] || [];
                let activeCount = clue.filter(entry => entry.count > 0).length;
                if (activeCount === 0) activeCount = 1;
                const rowW = rightPad + activeCount * spacing;
                if (rowW > maxRowW) maxRowW = rowW;
            }
        } else {
            // B&W mode
            const prevFont = activeCtx.font;
            activeCtx.font = `600 ${fontSize}px 'Inter', sans-serif`;
            const gap = fontSize * 0.45;
            for (let r = 0; r < rows; r++) {
                const clue = this.project.rowClues[r] || [0];
                let rowW = rightPad;
                for (let i = 0; i < clue.length; i++) {
                    const clueStr = clue[i].toString();
                    rowW += activeCtx.measureText(clueStr).width;
                    if (i > 0) rowW += gap;
                }
                if (rowW > maxRowW) maxRowW = rowW;
            }
            activeCtx.font = prevFont;
        }

        // 2. Calculate Column Clue Height
        let maxColH = 30; // minimum fallback height
        const spacingMult = cellSize > 10 ? 1.3 : cellSize > 6 ? 1.15 : 1.0;
        const spacing = fontSize * spacingMult;
        if (isColorMode && this.project.colColorClues && this.project.colColorClues.length) {
            for (let c = 0; c < cols; c++) {
                const clue = this.project.colColorClues[c] || [];
                let activeCount = clue.filter(entry => entry.count > 0).length;
                if (activeCount === 0) activeCount = 1;
                const colH = bottomPad + activeCount * spacing;
                if (colH > maxColH) maxColH = colH;
            }
        } else {
            // B&W mode
            for (let c = 0; c < cols; c++) {
                const clue = this.project.colClues[c] || [0];
                const colH = bottomPad + (clue.length - 1) * spacing + fontSize;
                if (colH > maxColH) maxColH = colH;
            }
        }

        return {
            clueLeftWidth: Math.ceil(maxRowW),
            clueTopHeight: Math.ceil(maxColH)
        };
    }

    /**
     * Main render — draws puzzle on a page mockup matching book size
     */
    render() {
        const ctx = this.ctx;
        const { cols, rows } = this.project.getGridDimensions();

        ctx.clearRect(0, 0, this.displayWidth, this.displayHeight);

        // Fill canvas background
        ctx.fillStyle = this.colors.bg;
        ctx.fillRect(0, 0, this.displayWidth, this.displayHeight);

        // Compute clue areas
        this.project.computeClues();

        // ── Page mockup ─────────────────────────────────
        const kdp = this.project.getKDPSettings();
        const pageAspect = kdp.trimWidth / kdp.trimHeight;

        // Fit page into available canvas area with padding
        const pagePadding = 30;
        const availW = this.displayWidth - pagePadding * 2;
        const availH = this.displayHeight - pagePadding * 2;

        let pageW, pageH;
        if (availW / availH > pageAspect) {
            // Constrained by height
            pageH = availH;
            pageW = pageH * pageAspect;
        } else {
            // Constrained by width
            pageW = availW;
            pageH = pageW / pageAspect;
        }

        // Apply zoom
        pageW *= this.zoom;
        pageH *= this.zoom;

        // Center page on canvas
        const pageX = (this.displayWidth - pageW) / 2 + this.panX;
        const pageY = (this.displayHeight - pageH) / 2 + this.panY;

        // Page shadow
        ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
        ctx.shadowBlur = 20;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 4;

        // Page background
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(pageX, pageY, pageW, pageH);

        // Reset shadow
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;

        // ── Margin guides ───────────────────────────────
        const marginL = pageX + (kdp.marginLeft / kdp.trimWidth) * pageW;
        const marginR = pageX + (1 - kdp.marginRight / kdp.trimWidth) * pageW;
        const marginT = pageY + (kdp.marginTop / kdp.trimHeight) * pageH;
        const marginB = pageY + (1 - kdp.marginBottom / kdp.trimHeight) * pageH;

        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(124, 58, 237, 0.25)';
        ctx.lineWidth = 1;
        ctx.strokeRect(marginL, marginT, marginR - marginL, marginB - marginT);
        ctx.setLineDash([]);

        // ── Fit puzzle into safe area ───────────────────
        const safeW = marginR - marginL;
        const safeH = marginB - marginT;

        // No title space reserved
        const titleH = 0;
        const puzzleAreaTop = marginT;
        const puzzleAreaH = safeH;

        // Compute clue dimensions based on grid
        // In colour mode use colour clues — they can have more entries than B&W clues
        // (e.g. adjacent red+green runs are 1 B&W run but 2 colour entries)
        const { rowClues, colClues } = this.project;
        const isColorLayout = this.project.isColorMode &&
            Array.isArray(this.project.rowColorClues) && this.project.rowColorClues.length > 0 &&
            this.project.palette && Object.keys(this.project.palette).length > 2;
        const maxRowClueLen = isColorLayout
            ? Math.max(...this.project.rowColorClues.map(c => c.length))
            : (rowClues.length > 0 ? Math.max(...rowClues.map(c => c.length)) : 1);
        const maxColClueLen = isColorLayout
            ? Math.max(...this.project.colColorClues.map(c => c.length))
            : (colClues.length > 0 ? Math.max(...colClues.map(c => c.length)) : 1);

        // Adaptive spacing — tighten for large grids
        const estCs = Math.min(safeW / (cols + maxRowClueLen * 1.5), puzzleAreaH / (rows + maxColClueLen * 1.4));
        const clueCharW = estCs > 10 ? 1.5 : estCs > 6 ? 1.2 : 1.05;
        const clueCharH = estCs > 10 ? 1.4 : estCs > 6 ? 1.15 : 1.0;

        // Two-pass sizing to guarantee no overflow/clipping:
        // Pass 1: Estimate cell size
        let cs = Math.min(
            safeW / (cols + maxRowClueLen * clueCharW + 0.5),
            puzzleAreaH / (rows + maxColClueLen * clueCharH + 0.5)
        );
        let fontSize = Math.max(4, Math.min(cs * 0.5, 14));
        let padX = Math.max(2, fontSize * 0.4) + 6;
        let padY = Math.max(2, fontSize * 0.3) + 6;
        let exactClues = this._calculateExactClueDimensions(ctx, fontSize, cs, isColorLayout, padX, padY);

        // Pass 2: Re-calculate cell size using exact clue margins
        cs = Math.min(
            (safeW - exactClues.clueLeftWidth) / cols,
            (puzzleAreaH - exactClues.clueTopHeight) / rows
        );
        fontSize = Math.max(4, Math.min(cs * 0.5, 14));
        padX = Math.max(2, fontSize * 0.4) + 6;
        padY = Math.max(2, fontSize * 0.3) + 6;
        exactClues = this._calculateExactClueDimensions(ctx, fontSize, cs, isColorLayout, padX, padY);

        const clueLW = exactClues.clueLeftWidth;
        const clueTH = exactClues.clueTopHeight;

        const gridW = cols * cs;
        const gridH = rows * cs;
        const totalW = clueLW + gridW;
        const totalH = clueTH + gridH;

        // Center puzzle in safe area
        const puzzleX = marginL + (safeW - totalW) / 2;
        const puzzleY = puzzleAreaTop + (puzzleAreaH - totalH) / 2;
        const gridStartX = puzzleX + clueLW;
        const gridStartY = puzzleY + clueTH;

        // Store clue dimensions for drawing helpers
        this.clueLeftWidth = clueLW;
        this.clueTopHeight = clueTH;


        // ── Draw clue backgrounds ───────────────────────
        this._drawClueBackgrounds(ctx, puzzleX, puzzleY, gridStartX, gridStartY, gridW, gridH);

        // Grid background
        ctx.fillStyle = this.colors.gridBg;
        ctx.fillRect(gridStartX, gridStartY, gridW, gridH);

        // Draw cells (handles both design grid and solve marks)
        this._drawCells(ctx, gridStartX, gridStartY, cs, cols, rows);

        // Draw grid lines
        this._drawGridLines(ctx, gridStartX, gridStartY, cs, cols, rows);

        // Draw clues
        this._drawRowClues(ctx, puzzleX, gridStartY, cs, rows);
        this._drawColClues(ctx, gridStartX, puzzleY, cs, cols);

        // ── Page border ─────────────────────────────────
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = 1;
        ctx.strokeRect(pageX, pageY, pageW, pageH);

        // ── Page size label ─────────────────────────────
        ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.font = '10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(`${kdp.trimWidth}" × ${kdp.trimHeight}"`, pageX + pageW / 2, pageY + pageH + 6);

        // Store for hit testing
        this._gridStartX = gridStartX;
        this._gridStartY = gridStartY;
        this._cellSizeZoomed = cs;

        // Draw interactive tool overlays (Selection, Shapes, Floating buffers)
        this._drawOverlays(ctx, gridStartX, gridStartY, cs);
    }

    _drawClueBackgrounds(ctx, offsetX, offsetY, gridStartX, gridStartY, gridW, gridH) {
        // Top-left corner
        ctx.fillStyle = this.colors.clueBg;
        ctx.fillRect(offsetX, offsetY, this.clueLeftWidth, this.clueTopHeight);

        // Row clue area (left)
        ctx.fillStyle = this.colors.clueBg;
        ctx.fillRect(offsetX, gridStartY, this.clueLeftWidth, gridH);

        // Column clue area (top)
        ctx.fillRect(gridStartX, offsetY, gridW, this.clueTopHeight);

        // Borders
        ctx.strokeStyle = this.colors.gridBorder;
        ctx.lineWidth = 2;
        ctx.strokeRect(offsetX, offsetY, this.clueLeftWidth + gridW, this.clueTopHeight + gridH);
    }

    _drawCells(ctx, gridStartX, gridStartY, cs, cols, rows) {
        const data = this.project.gridData;
        const isColor = this.project.isColorMode && this.project.palette && Object.keys(this.project.palette).length > 2;

        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const val = data[r][c];
                const x = gridStartX + c * cs;
                const y = gridStartY + r * cs;

                if (isColor) {
                    if (val > 0) {
                        const color = this.project.palette[val];
                        ctx.fillStyle = color ? color.hex : this.colors.cellFilled;
                        ctx.fillRect(x, y, cs, cs);
                    }
                } else {
                    if (val === 1 && this.showDesign) {
                        ctx.fillStyle = this.colors.cellFilled;
                        ctx.fillRect(x, y, cs, cs);
                    } else if (val === 2) {
                        // Draw X/Dot (mark as empty/eliminated)
                        ctx.strokeStyle = this.colors.cellFilled;
                        ctx.lineWidth = Math.max(1, cs * 0.1);
                        const padding = cs * 0.2;

                        ctx.beginPath();
                        ctx.moveTo(x + padding, y + padding);
                        ctx.lineTo(x + cs - padding, y + cs - padding);
                        ctx.stroke();

                        ctx.beginPath();
                        ctx.moveTo(x + cs - padding, y + padding);
                        ctx.lineTo(x + padding, y + cs - padding);
                        ctx.stroke();
                    }
                }
            }
        }
    }

    _drawGridLines(ctx, gridStartX, gridStartY, cs, cols, rows) {
        const gridW = cols * cs;
        const gridH = rows * cs;

        // Thin lines
        ctx.strokeStyle = this.colors.gridLine;
        ctx.lineWidth = 0.5;

        for (let c = 0; c <= cols; c++) {
            if (c % 5 === 0) continue; // Skip thick lines
            const x = gridStartX + c * cs;
            ctx.beginPath();
            ctx.moveTo(x, gridStartY - this.clueTopHeight);
            ctx.lineTo(x, gridStartY + gridH);
            ctx.stroke();
        }

        for (let r = 0; r <= rows; r++) {
            if (r % 5 === 0) continue;
            const y = gridStartY + r * cs;
            ctx.beginPath();
            ctx.moveTo(gridStartX - this.clueLeftWidth, y);
            ctx.lineTo(gridStartX + gridW, y);
            ctx.stroke();
        }

        // Thick lines every 5 cells
        ctx.strokeStyle = this.colors.gridLineThick;
        ctx.lineWidth = 2;

        for (let c = 0; c <= cols; c++) {
            if (c % 5 !== 0) continue;
            const x = gridStartX + c * cs;
            ctx.beginPath();
            ctx.moveTo(x, gridStartY - this.clueTopHeight);
            ctx.lineTo(x, gridStartY + gridH);
            ctx.stroke();
        }

        for (let r = 0; r <= rows; r++) {
            if (r % 5 !== 0) continue;
            const y = gridStartY + r * cs;
            ctx.beginPath();
            ctx.moveTo(gridStartX - this.clueLeftWidth, y);
            ctx.lineTo(gridStartX + gridW, y);
            ctx.stroke();
        }

        // Outer border
        ctx.strokeStyle = this.colors.gridBorder;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(gridStartX, gridStartY, gridW, gridH);
    }

    _drawRowClues(ctx, offsetX, gridStartY, cs, rows) {
        const isColor = this.project.isColorMode && Array.isArray(this.project.rowColorClues) && this.project.rowColorClues.length > 0 &&
            this.project.palette && Object.keys(this.project.palette).length > 2;
        const fontSize = Math.max(4, Math.min(14, cs * 0.5));
        const spacingMult = cs > 10 ? 1.7 : cs > 6 ? 1.6 : 1.55;
        const spacing = fontSize * spacingMult;
        const pad = Math.max(2, fontSize * 0.4);

        // Helvetica Bold — matches export formatting; normal letter spacing for horizontal readability
        ctx.font = `bold ${fontSize}px Helvetica, Arial, sans-serif`;
        ctx.letterSpacing = '0px';
        ctx.textBaseline = 'middle';

        for (let r = 0; r < rows; r++) {
            const cellCenterY = gridStartY + r * cs + cs / 2;

            if (isColor) {
                const clue = this.project.rowColorClues[r] || [{ count: 0, colorIndex: 0 }];
                const boxGap = Math.max(2, Math.round(fontSize * 0.35)); // clear inter-entry gap
                const boxW = spacing - boxGap;
                const boxH = Math.min(cs * 0.82, spacing * 0.9);
                ctx.textAlign = 'center';

                for (let i = clue.length - 1; i >= 0; i--) {
                    const entry = clue[i];
                    if (entry.count === 0) continue;
                    const cx = offsetX + this.clueLeftWidth - pad - spacing * 0.5 - (clue.length - 1 - i) * spacing;
                    const color = this.project.palette[entry.colorIndex];
                    if (color) {
                        ctx.fillStyle = color.hex;
                        ctx.fillRect(cx - boxW / 2, cellCenterY - boxH / 2, boxW, boxH);
                        const yiq = (parseInt(color.hex.replace('#', '').substr(0,2), 16)*299 + parseInt(color.hex.replace('#', '').substr(2,2), 16)*587 + parseInt(color.hex.replace('#', '').substr(4,2), 16)*114)/1000;
                        if (yiq >= 220) {
                            ctx.strokeStyle = '#cccccc';
                            ctx.lineWidth = 0.5;
                            ctx.strokeRect(cx - boxW / 2, cellCenterY - boxH / 2, boxW, boxH);
                        }
                        ctx.fillStyle = yiq >= 128 ? '#000000' : '#ffffff';
                    } else {
                        ctx.fillStyle = this.colors.clueText;
                    }
                    ctx.fillText(entry.count.toString(), cx, cellCenterY);
                }
            } else {
                const clue = this.project.rowClues[r] || [0];
                ctx.textAlign = 'right';
                ctx.fillStyle = this.colors.clueText;
                let currentX = offsetX + this.clueLeftWidth - pad;
                for (let i = clue.length - 1; i >= 0; i--) {
                    const clueStr = clue[i].toString();
                    ctx.fillText(clueStr, currentX, cellCenterY);
                    const clueWidth = ctx.measureText(clueStr).width;
                    const gap = fontSize * 0.45;
                    currentX -= (clueWidth + gap);
                }
            }
        }
    }

    _drawColClues(ctx, gridStartX, offsetY, cs, cols) {
        const isColor = this.project.isColorMode && Array.isArray(this.project.colColorClues) && this.project.colColorClues.length > 0 &&
            this.project.palette && Object.keys(this.project.palette).length > 2;
        const fontSize = Math.max(4, Math.min(14, cs * 0.5));
        const spacingMult = cs > 10 ? 1.3 : cs > 6 ? 1.15 : 1.0;
        const spacing = fontSize * spacingMult;
        const pad = Math.max(2, fontSize * 0.3);

        // Helvetica Bold with tight letter tracking — matches export column stack formatting
        ctx.font = `bold ${fontSize}px Helvetica, Arial, sans-serif`;
        ctx.letterSpacing = '-0.05em';
        ctx.textAlign = 'center';

        for (let c = 0; c < cols; c++) {
            const cellCenterX = gridStartX + c * cs + cs / 2;

            if (isColor) {
                const clue = this.project.colColorClues[c] || [{ count: 0, colorIndex: 0 }];
                const boxW = Math.min(cs * 0.82, fontSize * 1.3);
                const boxH = spacing - 2;
                ctx.textBaseline = 'middle';

                for (let i = clue.length - 1; i >= 0; i--) {
                    const entry = clue[i];
                    if (entry.count === 0) continue;
                    const cy = offsetY + this.clueTopHeight - pad - spacing * 0.5 - (clue.length - 1 - i) * spacing;
                    const color = this.project.palette[entry.colorIndex];
                    if (color) {
                        ctx.fillStyle = color.hex;
                        ctx.fillRect(cellCenterX - boxW / 2, cy - boxH / 2, boxW, boxH);
                        const yiq = (parseInt(color.hex.replace('#', '').substr(0,2), 16)*299 + parseInt(color.hex.replace('#', '').substr(2,2), 16)*587 + parseInt(color.hex.replace('#', '').substr(4,2), 16)*114)/1000;
                        if (yiq >= 220) {
                            ctx.strokeStyle = '#cccccc';
                            ctx.lineWidth = 0.5;
                            ctx.strokeRect(cellCenterX - boxW / 2, cy - boxH / 2, boxW, boxH);
                        }
                        ctx.fillStyle = yiq >= 128 ? '#000000' : '#ffffff';
                    } else {
                        ctx.fillStyle = this.colors.clueText;
                    }
                    ctx.fillText(entry.count.toString(), cellCenterX, cy);
                }
            } else {
                const clue = this.project.colClues[c] || [0];
                ctx.textBaseline = 'bottom';
                ctx.fillStyle = this.colors.clueText;
                for (let i = clue.length - 1; i >= 0; i--) {
                    const y = offsetY + this.clueTopHeight - pad - (clue.length - 1 - i) * spacing;
                    ctx.fillText(clue[i].toString(), cellCenterX, y);
                }
            }
        }
    }

    /**
     * Convert screen coordinates to grid cell
     */
    screenToGrid(screenX, screenY) {
        const rect = this.canvas.getBoundingClientRect();
        const screenLocalX = screenX - rect.left;
        const screenLocalY = screenY - rect.top;

        if (!this._gridStartX) return null;

        const cs = this._cellSizeZoomed;
        const col = Math.floor((screenLocalX - this._gridStartX) / cs);
        const row = Math.floor((screenLocalY - this._gridStartY) / cs);

        const { cols, rows } = this.project.getGridDimensions();
        if (col >= 0 && col < cols && row >= 0 && row < rows) {
            // Return x/y for PixelGrid compatibility, and col/row for Nonogram legacy compatibility
            return { col, row, x: col, y: row };
        }
        return null;
    }

    isValidCoord(x, y) {
        const { cols, rows } = this.project.getGridDimensions();
        return x >= 0 && x < cols && y >= 0 && y < rows;
    }

    // --- Interactive Tool Overlays ---

    setPreviewPixels(pixels) {
        this.previewPixels = pixels; // Array of {x, y}
        this.render();
    }

    clearPreviewPixels() {
        this.previewPixels = null;
        this.floatingBuffer = null;
        this.floatingOriginX = 0;
        this.floatingOriginY = 0;
        this.render();
    }

    setFloatingBuffer(buffer, x, y) {
        this.floatingBuffer = buffer;
        this.floatingOriginX = x;
        this.floatingOriginY = y;
    }

    setSelectionBox(start, end) {
        this.dragSelectionBox = { start, end };
        this.render();
    }

    clearSelectionBox() {
        this.dragSelectionBox = null;
        this.render();
    }

    _drawOverlays(ctx, gridStartX, gridStartY, cs) {
        if (!this.project) return;
        const getScreenPos = (gx, gy) => ({
            x: gridStartX + (gx * cs),
            y: gridStartY + (gy * cs)
        });

        // 1. Draw Drag Selection Box
        if (this.dragSelectionBox && this.dragSelectionBox.start && this.dragSelectionBox.end) {
            const { start, end } = this.dragSelectionBox;
            const x1 = Math.min(start.x, end.x);
            const y1 = Math.min(start.y, end.y);
            const x2 = Math.max(start.x, end.x);
            const y2 = Math.max(start.y, end.y);

            const sX = gridStartX + (x1 * cs);
            const sY = gridStartY + (y1 * cs);
            const width = ((x2 - x1) + 1) * cs;
            const height = ((y2 - y1) + 1) * cs;

            ctx.save();
            ctx.strokeStyle = '#00FFFF';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(sX, sY, width, height);
            ctx.fillStyle = 'rgba(0, 255, 255, 0.1)';
            ctx.fillRect(sX, sY, width, height);
            ctx.restore();
        }

        // 2. Draw Active Selection Outline
        if (this.project.selectionManager && this.project.selectionManager.hasSelection()) {
            ctx.save();
            ctx.strokeStyle = '#00FF00';
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 4]);
            this.project.selectionManager.selectedPixels.forEach(key => {
                const [gx, gy] = key.split(',').map(Number);
                const pos = getScreenPos(gx, gy);
                ctx.strokeRect(pos.x, pos.y, cs, cs);
            });
            ctx.restore();
        }

        // 3. Draw Preview Pixels (Shape tool dragging)
        if (this.previewPixels && this.previewPixels.length > 0) {
            ctx.fillStyle = this.colors.cellFilled; // Always use black/filled for nonogram
            this.previewPixels.forEach(p => {
                const pos = getScreenPos(p.x, p.y);
                ctx.fillRect(pos.x, pos.y, cs, cs);
            });
        }

        // 4. Draw Floating Selection (Lift & Stamp)
        if (this.floatingBuffer) {
            ctx.fillStyle = this.colors.cellFilled;
            this.floatingBuffer.forEach(p => {
                const gX = this.floatingOriginX + p.relX;
                const gY = this.floatingOriginY + p.relY;
                // Only draw if color was filled (1)
                if (p.colorIndex) {
                    const pos = getScreenPos(gX, gY);
                    ctx.fillRect(pos.x, pos.y, cs, cs);
                }
            });
        }
    }

    setZoom(newZoom) {
        this.zoom = Math.max(0.3, Math.min(5, newZoom));
        this.render();
    }

    zoomIn(factor = 1.2) {
        this.setZoom(this.zoom * factor);
    }

    zoomOut(factor = 1.2) {
        this.setZoom(this.zoom / factor);
    }

    // View mode setter removed as it's no longer needed

    /**
     * Render for print/export at high DPI to an offscreen canvas.
     * @param {string} mode - 'puzzle' (blank) or 'solution' (filled)
     * @param {number} dpi - target DPI (default 300)
     * @returns {HTMLCanvasElement}
     */
    renderForExport(mode = 'puzzle', dpi = 300) {
        const kdp = this.project.getKDPSettings();
        const canvasW = Math.round(kdp.bleedWidth * dpi);
        const canvasH = Math.round(kdp.bleedHeight * dpi);

        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = canvasW;
        exportCanvas.height = canvasH;
        const ctx = exportCanvas.getContext('2d');

        // White background
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvasW, canvasH);

        const { cols, rows } = this.project.getGridDimensions();
        this.project.computeClues();

        // Compute font size for clues
        const safeLeft = (kdp.marginLeft + kdp.bleed) * dpi;
        const safeRight = (kdp.marginRight + kdp.bleed) * dpi;
        const safeTop = (kdp.marginTop + kdp.bleed) * dpi;
        const safeBottom = (kdp.marginBottom + kdp.bleed) * dpi;

        const safeW = canvasW - safeLeft - safeRight;
        const safeH = canvasH - safeTop - safeBottom;

        // No title reserved space
        const titleHeight = 0;
        const availH = safeH;

        // Compute clue dimensions (use colour clue lengths when applicable)
        const isColorExportLayout = this.project.isColorMode &&
            Array.isArray(this.project.rowColorClues) && this.project.rowColorClues.length > 0 &&
            this.project.palette && Object.keys(this.project.palette).length > 2;
        const maxRowClueLen = isColorExportLayout
            ? Math.max(...this.project.rowColorClues.map(c => c.length))
            : Math.max(...this.project.rowClues.map(c => c.length));
        const maxColClueLen = isColorExportLayout
            ? Math.max(...this.project.colColorClues.map(c => c.length))
            : Math.max(...this.project.colClues.map(c => c.length));

        // Cell size: fit grid + clues into available space
        const clueCharW = 1.65; // multiplier for font size
        const clueCharH = 1.4;

        // Iteratively find best cell size
        let cellSize = Math.min(
            (safeW) / (cols + maxRowClueLen * clueCharW + 1),
            (availH) / (rows + maxColClueLen * clueCharH + 1)
        );
        cellSize = Math.floor(cellSize);

        const fontSize = Math.max(8, Math.min(cellSize * 0.45, 18));
        const clueLW = maxRowClueLen * fontSize * clueCharW + 12;
        const clueTH = maxColClueLen * fontSize * clueCharH + 12;

        const gridW = cols * cellSize;
        const gridH = rows * cellSize;
        const totalW = clueLW + gridW;
        const totalH = clueTH + gridH;

        // Center in safe area
        const centeredX = safeLeft + (safeW - totalW) / 2;
        const centeredY = safeTop + titleHeight + (availH - totalH) / 2;
        const gridStartX = centeredX + clueLW;
        const gridStartY = centeredY + clueTH;


        // Clue backgrounds
        ctx.fillStyle = '#f5f5fa';
        ctx.fillRect(centeredX, centeredY, clueLW, clueTH); // corner
        ctx.fillRect(centeredX, gridStartY, clueLW, gridH); // left
        ctx.fillRect(gridStartX, centeredY, gridW, clueTH); // top

        // Grid background
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(gridStartX, gridStartY, gridW, gridH);

        // Draw cells if solution
        if (mode === 'solution') {
            const isColor = this.project.isColorMode && this.project.palette && Object.keys(this.project.palette).length > 2;
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const val = this.project.gridData[r][c];
                    if (isColor ? val > 0 : val === 1) {
                        if (isColor) {
                            const color = this.project.palette[val];
                            ctx.fillStyle = color ? color.hex : '#1a1a2e';
                        } else {
                            ctx.fillStyle = '#1a1a2e';
                        }
                        ctx.fillRect(
                            gridStartX + c * cellSize,
                            gridStartY + r * cellSize,
                            cellSize,
                            cellSize
                        );
                    }
                }
            }
        }

        // Grid lines
        ctx.strokeStyle = '#cccccc';
        ctx.lineWidth = 1;
        for (let c = 0; c <= cols; c++) {
            if (c % 5 === 0) continue;
            ctx.beginPath();
            ctx.moveTo(gridStartX + c * cellSize, gridStartY);
            ctx.lineTo(gridStartX + c * cellSize, gridStartY + gridH);
            ctx.stroke();
        }
        for (let r = 0; r <= rows; r++) {
            if (r % 5 === 0) continue;
            ctx.beginPath();
            ctx.moveTo(gridStartX, gridStartY + r * cellSize);
            ctx.lineTo(gridStartX + gridW, gridStartY + r * cellSize);
            ctx.stroke();
        }

        // Thick lines every 5
        ctx.strokeStyle = '#666666';
        ctx.lineWidth = 3;
        for (let c = 0; c <= cols; c++) {
            if (c % 5 !== 0) continue;
            ctx.beginPath();
            ctx.moveTo(gridStartX + c * cellSize, gridStartY);
            ctx.lineTo(gridStartX + c * cellSize, gridStartY + gridH);
            ctx.stroke();
        }
        for (let r = 0; r <= rows; r++) {
            if (r % 5 !== 0) continue;
            ctx.beginPath();
            ctx.moveTo(gridStartX, gridStartY + r * cellSize);
            ctx.lineTo(gridStartX + gridW, gridStartY + r * cellSize);
            ctx.stroke();
        }

        // Border
        ctx.strokeStyle = '#333333';
        ctx.lineWidth = 4;
        ctx.strokeRect(gridStartX, gridStartY, gridW, gridH);

        // Clue text / boxes
        ctx.font = `600 ${fontSize}px 'Inter', sans-serif`;
        const isColor = this.project.isColorMode && this.project.palette && Object.keys(this.project.palette).length > 2;

        // Row clues
        if (isColor && this.project.rowColorClues && this.project.rowColorClues.length) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const spacing = fontSize * clueCharW;
            const boxW = spacing - 2;
            for (let r = 0; r < rows; r++) {
                const clue = this.project.rowColorClues[r] || [];
                const cy = gridStartY + r * cellSize + cellSize / 2;
                const boxH = Math.min(cellSize * 0.82, spacing * 0.9);
                for (let i = clue.length - 1; i >= 0; i--) {
                    const entry = clue[i];
                    if (entry.count === 0) continue;
                    const cx = centeredX + clueLW - 8 - spacing * 0.5 - (clue.length - 1 - i) * spacing;
                    const color = this.project.palette[entry.colorIndex];
                    if (color) {
                        ctx.fillStyle = color.hex;
                        ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
                        const yiq = (parseInt(color.hex.replace('#', '').substr(0,2), 16)*299 + parseInt(color.hex.replace('#', '').substr(2,2), 16)*587 + parseInt(color.hex.replace('#', '').substr(4,2), 16)*114)/1000;
                        if (yiq >= 220) {
                            ctx.strokeStyle = '#cccccc';
                            ctx.lineWidth = 0.5;
                            ctx.strokeRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
                        }
                        ctx.fillStyle = yiq >= 128 ? '#000000' : '#ffffff';
                    } else {
                        ctx.fillStyle = '#333333';
                    }
                    ctx.fillText(entry.count.toString(), cx, cy);
                }
            }
        } else {
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#333333';
            for (let r = 0; r < rows; r++) {
                const clue = this.project.rowClues[r] || [0];
                const cy = gridStartY + r * cellSize + cellSize / 2;
                let currentX = centeredX + clueLW - 8;
                for (let i = clue.length - 1; i >= 0; i--) {
                    const clueStr = clue[i].toString();
                    ctx.fillText(clueStr, currentX, cy);
                    const clueWidth = ctx.measureText(clueStr).width;
                    const gap = fontSize * 0.45;
                    currentX -= (clueWidth + gap);
                }
            }
        }

        // Column clues
        if (isColor && this.project.colColorClues && this.project.colColorClues.length) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const spacing = fontSize * clueCharH;
            for (let c = 0; c < cols; c++) {
                const clue = this.project.colColorClues[c] || [];
                const cx = gridStartX + c * cellSize + cellSize / 2;
                const boxW = Math.min(cellSize * 0.82, fontSize * 1.3);
                const boxH = spacing - 2;
                for (let i = clue.length - 1; i >= 0; i--) {
                    const entry = clue[i];
                    if (entry.count === 0) continue;
                    const cy = centeredY + clueTH - 6 - spacing * 0.5 - (clue.length - 1 - i) * spacing;
                    const color = this.project.palette[entry.colorIndex];
                    if (color) {
                        ctx.fillStyle = color.hex;
                        ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
                        const yiq = (parseInt(color.hex.replace('#', '').substr(0,2), 16)*299 + parseInt(color.hex.replace('#', '').substr(2,2), 16)*587 + parseInt(color.hex.replace('#', '').substr(4,2), 16)*114)/1000;
                        if (yiq >= 220) {
                            ctx.strokeStyle = '#cccccc';
                            ctx.lineWidth = 0.5;
                            ctx.strokeRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
                        }
                        ctx.fillStyle = yiq >= 128 ? '#000000' : '#ffffff';
                    } else {
                        ctx.fillStyle = '#333333';
                    }
                    ctx.fillText(entry.count.toString(), cx, cy);
                }
            }
        } else {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillStyle = '#333333';
            for (let c = 0; c < cols; c++) {
                const clue = this.project.colClues[c] || [0];
                const cx = gridStartX + c * cellSize + cellSize / 2;
                const spacing = fontSize * clueCharH;
                for (let i = clue.length - 1; i >= 0; i--) {
                    const y = centeredY + clueTH - 6 - (clue.length - 1 - i) * spacing;
                    ctx.fillText(clue[i].toString(), cx, y);
                }
            }
        }

        // Outer border around entire clue+grid area
        ctx.strokeStyle = '#333333';
        ctx.lineWidth = 3;
        ctx.strokeRect(centeredX, centeredY, totalW, totalH);

        return exportCanvas;
    }

    /**
     * Render a tightly-cropped puzzle or solution for high-DPI export. 
     * Avoids the massive memory overhead of rendering a full 8.5x11 page.
     * @param {string} mode - 'puzzle' or 'solution'
     * @param {number} dpi - Target DPI for print quality
     * @param {number} targetWidthInches - Expected width in inches so we can scale cells appropriately
     * @param {number} targetWidthInches - Expected width in inches so we can scale cells appropriately
     * @param {number} forceMaxRowClues - Optional: enforce a set number of row clues for uniform sizing
     * @param {number} forceMaxColClues - Optional: enforce a set number of col clues for uniform sizing
     * @param {number} forceCellSize - Optional: enforce a specific cell size for mathematically identical scales
     * @returns {HTMLCanvasElement}
     */
    renderCroppedExport(mode = 'puzzle', dpi = 300, targetWidthInches = 4, forceMaxRowClues = null, forceMaxColClues = null, forceCellSize = null) {
        this.project.computeClues();

        const { cols, rows } = this.project.getGridDimensions();
        let cellSize;
        let clueLW, clueTH;
        let fontSize = 12;

        if (mode === 'solution') {
            clueLW = 0;
            clueTH = 0;
            if (forceCellSize !== null) {
                cellSize = forceCellSize;
            } else {
                const targetWidthPx = targetWidthInches * dpi;
                cellSize = Math.max(5, Math.floor(targetWidthPx / cols));
            }
        } else {
            const isColorCropLayout = this.project.isColorMode &&
                Array.isArray(this.project.rowColorClues) && this.project.rowColorClues.length > 0 &&
                this.project.palette && Object.keys(this.project.palette).length > 2;
            const maxRowClueLen = forceMaxRowClues !== null ? forceMaxRowClues
                : isColorCropLayout ? Math.max(...this.project.rowColorClues.map(c => c.length))
                : (this.project.rowClues.length ? Math.max(...this.project.rowClues.map(c => c.length)) : 1);
            const maxColClueLen = forceMaxColClues !== null ? forceMaxColClues
                : isColorCropLayout ? Math.max(...this.project.colColorClues.map(c => c.length))
                : (this.project.colClues.length ? Math.max(...this.project.colClues.map(c => c.length)) : 1);

            const clueCharW = 1.65;
            const clueCharH = 1.3;

            const BASELINE_STACK = 15;
            const ptFontSize = Math.max(14, Math.round(5.5 * (dpi / 72)));
            fontSize = maxColClueLen <= BASELINE_STACK
                ? ptFontSize
                : Math.max(10, Math.round(ptFontSize * BASELINE_STACK / maxColClueLen));
            
            if (forceCellSize !== null) {
                cellSize = forceCellSize;
                const padX = 16 + 6;
                const padY = 12 + 6;
                const exactClues = this._calculateExactClueDimensions(null, fontSize, cellSize, isColorCropLayout, padX, padY);
                clueLW = exactClues.clueLeftWidth;
                clueTH = exactClues.clueTopHeight;
            } else {
                // Estimate first
                const estimatedTotalCols = cols + maxRowClueLen * clueCharW;
                const targetWidthPx = targetWidthInches * dpi;
                cellSize = Math.max(5, Math.floor(targetWidthPx / estimatedTotalCols));
                const padX = 16 + 6;
                const padY = 12 + 6;
                const exactClues = this._calculateExactClueDimensions(null, fontSize, cellSize, isColorCropLayout, padX, padY);
                clueLW = exactClues.clueLeftWidth;
                clueTH = exactClues.clueTopHeight;

                // Adjust cell size so that clueLW + cols * cellSize matches the targetWidthPx exactly
                cellSize = Math.max(5, Math.floor((targetWidthPx - clueLW) / cols));
            }
        }

        const gridW = cols * cellSize;
        const gridH = rows * cellSize;
        const totalW = clueLW + gridW;
        const totalH = clueTH + gridH;

        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = totalW;
        exportCanvas.height = totalH;
        const ctx = exportCanvas.getContext('2d');

        // Solid white background for JPEG/flattening
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, totalW, totalH);

        // Backgrounds
        ctx.fillStyle = '#ffffff'; // White background for print
        ctx.fillRect(0, 0, totalW, totalH);

        // Clue backgrounds
        if (mode !== 'solution') {
            ctx.fillStyle = '#f5f5fa';
            ctx.fillRect(0, 0, clueLW, clueTH); // corner
            ctx.fillRect(0, clueTH, clueLW, gridH); // left
            ctx.fillRect(clueLW, 0, gridW, clueTH); // top
        }

        // Grid background
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(clueLW, clueTH, gridW, gridH);

        // Draw cells if solution
        if (mode === 'solution') {
            const isColor = this.project.isColorMode && this.project.palette && Object.keys(this.project.palette).length > 2;
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    if (!this.project.gridData[r]) continue;
                    const val = this.project.gridData[r][c];
                    if (isColor ? val > 0 : val === 1) {
                        if (isColor) {
                            const color = this.project.palette[val];
                            ctx.fillStyle = color ? color.hex : '#1a1a2e';
                        } else {
                            ctx.fillStyle = '#1a1a2e';
                        }
                        ctx.fillRect(clueLW + c * cellSize, clueTH + r * cellSize, cellSize, cellSize);
                    }
                }
            }
        }

        // Grid lines — extend into clue areas for separator lines
        ctx.strokeStyle = '#cccccc';
        ctx.lineWidth = Math.max(1, Math.floor(cellSize / 20));
        for (let c = 0; c <= cols; c++) {
            if (c % 5 === 0) continue;
            const x = clueLW + c * cellSize;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, clueTH + gridH);
            ctx.stroke();
        }
        for (let r = 0; r <= rows; r++) {
            if (r % 5 === 0) continue;
            const y = clueTH + r * cellSize;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(clueLW + gridW, y);
            ctx.stroke();
        }

        // Thick lines every 5 — extend into clue areas
        ctx.strokeStyle = '#666666';
        ctx.lineWidth = Math.max(2, Math.floor(cellSize / 10));
        for (let c = 0; c <= cols; c++) {
            if (c % 5 !== 0) continue;
            const x = clueLW + c * cellSize;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, clueTH + gridH);
            ctx.stroke();
        }
        for (let r = 0; r <= rows; r++) {
            if (r % 5 !== 0) continue;
            const y = clueTH + r * cellSize;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(clueLW + gridW, y);
            ctx.stroke();
        }

        // Border around grid
        ctx.strokeStyle = '#333333';
        ctx.lineWidth = Math.max(3, Math.floor(cellSize / 6));
        ctx.strokeRect(clueLW, clueTH, gridW, gridH);

        // Border around whole thing
        if (mode !== 'solution') {
            ctx.strokeRect(1, 1, totalW - 2, totalH - 2);
        }


        if (mode !== 'solution') {
            // Clue text / boxes
            // Helvetica Bold, 5.5pt print size, tight letter spacing (-74 Canva ≈ -0.05em)
            ctx.font = `bold ${fontSize}px Helvetica, Arial, sans-serif`;
            ctx.letterSpacing = `${Math.round(fontSize * -0.05)}px`;
            // Row clues (left) — horizontal boxes, reset letter spacing for clarity
            // Wider inter-box gap: makes "2 2" (two boxes) visually distinct from "22" (one 2-digit box)
            ctx.letterSpacing = '0px';
            const isColorCropLayout = this.project.isColorMode &&
                Array.isArray(this.project.rowColorClues) && this.project.rowColorClues.length > 0 &&
                this.project.palette && Object.keys(this.project.palette).length > 2;
            const clueCharW = 1.65;
            const clueCharH = 1.3;
            if (isColorCropLayout && this.project.rowColorClues && this.project.rowColorClues.length) {
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const spacing = fontSize * clueCharW; // row clue boxes are horizontal
                const boxGap = Math.max(6, Math.round(fontSize * 0.35)); // clear inter-entry gap
                const boxW = spacing - boxGap;
                for (let r = 0; r < rows; r++) {
                    const clue = this.project.rowColorClues[r] || [];
                    const cy = clueTH + r * cellSize + cellSize / 2;
                    const boxH = Math.min(cellSize * 0.82, spacing * 0.9);
                    for (let i = clue.length - 1; i >= 0; i--) {
                        const entry = clue[i];
                        if (entry.count === 0) continue;
                        const cx = clueLW - 16 - spacing * 0.5 - (clue.length - 1 - i) * spacing;
                        const color = this.project.palette[entry.colorIndex];
                        if (color) {
                            ctx.fillStyle = color.hex;
                            ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
                            const yiq = (parseInt(color.hex.replace('#', '').substr(0,2), 16)*299 + parseInt(color.hex.replace('#', '').substr(2,2), 16)*587 + parseInt(color.hex.replace('#', '').substr(4,2), 16)*114)/1000;
                            if (yiq >= 220) {
                                ctx.strokeStyle = '#cccccc';
                                ctx.lineWidth = 0.5;
                                ctx.strokeRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
                            }
                            ctx.fillStyle = yiq >= 128 ? '#000000' : '#ffffff';
                        } else {
                            ctx.fillStyle = '#333333';
                        }
                        ctx.fillText(entry.count.toString(), cx, cy);
                    }
                }
            } else {
                ctx.textAlign = 'right';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = '#333333';
                for (let r = 0; r < rows; r++) {
                    const clue = this.project.rowClues[r] || [0];
                    const cy = clueTH + r * cellSize + cellSize / 2;
                    const rightPad = 16;
                    let currentX = clueLW - rightPad;
                    for (let i = clue.length - 1; i >= 0; i--) {
                        const clueStr = clue[i].toString();
                        ctx.fillText(clueStr, currentX, cy);
                        const clueWidth = ctx.measureText(clueStr).width;
                        const gap = fontSize * 0.45;
                        currentX -= (clueWidth + gap);
                    }
                }
            }

            // Column clues (top) — vertical stacks, restore tight letter spacing
            ctx.letterSpacing = `${Math.round(fontSize * -0.05)}px`;
            if (isColorCropLayout && this.project.colColorClues && this.project.colColorClues.length) {
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const spacing = fontSize * clueCharH; // 0.9 line spacing for vertical col stack
                for (let c = 0; c < cols; c++) {
                    const clue = this.project.colColorClues[c] || [];
                    const cx = clueLW + c * cellSize + cellSize / 2;
                    const boxW = Math.min(cellSize * 0.82, fontSize * 1.3);
                    const boxH = spacing - 2;
                    for (let i = clue.length - 1; i >= 0; i--) {
                        const entry = clue[i];
                        if (entry.count === 0) continue;
                        const cy = clueTH - 12 - spacing * 0.5 - (clue.length - 1 - i) * spacing;
                        const color = this.project.palette[entry.colorIndex];
                        if (color) {
                            ctx.fillStyle = color.hex;
                            ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
                            const yiq = (parseInt(color.hex.replace('#', '').substr(0,2), 16)*299 + parseInt(color.hex.replace('#', '').substr(2,2), 16)*587 + parseInt(color.hex.replace('#', '').substr(4,2), 16)*114)/1000;
                            if (yiq >= 220) {
                                ctx.strokeStyle = '#cccccc';
                                ctx.lineWidth = 0.5;
                                ctx.strokeRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
                            }
                            ctx.fillStyle = yiq >= 128 ? '#000000' : '#ffffff';
                        } else {
                            ctx.fillStyle = '#333333';
                        }
                        ctx.fillText(entry.count.toString(), cx, cy);
                    }
                }
            } else {
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.fillStyle = '#333333';
                for (let c = 0; c < cols; c++) {
                    const clue = this.project.colClues[c] || [0];
                    const cx = clueLW + c * cellSize + cellSize / 2;
                    const spacing = fontSize * clueCharH;
                    const bottomPad = 12;
                    for (let i = clue.length - 1; i >= 0; i--) {
                        const y = clueTH - bottomPad - (clue.length - 1 - i) * spacing;
                        ctx.fillText(clue[i].toString(), cx, y);
                    }
                }
            }
        }

        return exportCanvas;
    }

    /**
     * Render a tightly-cropped thumbnail of the solution including clues.
     * This makes dashboard previews look much clearer and matches actual puzzled design.
     * @returns {HTMLCanvasElement}
     */
    renderThumbnail() {
        this.project.computeClues();

        const { cols, rows } = this.project.getGridDimensions();
        const isColorThumbLayout = this.project.isColorMode &&
            Array.isArray(this.project.rowColorClues) && this.project.rowColorClues.length > 0;
        const maxRowClueLen = isColorThumbLayout
            ? Math.max(...this.project.rowColorClues.map(c => c.length))
            : (this.project.rowClues.length ? Math.max(...this.project.rowClues.map(c => c.length)) : 1);
        const maxColClueLen = isColorThumbLayout
            ? Math.max(...this.project.colColorClues.map(c => c.length))
            : (this.project.colClues.length ? Math.max(...this.project.colClues.map(c => c.length)) : 1);

        // Base cell dimension — increased for better clarity on dashboard
        const clueCharW = 1.65;
        const clueCharH = 1.3;
        const cellSize = 16;
        const fontSize = 10;
        const padX = 8 + 6;
        const padY = 6 + 6;
        const exactClues = this._calculateExactClueDimensions(null, fontSize, cellSize, isColorThumbLayout, padX, padY);
        const clueLW = exactClues.clueLeftWidth;
        const clueTH = exactClues.clueTopHeight;

        const gridW = cols * cellSize;
        const gridH = rows * cellSize;
        const totalW = clueLW + gridW;
        const totalH = clueTH + gridH;

        const thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = totalW;
        thumbCanvas.height = totalH;
        const ctx = thumbCanvas.getContext('2d');

        // Backgrounds
        ctx.fillStyle = this.colors.clueBg || '#f5f5fa';
        ctx.fillRect(0, 0, totalW, totalH);

        ctx.fillStyle = this.colors.gridBg || '#ffffff';
        ctx.fillRect(clueLW, clueTH, gridW, gridH);

        // Draw cells
        const isColorThumb = this.project.isColorMode && this.project.palette && Object.keys(this.project.palette).length > 2;
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (!this.project.gridData[r]) continue;
                const val = this.project.gridData[r][c];
                if (isColorThumb ? val > 0 : val === 1) {
                    if (isColorThumb) {
                        const color = this.project.palette[val];
                        ctx.fillStyle = color ? color.hex : (this.colors.cellFilled || '#1a1a2e');
                    } else {
                        ctx.fillStyle = this.colors.cellFilled || '#1a1a2e';
                    }
                    ctx.fillRect(clueLW + c * cellSize, clueTH + r * cellSize, cellSize, cellSize);
                }
            }
        }

        // Internal lines (Thin)
        ctx.strokeStyle = this.colors.gridLine || '#cccccc';
        ctx.lineWidth = 1;
        for (let c = 0; c <= cols; c++) {
            if (c % 5 === 0) continue;
            const x = clueLW + c * cellSize;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, clueTH + gridH);
            ctx.stroke();
        }
        for (let r = 0; r <= rows; r++) {
            if (r % 5 === 0) continue;
            const y = clueTH + r * cellSize;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(clueLW + gridW, y);
            ctx.stroke();
        }

        // Major blocks (Thick lines every 5 cells)
        ctx.strokeStyle = this.colors.gridLineThick || '#666666';
        ctx.lineWidth = 2.5;
        for (let c = 0; c <= cols; c++) {
            if (c % 5 !== 0) continue;
            const x = clueLW + c * cellSize;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, clueTH + gridH);
            ctx.stroke();
        }
        for (let r = 0; r <= rows; r++) {
            if (r % 5 !== 0) continue;
            const y = clueTH + r * cellSize;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(clueLW + gridW, y);
            ctx.stroke();
        }

        // Outline borders
        ctx.strokeStyle = this.colors.gridBorder || '#333333';
        ctx.lineWidth = 4;
        ctx.strokeRect(clueLW, clueTH, gridW, gridH);
        ctx.strokeRect(2, 2, totalW - 4, totalH - 4);

        // Clue text / boxes
        ctx.font = `bold ${fontSize}px 'Inter', system-ui, sans-serif`;
        const isColorThumbClue = this.project.isColorMode && this.project.palette && Object.keys(this.project.palette).length > 2;

        // Draw row clues (left)
        if (isColorThumbClue && this.project.rowColorClues && this.project.rowColorClues.length) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const spacing = fontSize * clueCharW;
            const boxW = spacing - 2;
            for (let r = 0; r < rows; r++) {
                const clue = this.project.rowColorClues[r] || [];
                const cy = clueTH + r * cellSize + cellSize / 2;
                const boxH = Math.min(cellSize * 0.82, spacing * 0.9);
                for (let i = clue.length - 1; i >= 0; i--) {
                    const entry = clue[i];
                    if (entry.count === 0) continue;
                    const cx = clueLW - 8 - spacing * 0.5 - (clue.length - 1 - i) * spacing;
                    const color = this.project.palette[entry.colorIndex];
                    if (color) {
                        ctx.fillStyle = color.hex;
                        ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
                        ctx.fillStyle = this._contrastColor(color.hex);
                    } else {
                        ctx.fillStyle = this.colors.clueText || '#333333';
                    }
                    ctx.fillText(entry.count.toString(), cx, cy);
                }
            }
        } else {
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = this.colors.clueText || '#333333';
            for (let r = 0; r < rows; r++) {
                const clue = this.project.rowClues[r] || [0];
                const cy = clueTH + r * cellSize + cellSize / 2;
                const rightPad = 8;
                let currentX = clueLW - rightPad;
                for (let i = clue.length - 1; i >= 0; i--) {
                    const clueStr = clue[i].toString();
                    ctx.fillText(clueStr, currentX, cy);
                    const clueWidth = ctx.measureText(clueStr).width;
                    const gap = fontSize * 0.45;
                    currentX -= (clueWidth + gap);
                }
            }
        }

        // Draw col clues (top)
        if (isColorThumbClue && this.project.colColorClues && this.project.colColorClues.length) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const spacing = fontSize * clueCharH;
            for (let c = 0; c < cols; c++) {
                const clue = this.project.colColorClues[c] || [];
                const cx = clueLW + c * cellSize + cellSize / 2;
                const boxW = Math.min(cellSize * 0.82, fontSize * 1.3);
                const boxH = spacing - 2;
                for (let i = clue.length - 1; i >= 0; i--) {
                    const entry = clue[i];
                    if (entry.count === 0) continue;
                    const cy = clueTH - 6 - spacing * 0.5 - (clue.length - 1 - i) * spacing;
                    const color = this.project.palette[entry.colorIndex];
                    if (color) {
                        ctx.fillStyle = color.hex;
                        ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
                        ctx.fillStyle = this._contrastColor(color.hex);
                    } else {
                        ctx.fillStyle = this.colors.clueText || '#333333';
                    }
                    ctx.fillText(entry.count.toString(), cx, cy);
                }
            }
        } else {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillStyle = this.colors.clueText || '#333333';
            for (let c = 0; c < cols; c++) {
                const clue = this.project.colClues[c] || [0];
                const cx = clueLW + c * cellSize + cellSize / 2;
                const spacing = fontSize * clueCharH;
                const bottomPad = 6;
                for (let i = clue.length - 1; i >= 0; i--) {
                    const y = clueTH - bottomPad - (clue.length - 1 - i) * spacing;
                    ctx.fillText(clue[i].toString(), cx, y);
                }
            }
        }

        return thumbCanvas;
    }
}
