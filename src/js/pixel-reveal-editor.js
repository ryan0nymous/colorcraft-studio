import { PixelRevealProject, SYMBOL_ORDER, SYMBOL_LABELS } from './models/PixelRevealProject.js';
import { PixelRevealRenderer } from './pixelreveal/PixelRevealRenderer.js';
import { PixelRevealExporter } from './pixelreveal/PixelRevealExporter.js';
import { PixelRevealImporter } from './pixelreveal/PixelRevealImporter.js';
import { storage } from './storage/ProjectStorage.js';

/**
 * Pixel Reveal Editor — Main controller
 * Monochrome / duotone symbol-shaded "pixel reveal" coloring pages.
 */
class PixelRevealEditor {
    constructor() {
        this.project = null;
        this.renderer = null;
        this.currentTool = 'paint'; // 'paint' | 'erase' | 'fill' | 'eyedropper'
        this.isSaving = false;
        this.isPainting = false;
        this.isPanning = false;
        this.spaceDown = false;
        this.panStart = null;
        this.pendingImportFile = null;

        this.undoStack = [];
        this.redoStack = [];

        this.init();
    }

    async init() {
        try {
            await storage.init();
            await this.loadProject();
            if (!this.project) return; // redirected away
            this.setupCanvas();
            this.setupHeaderListeners();
            this.setupToolListeners();
            this.setupSidebarListeners();
            this.setupImportListeners();
            this.setupExportListeners();
            this.setupCanvasListeners();
            this.renderLevelList();
            this.syncSettingsUI();
            this.syncCropAdjustBtn();
            this.renderer.fitToView();
            this.render();
            console.log('[PixelRevealEditor] Initialized');
        } catch (error) {
            console.error('[PixelRevealEditor] Init failed:', error);
        }
    }

    async loadProject() {
        try {
            const workspace = await storage.getOrCreateWorkspace();
            if (!workspace) {
                alert('Failed to load workspace');
                window.location.href = './';
                return;
            }

            const type = workspace.workspaceType || workspace.type || 'pixel';
            if (type === 'pixel') { window.location.replace('editor.html'); return; }
            if (type === 'vector') { window.location.replace('vector-editor.html'); return; }
            if (type === 'nonogram') { window.location.replace('nonogram-editor.html'); return; }
            if (type === 'chess') { window.location.replace('chess-editor.html'); return; }

            this.project = new PixelRevealProject(workspace);
            this.project.workspaceId = workspace?.id || storage.getActiveWorkspaceId();

            const workspaceTitleInput = document.getElementById('workspaceTitleInput');
            if (workspaceTitleInput && workspace) {
                workspaceTitleInput.value = workspace.workspaceName || workspace.name || 'New Workspace';
            }
        } catch (error) {
            console.error('[PixelRevealEditor] Failed to load:', error);
            this.project = new PixelRevealProject();
        }

        const puzzleTitle = document.getElementById('puzzleTitleInput');
        if (puzzleTitle) puzzleTitle.value = this.project.name || '';
    }

    setupCanvas() {
        const canvas = document.getElementById('pixelRevealCanvas');
        this.renderer = new PixelRevealRenderer(canvas, this.project);

        const resize = () => {
            const wrapper = document.getElementById('canvasWrapper');
            if (wrapper) {
                canvas.style.width = '100%';
                canvas.style.height = '100%';
            }
            this.render();
        };
        window.addEventListener('resize', resize);
        resize();
    }

    render() {
        if (this.renderer) this.renderer.render();
        const zoomLevel = document.getElementById('zoomLevel');
        if (zoomLevel && this.renderer) {
            zoomLevel.textContent = `${Math.round(this.renderer.zoom * 100)}%`;
        }
        this.updateUsageCounts();
    }

    // ------------------------------------------------------------------
    // Undo / redo
    // ------------------------------------------------------------------
    pushUndo() {
        this.undoStack.push(JSON.stringify(this.project.gridData));
        if (this.undoStack.length > 60) this.undoStack.shift();
        this.redoStack = [];
    }

    undo() {
        if (!this.undoStack.length) return;
        this.redoStack.push(JSON.stringify(this.project.gridData));
        this.project.gridData = JSON.parse(this.undoStack.pop());
        this.render();
    }

    redo() {
        if (!this.redoStack.length) return;
        this.undoStack.push(JSON.stringify(this.project.gridData));
        this.project.gridData = JSON.parse(this.redoStack.pop());
        this.render();
    }

    // ------------------------------------------------------------------
    // Header
    // ------------------------------------------------------------------
    setupHeaderListeners() {
        document.getElementById('saveBtn')?.addEventListener('click', () => this.save());
        document.getElementById('saveAsNewBtn')?.addEventListener('click', () => this.saveAsNew());
        document.getElementById('undoBtn')?.addEventListener('click', () => this.undo());
        document.getElementById('redoBtn')?.addEventListener('click', () => this.redo());

        // Header Export — reveal the right-sidebar export section
        document.getElementById('exportBtn')?.addEventListener('click', () => {
            document.getElementById('sidebarRight')?.classList.remove('collapsed');
            const body = document.getElementById('exportBody');
            body?.classList.remove('hidden');
            body?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });

        // View mode segmented control
        document.querySelectorAll('[data-viewmode]').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('[data-viewmode]').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.renderer.viewMode = btn.dataset.viewmode;
                this.render();
            });
        });

        // Workspace rename
        const wsInput = document.getElementById('workspaceTitleInput');
        wsInput?.addEventListener('change', async () => {
            const newName = wsInput.value.trim();
            if (!newName) return;
            try {
                await storage.renameWorkspace(storage.getActiveWorkspaceId(), newName);
                this.project.workspaceName = newName;
            } catch (e) { console.warn('Rename failed', e); }
        });

        // Puzzle title — also re-renders so the title on the canvas page updates live
        document.getElementById('puzzleTitleInput')?.addEventListener('input', (e) => {
            this.project.name = e.target.value;
            this.render();
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
            if (e.code === 'Space') { this.spaceDown = true; e.preventDefault(); }
            if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); this.undo(); return; }
            if (e.ctrlKey && e.key.toLowerCase() === 'y') { e.preventDefault(); this.redo(); return; }
            if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); this.save(); return; }
            const toolKeys = { p: 'paint', e: 'erase', f: 'fill', i: 'eyedropper' };
            const t = toolKeys[e.key.toLowerCase()];
            if (t) this.selectTool(t);
            // Number keys select levels (0 = blank)
            const num = parseInt(e.key, 10);
            if (!isNaN(num) && num < this.project.levels.length) {
                this.selectLevel(num);
            }
        });
        document.addEventListener('keyup', (e) => {
            if (e.code === 'Space') this.spaceDown = false;
        });
    }

    selectTool(tool) {
        this.currentTool = tool;
        document.querySelectorAll('#toolbar .tool-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.tool === tool);
        });
    }

    setupToolListeners() {
        document.querySelectorAll('#toolbar .tool-btn').forEach(btn => {
            btn.addEventListener('click', () => this.selectTool(btn.dataset.tool));
        });

        // Zoom controls
        document.getElementById('zoomInBtn')?.addEventListener('click', () => {
            this.renderer.zoom = Math.min(5, this.renderer.zoom * 1.2);
            this.render();
        });
        document.getElementById('zoomOutBtn')?.addEventListener('click', () => {
            this.renderer.zoom = Math.max(0.3, this.renderer.zoom / 1.2);
            this.render();
        });
        document.getElementById('zoomFitBtn')?.addEventListener('click', () => {
            this.renderer.fitToView();
            this.render();
        });
    }

    // ------------------------------------------------------------------
    // Canvas interaction
    // ------------------------------------------------------------------
    setupCanvasListeners() {
        const canvas = this.renderer.canvas;

        const getPos = (e) => {
            const rect = canvas.getBoundingClientRect();
            return { mx: e.clientX - rect.left, my: e.clientY - rect.top };
        };

        canvas.addEventListener('mousedown', (e) => {
            const { mx, my } = getPos(e);
            if (e.button === 1 || this.spaceDown) {
                this.isPanning = true;
                this.panStart = { mx, my, panX: this.renderer.panX, panY: this.renderer.panY };
                e.preventDefault();
                return;
            }
            if (e.button !== 0 && e.button !== 2) return;
            const cell = this.renderer.screenToCell(mx, my);
            if (!cell) return;

            if (this.currentTool === 'eyedropper') {
                this.selectLevel(this.project.getCell(cell.x, cell.y));
                return;
            }
            if (this.currentTool === 'fill') {
                this.pushUndo();
                const target = e.button === 2 ? 0 : this.project.currentLevelIndex;
                this.floodFill(cell.x, cell.y, target);
                this.render();
                return;
            }

            this.pushUndo();
            this.isPainting = true;
            this.paintValue = (this.currentTool === 'erase' || e.button === 2) ? 0 : this.project.currentLevelIndex;
            this.project.setCell(cell.x, cell.y, this.paintValue);
            this.render();
        });

        canvas.addEventListener('mousemove', (e) => {
            const { mx, my } = getPos(e);
            if (this.isPanning && this.panStart) {
                this.renderer.panX = this.panStart.panX + (mx - this.panStart.mx);
                this.renderer.panY = this.panStart.panY + (my - this.panStart.my);
                this.render();
                return;
            }
            const cell = this.renderer.screenToCell(mx, my);
            this.renderer.hoverCell = cell;
            if (this.isPainting && cell) {
                this.project.setCell(cell.x, cell.y, this.paintValue);
            }
            this.render();
        });

        const stop = () => { this.isPainting = false; this.isPanning = false; this.panStart = null; };
        canvas.addEventListener('mouseup', stop);
        canvas.addEventListener('mouseleave', () => { stop(); this.renderer.hoverCell = null; this.render(); });
        canvas.addEventListener('contextmenu', (e) => e.preventDefault());

        canvas.addEventListener('wheel', (e) => {
            if (!e.ctrlKey) return;
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
            this.renderer.zoom = Math.max(0.3, Math.min(5, this.renderer.zoom * factor));
            this.render();
        }, { passive: false });

        // ── Drag-and-drop image import (whole canvas area, like nonogram) ──
        const canvasContainer = document.querySelector('.canvas-container');
        if (canvasContainer) {
            canvasContainer.addEventListener('dragover', (e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                canvasContainer.style.outline = '3px dashed var(--color-primary, #7c3aed)';
                canvasContainer.style.outlineOffset = '-3px';
            });
            canvasContainer.addEventListener('dragleave', (e) => {
                e.preventDefault();
                canvasContainer.style.outline = '';
                canvasContainer.style.outlineOffset = '';
            });
            canvasContainer.addEventListener('drop', (e) => {
                e.preventDefault();
                canvasContainer.style.outline = '';
                canvasContainer.style.outlineOffset = '';
                const files = e.dataTransfer?.files;
                if (files) {
                    for (let i = 0; i < files.length; i++) {
                        if (files[i].type.startsWith('image/')) {
                            this.handleImageFile(files[i]);
                            return;
                        }
                    }
                }
            });
        }

        // Paste image from clipboard
        document.addEventListener('paste', (e) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            for (const item of items) {
                if (item.type.startsWith('image/')) {
                    const file = item.getAsFile();
                    if (file) this.handleImageFile(file);
                    return;
                }
            }
        });
    }

    floodFill(sx, sy, target) {
        const { cols, rows } = this.project.getGridDimensions();
        const source = this.project.getCell(sx, sy);
        if (source === target) return;
        const stack = [[sx, sy]];
        while (stack.length) {
            const [x, y] = stack.pop();
            if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
            if (this.project.gridData[y][x] !== source) continue;
            this.project.gridData[y][x] = target;
            stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
        }
    }

    // ------------------------------------------------------------------
    // Sidebar: shading legend / settings
    // ------------------------------------------------------------------
    selectLevel(index) {
        this.project.currentLevelIndex = index;
        document.querySelectorAll('.level-row').forEach(row => {
            row.classList.toggle('active', parseInt(row.dataset.index, 10) === index);
        });
    }

    renderLevelList() {
        const list = document.getElementById('levelList');
        if (!list) return;
        list.innerHTML = '';

        this.project.levels.forEach((level, i) => {
            const row = document.createElement('div');
            row.className = `level-row ${i === this.project.currentLevelIndex ? 'active' : ''}`;
            row.dataset.index = i;

            if (i === 0) {
                // Empty level — no symbol, no color, never printed
                row.innerHTML = `
                    <span class="level-num">–</span>
                    <canvas class="level-symbol-preview" width="28" height="28"></canvas>
                    <span class="level-empty-label">Empty (no mark)</span>
                    <span class="level-count" title="Empty cells">0</span>
                `;
                row.addEventListener('click', () => this.selectLevel(0));
                list.appendChild(row);
                return;
            }

            const symbolOptions = SYMBOL_ORDER.map(s =>
                `<option value="${s}" ${level.symbol === s ? 'selected' : ''}>${SYMBOL_LABELS[s]}</option>`
            ).join('');

            row.innerHTML = `
                <span class="level-num">${i}</span>
                <canvas class="level-symbol-preview" width="28" height="28"></canvas>
                <select class="select level-symbol-select" title="Symbol">${symbolOptions}</select>
                <input type="color" class="level-color-input" value="${level.hex}" title="Solution color">
                <span class="level-count" title="Cells using this level">0</span>
            `;

            // Symbol preview
            const prev = row.querySelector('.level-symbol-preview');
            const pctx = prev.getContext('2d');
            pctx.clearRect(0, 0, 28, 28);
            PixelRevealRenderer.drawSymbol(pctx, level.symbol, 0, 0, 28, '#000');

            row.addEventListener('click', () => this.selectLevel(i));
            row.querySelector('.level-symbol-select').addEventListener('change', (e) => {
                level.symbol = e.target.value;
                pctx.clearRect(0, 0, 28, 28);
                PixelRevealRenderer.drawSymbol(pctx, level.symbol, 0, 0, 28, '#000');
                this.render();
            });
            row.querySelector('.level-color-input').addEventListener('input', (e) => {
                level.hex = e.target.value;
                this.render();
            });

            list.appendChild(row);
        });
        this.updateUsageCounts();
    }

    updateUsageCounts() {
        const counts = this.project.getUsageCounts();
        document.querySelectorAll('.level-row').forEach(row => {
            const i = parseInt(row.dataset.index, 10);
            const el = row.querySelector('.level-count');
            if (el) el.textContent = counts[i] ?? 0;
        });

        // Puzzle Info panel
        const filled = counts.slice(1).reduce((a, b) => a + b, 0);
        const levelsUsed = counts.slice(1).filter(c => c > 0).length;
        const { cols, rows } = this.project.getGridDimensions();
        const set = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = val;
        };
        set('filledCount', filled);
        set('gridSizeInfo', `${cols}×${rows}`);
        set('levelsUsedInfo', `${levelsUsed} / ${this.project.shadeCount}`);
        set('modeInfo', this.project.mode === 'duo' ? 'Duotone' : 'Mono');
    }

    syncSettingsUI() {
        const { cols, rows } = this.project.getGridDimensions();
        const wIn = document.getElementById('gridWidthInput');
        const hIn = document.getElementById('gridHeightInput');
        if (wIn) wIn.value = cols;
        if (hIn) hIn.value = rows;

        const titleInput = document.getElementById('puzzleTitleInput');
        if (titleInput) titleInput.value = this.project.name || '';

        const bookSel = document.getElementById('bookSizeSelect');
        if (bookSel) bookSel.value = this.project.bookSize;

        const modeSel = document.getElementById('modeSelect');
        if (modeSel) modeSel.value = this.project.mode;
        const shadeSel = document.getElementById('shadeCountSelect');
        if (shadeSel) shadeSel.value = String(this.project.shadeCount);

        const duoRow = document.getElementById('duoColorsRow');
        if (duoRow) duoRow.style.display = this.project.mode === 'duo' ? 'flex' : 'none';
        const duoA = document.getElementById('duoColorA');
        const duoB = document.getElementById('duoColorB');
        if (duoA) duoA.value = this.project.duoColors[0];
        if (duoB) duoB.value = this.project.duoColors[1];

        const penRow = document.getElementById('penColorRow');
        if (penRow) penRow.style.display = this.project.mode === 'duo' ? 'none' : 'flex';
        const penInput = document.getElementById('penColorInput');
        if (penInput) penInput.value = this.project.penColor || '#000000';

        const fitSel = document.getElementById('importFitSelect');
        if (fitSel && this.project.importFit) fitSel.value = this.project.importFit;
    }

    setupSidebarListeners() {
        // Accordions
        document.querySelectorAll('.accordion-header').forEach(header => {
            header.addEventListener('click', () => {
                const body = document.getElementById(header.dataset.target);
                if (body) body.classList.toggle('hidden');
                header.classList.toggle('collapsed');
            });
        });

        // Grid size presets
        document.querySelectorAll('.grid-preset-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const [w, h] = btn.dataset.size.split('x').map(Number);
                const wIn = document.getElementById('gridWidthInput');
                const hIn = document.getElementById('gridHeightInput');
                if (wIn) wIn.value = w;
                if (hIn) hIn.value = h;
            });
        });

        // Grid size
        document.getElementById('applyGridSizeBtn')?.addEventListener('click', () => {
            const w = parseInt(document.getElementById('gridWidthInput').value, 10);
            const h = parseInt(document.getElementById('gridHeightInput').value, 10);
            if (!w || !h || w < 5 || h < 5 || w > 150 || h > 150) {
                alert('Grid size must be between 5 and 150.');
                return;
            }
            this.pushUndo();
            this.project.resizeGrid(`${w}x${h}`);
            this.renderer.fitToView();
            this.render();
        });

        // Book size — page dimensions change so we need a re-render
        document.getElementById('bookSizeSelect')?.addEventListener('change', (e) => {
            this.project.bookSize = e.target.value;
            this.render();
        });

        // Mode
        document.getElementById('modeSelect')?.addEventListener('change', (e) => {
            this.project.setMode(e.target.value);
            this.syncSettingsUI();
            this.renderLevelList();
            this.render();
        });

        // Shade count
        document.getElementById('shadeCountSelect')?.addEventListener('change', (e) => {
            this.pushUndo();
            this.project.setShadeCount(parseInt(e.target.value, 10));
            this.renderLevelList();
            this.render();
        });

        // Duotone colors
        const reramp = () => {
            this.project.duoColors = [
                document.getElementById('duoColorA').value,
                document.getElementById('duoColorB').value
            ];
            this.project.levels = this.project.buildLevels();
            this.renderLevelList();
            this.render();
        };
        document.getElementById('duoColorA')?.addEventListener('input', reramp);
        document.getElementById('duoColorB')?.addEventListener('input', reramp);

        // Mono pen color
        document.getElementById('penColorInput')?.addEventListener('input', (e) => {
            this.project.penColor = e.target.value;
            this.project.levels = this.project.buildLevels();
            this.renderLevelList();
            this.render();
        });

        // Rebuild ramp button (reset custom colors/symbols to generated ramp)
        document.getElementById('rebuildRampBtn')?.addEventListener('click', () => {
            this.project.levels = this.project.buildLevels();
            this.renderLevelList();
            this.render();
        });

        // Clear grid
        document.getElementById('clearCanvasBtn')?.addEventListener('click', () => {
            if (!confirm('Clear the entire grid?')) return;
            this.pushUndo();
            this.project.clearGrid();
            this.render();
        });

        // Sidebar toggles
        document.getElementById('toggleLeftSidebar')?.addEventListener('click', () => {
            document.getElementById('sidebarLeft')?.classList.toggle('collapsed');
            setTimeout(() => this.render(), 250);
        });
        document.getElementById('toggleRightSidebar')?.addEventListener('click', () => {
            document.getElementById('sidebarRight')?.classList.toggle('collapsed');
            setTimeout(() => this.render(), 250);
        });
    }

    // ------------------------------------------------------------------
    // Import
    // ------------------------------------------------------------------
    setupImportListeners() {
        const gammaSlider = document.getElementById('importGammaSelect');
        const gammaVal   = document.getElementById('importGammaVal');
        if (gammaSlider && gammaVal) {
            gammaVal.textContent = this._gammaFromSlider().toFixed(1);
            gammaSlider.addEventListener('input', async () => {
                gammaVal.textContent = this._gammaFromSlider().toFixed(1);
                await this._autoReapply();
            });
        }

        const dropZone = document.getElementById('importDropZone');
        const fileInput = document.getElementById('importFileInput');

        dropZone?.addEventListener('click', () => fileInput?.click());
        dropZone?.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropZone.classList.add('drag-over');
        });
        dropZone?.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
        dropZone?.addEventListener('drop', async (e) => {
            e.preventDefault();
            dropZone.classList.remove('drag-over');
            const file = e.dataTransfer.files?.[0];
            if (file && file.type.startsWith('image/')) {
                await this.handleImageFile(file);
            }
        });
        fileInput?.addEventListener('change', async () => {
            const file = fileInput.files?.[0];
            if (file) await this.handleImageFile(file);
            fileInput.value = '';
        });

        // Re-apply with current options.
        // Priority: importSource (preserves crop anchor) → pendingImportFile → importLuma → file picker.
        document.getElementById('reapplyImportBtn')?.addEventListener('click', async () => {
            const opts = {
                fit:          document.getElementById('importFitSelect')?.value || 'contain',
                invert:       document.getElementById('importInvertCheck')?.checked || false,
                dither:       document.getElementById('importDitherCheck')?.checked || false,
                autoContrast: document.getElementById('importAutoContrastCheck')?.checked !== false,
                whiteCutoff:  parseFloat(document.getElementById('importWhiteCutSelect')?.value ?? '0.06'),
                gamma:        this._gammaFromSlider(),
            };

            if (this.project.importSource) {
                this.pushUndo();
                await PixelRevealImporter.reapplyFromSource(this.project, opts);
                this.renderLevelList();
                this.syncCropAdjustBtn();
                this.render();
                this.save(true);
            } else if (this.pendingImportFile) {
                await this.handleImageFile(this.pendingImportFile);
            } else if (this.project.importLuma?.length) {
                this.pushUndo();
                PixelRevealImporter.reapplyFromLuma(this.project, opts);
                this.renderLevelList();
                this.render();
                this.save(true);
            } else {
                const input = document.createElement('input');
                input.type = 'file';
                input.accept = 'image/png,image/jpeg,image/jpg';
                input.onchange = async () => {
                    const file = input.files?.[0];
                    if (file) await this.handleImageFile(file);
                };
                input.click();
            }
        });

        // Crop adjuster — show only when importSource is stored
        document.getElementById('cropAdjustBtn')?.addEventListener('click', () => this.showCropAdjuster());

        // Library import
        document.getElementById('importFromLibraryBtn')?.addEventListener('click', () => this.showLibraryModal());
        document.getElementById('closeLibraryModal')?.addEventListener('click', () => {
            document.getElementById('libraryModal')?.classList.add('hidden');
        });
    }

    // Show/hide the Adjust Crop button based on whether importSource is available
    syncCropAdjustBtn() {
        const btn = document.getElementById('cropAdjustBtn');
        if (btn) btn.style.display = this.project?.importSource ? '' : 'none';
    }

    showCropAdjuster() {
        if (!this.project.importSource) return;
        const srcImg = new Image();
        srcImg.onload = () => this._openCropModal(srcImg);
        srcImg.src = this.project.importSource;
    }

    _openCropModal(srcImg) {
        const { cols, rows } = this.project.getGridDimensions();

        // Canvas dimensions: match cols:rows aspect, max 360 px tall
        const MAX_H = 360;
        const ar = cols / rows;
        const CANVAS_H = MAX_H;
        const CANVAS_W = Math.round(CANVAS_H * ar);

        const srcW = srcImg.naturalWidth;
        const srcH = srcImg.naturalHeight;

        // Scale source to fill the canvas (cover)
        const scale  = Math.max(CANVAS_W / srcW, CANVAS_H / srcH);
        const dispW  = srcW * scale;
        const dispH  = srcH * scale;
        const canPanX = dispW > CANVAS_W + 0.5;
        const canPanY = dispH > CANVAS_H + 0.5;

        // Initial pan from stored anchor
        let anchorX = this.project.cropAnchorX ?? 0.5;
        let anchorY = this.project.cropAnchorY ?? 0.5;
        let panX = canPanX ? -anchorX * (dispW - CANVAS_W) : (CANVAS_W - dispW) / 2;
        let panY = canPanY ? -anchorY * (dispH - CANVAS_H) : (CANVAS_H - dispH) / 2;

        // Snapshot for cancel
        const savedGrid   = JSON.parse(JSON.stringify(this.project.gridData));
        const savedLuma   = this.project.importLuma ? Array.from(this.project.importLuma) : null;
        const savedAnchorX = anchorX;
        const savedAnchorY = anchorY;

        // Build overlay
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.85);display:flex;align-items:center;justify-content:center;';

        overlay.innerHTML = `
          <div style="background:var(--bg-card,#1e1e2e);border:1px solid var(--border,#333);border-radius:12px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,0.5);font-family:var(--font-base,'Inter',sans-serif);color:var(--text-primary,#e2e8f0);user-select:none;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
              <h3 style="margin:0;font-size:15px;font-weight:600;">✥ Adjust Crop Position</h3>
              <button id="_cropClose" style="background:none;border:none;color:var(--text-muted,#94a3b8);cursor:pointer;font-size:22px;line-height:1;padding:0 4px;">×</button>
            </div>
            <p style="margin:0 0 12px;font-size:12px;color:var(--text-muted,#94a3b8);">Drag the image to reposition. The canvas shows exactly what gets sampled into the grid.</p>
            <canvas id="_cropCanvas" width="${CANVAS_W}" height="${CANVAS_H}"
              style="display:block;cursor:${canPanX || canPanY ? 'grab' : 'default'};border-radius:6px;border:2px solid var(--color-primary,#7c3aed);touch-action:none;"></canvas>
            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;">
              <button id="_cropCancel" style="padding:8px 18px;border-radius:8px;border:1px solid var(--border,#444);background:transparent;color:var(--text-muted,#94a3b8);cursor:pointer;font-size:13px;">Cancel</button>
              <button id="_cropApply"  style="padding:8px 20px;border-radius:8px;border:none;background:var(--color-primary,#7c3aed);color:#fff;cursor:pointer;font-size:13px;font-weight:600;">Apply</button>
            </div>
          </div>`;

        document.body.appendChild(overlay);

        const canvas = overlay.querySelector('#_cropCanvas');
        const ctx    = canvas.getContext('2d');

        const draw = () => {
            ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
            ctx.drawImage(srcImg, panX, panY, dispW, dispH);
            // dim areas outside if contain mode (bars)
            if (!canPanX && !canPanY) {
                ctx.fillStyle = 'rgba(0,0,0,0.25)';
                if (panX > 0)          ctx.fillRect(0, 0, panX, CANVAS_H);
                if (panY > 0)          ctx.fillRect(0, 0, CANVAS_W, panY);
                if (panX + dispW < CANVAS_W) ctx.fillRect(panX + dispW, 0, CANVAS_W - panX - dispW, CANVAS_H);
                if (panY + dispH < CANVAS_H) ctx.fillRect(0, panY + dispH, CANVAS_W, CANVAS_H - panY - dispH);
            }
        };
        draw();

        // Live-preview opts read from sidebar
        const sidebarOpts = () => ({
            fit:          'cover',
            invert:       document.getElementById('importInvertCheck')?.checked || false,
            autoContrast: document.getElementById('importAutoContrastCheck')?.checked !== false,
            whiteCutoff:  parseFloat(document.getElementById('importWhiteCutSelect')?.value ?? '0.06'),
            gamma:        this._gammaFromSlider(),
        });

        let rafPending = false;
        const applyLive = () => {
            const sampled  = PixelRevealImporter.sampleImage(srcImg, cols, rows, 'cover', anchorX, anchorY);
            const rawLuma  = PixelRevealImporter.computeRawLuma(sampled, sidebarOpts().invert);
            this.project.importLuma = Array.from(rawLuma);
            this.project.gridData   = PixelRevealImporter.applyProcessingAndQuantize(rawLuma, this.project, sidebarOpts());
            this.render();
        };

        // Drag
        let dragging = false, lastX = 0, lastY = 0;

        const onDown = (cx, cy) => { dragging = true; lastX = cx; lastY = cy; canvas.style.cursor = 'grabbing'; };
        const onMove = (cx, cy) => {
            if (!dragging) return;
            const dx = cx - lastX, dy = cy - lastY;
            lastX = cx; lastY = cy;
            if (canPanX) { panX = Math.max(CANVAS_W - dispW, Math.min(0, panX + dx)); anchorX = -panX / (dispW - CANVAS_W); }
            if (canPanY) { panY = Math.max(CANVAS_H - dispH, Math.min(0, panY + dy)); anchorY = -panY / (dispH - CANVAS_H); }
            draw();
            if (!rafPending) { rafPending = true; requestAnimationFrame(() => { applyLive(); rafPending = false; }); }
        };
        const onUp = () => { dragging = false; canvas.style.cursor = canPanX || canPanY ? 'grab' : 'default'; };

        canvas.addEventListener('mousedown',  e => onDown(e.clientX, e.clientY));
        window.addEventListener('mousemove',  e => onMove(e.clientX, e.clientY));
        window.addEventListener('mouseup',    onUp);
        canvas.addEventListener('touchstart', e => { e.preventDefault(); onDown(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
        canvas.addEventListener('touchmove',  e => { e.preventDefault(); onMove(e.touches[0].clientX, e.touches[0].clientY); }, { passive: false });
        canvas.addEventListener('touchend',   onUp);

        const cleanup = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup',   onUp);
            overlay.remove();
        };

        overlay.querySelector('#_cropClose').onclick  =
        overlay.querySelector('#_cropCancel').onclick = () => {
            // Revert live changes
            this.project.gridData   = savedGrid;
            this.project.importLuma = savedLuma;
            this.project.cropAnchorX = savedAnchorX;
            this.project.cropAnchorY = savedAnchorY;
            this.render();
            cleanup();
        };

        overlay.querySelector('#_cropApply').onclick = () => {
            this.project.cropAnchorX = anchorX;
            this.project.cropAnchorY = anchorY;
            this.project.importFit   = 'cover';
            this.project.updatedAt   = new Date().toISOString();
            // Reflect cover fit in the sidebar selector so re-apply stays consistent
            const fitSel = document.getElementById('importFitSelect');
            if (fitSel) fitSel.value = 'cover';
            this.save(true);
            cleanup();
        };
    }

    async handleImageFile(file) {
        try {
            this.pendingImportFile = file;
            const nameEl = document.getElementById('importFileName');
            if (nameEl) nameEl.textContent = file.name;

            const fit = document.getElementById('importFitSelect')?.value || 'contain';
            const invert = document.getElementById('importInvertCheck')?.checked || false;
            const dither = document.getElementById('importDitherCheck')?.checked || false;
            const autoContrast = document.getElementById('importAutoContrastCheck')?.checked !== false;
            const whiteCutoff = parseFloat(document.getElementById('importWhiteCutSelect')?.value ?? '0.06');
            const gamma = this._gammaFromSlider();

            this.pushUndo();
            await PixelRevealImporter.parseImageFileIntoProject(file, this.project, {
                fit, invert, dither, autoContrast, whiteCutoff, gamma
            });

            // Sync the puzzle name from the filename, like the nonogram editor
            const titleInput = document.getElementById('puzzleTitleInput');
            if (titleInput) titleInput.value = this.project.name || '';

            this.render();
            this.syncCropAdjustBtn();
            this.save(true);
        } catch (e) {
            console.error('Image import failed:', e);
            alert('Failed to load image.');
        }
    }

    async showLibraryModal() {
        const modal = document.getElementById('libraryModal');
        const list = document.getElementById('libraryList');
        if (!modal || !list) return;

        modal.classList.remove('hidden');
        list.innerHTML = '<p class="text-muted" style="padding:12px;">Loading…</p>';

        try {
            const all = await storage.getAllCollections(null);
            const candidates = (all || []).filter(c =>
                (c.type === 'nonogram' || c.type === 'pixel' || !c.type) && c.gridData
            );

            if (!candidates.length) {
                list.innerHTML = '<p class="text-muted" style="padding:12px;">No nonogram or pixel designs found in your library.</p>';
                return;
            }

            list.innerHTML = '';
            candidates
                .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
                .forEach(col => {
                    const item = document.createElement('button');
                    item.className = 'library-item';
                    const dims = col.gridSize || `${col.gridData[0]?.length}x${col.gridData.length}`;
                    const isColor = col.isColorMode || (col.palette && col.palette.length > 1);
                    const typeLabel = col.type === 'nonogram'
                        ? (isColor ? '🎨 Color Nonogram' : '🟩 B&W Nonogram')
                        : '🟦 Pixel';
                    item.innerHTML = `
                        ${col.thumbnail ? `<img src="${col.thumbnail}" alt="">` : '<div class="library-thumb-empty"></div>'}
                        <div class="library-item-meta">
                            <strong>${this.escapeHtml(col.name || 'Untitled')}</strong>
                            <span>${typeLabel} · ${dims}</span>
                        </div>
                    `;
                    item.addEventListener('click', () => {
                        const resampleMode = document.querySelector('input[name="libResampleMode"]:checked')?.value || 'fit';
                        const result = PixelRevealImporter.fromCollection(col, this.project, { resampleMode });
                        if (!result) { alert('Could not convert this design.'); return; }

                        this.pushUndo();

                        this.project.gridData = result.grid;

                        // Propagate original palette colours into the shade levels
                        // so the solution page uses the design's actual colours.
                        (result.levelColors || []).forEach(({ level, hex }) => {
                            if (this.project.levels[level]) {
                                this.project.levels[level].hex = hex;
                            }
                        });

                        // Always set the puzzle name from the source design
                        const importedName = `${col.name || 'Imported'} Reveal`;
                        this.project.name = importedName;
                        const t = document.getElementById('puzzleTitleInput');
                        if (t) t.value = importedName;

                        this.renderLevelList();
                        this.syncSettingsUI();
                        this.renderer.fitToView();
                        this.render();
                        document.getElementById('libraryModal')?.classList.add('hidden');
                    });
                    list.appendChild(item);
                });
        } catch (e) {
            console.error('Library load failed:', e);
            list.innerHTML = '<p class="text-muted" style="padding:12px;">Failed to load library.</p>';
        }
    }

    // ------------------------------------------------------------------
    // Export
    // ------------------------------------------------------------------
    setupExportListeners() {
        const getOpts = () => ({
            showTitle: document.getElementById('exportTitleCheck')?.checked !== false,
            showLegend: document.getElementById('exportLegendCheck')?.checked !== false,
            includeSolution: document.getElementById('exportSolutionCheck')?.checked !== false,
            dpi: 300
        });

        document.getElementById('exportPngPuzzleBtn')?.addEventListener('click', () => {
            PixelRevealExporter.exportPNG(this.project, 'puzzle', getOpts());
        });
        document.getElementById('exportPngSolutionBtn')?.addEventListener('click', () => {
            PixelRevealExporter.exportPNG(this.project, 'solution', getOpts());
        });
        document.getElementById('exportPdfBtn')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget;
            const orig = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '⏳ Building PDF…';
            try {
                await PixelRevealExporter.exportPDF(this.project, getOpts());
            } catch (err) {
                console.error('PDF export failed:', err);
                alert('PDF export failed. See console.');
            } finally {
                btn.disabled = false;
                btn.innerHTML = orig;
            }
        });
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------
    _gammaFromSlider() {
        const STEPS = [0.8, 1.0, 1.2, 1.5, 2.0];
        const idx = parseInt(document.getElementById('importGammaSelect')?.value ?? '2');
        return STEPS[Math.max(0, Math.min(4, idx))] ?? 1.2;
    }

    async _autoReapply() {
        if (!this.project.importSource && !this.project.importLuma?.length) return;
        const opts = {
            fit:          document.getElementById('importFitSelect')?.value || 'contain',
            invert:       document.getElementById('importInvertCheck')?.checked || false,
            dither:       document.getElementById('importDitherCheck')?.checked || false,
            autoContrast: document.getElementById('importAutoContrastCheck')?.checked !== false,
            whiteCutoff:  parseFloat(document.getElementById('importWhiteCutSelect')?.value ?? '0.06'),
            gamma:        this._gammaFromSlider(),
        };
        if (this.project.importSource) {
            await PixelRevealImporter.reapplyFromSource(this.project, opts);
        } else {
            PixelRevealImporter.reapplyFromLuma(this.project, opts);
        }
        this.renderLevelList();
        this.render();
        this.save(true);
    }

    // ------------------------------------------------------------------
    // Save
    // ------------------------------------------------------------------
    generateThumbnail() {
        const { cols, rows } = this.project.getGridDimensions();
        const cell = Math.max(2, Math.floor(220 / Math.max(cols, rows)));
        const canvas = document.createElement('canvas');
        canvas.width = cols * cell + 2;
        canvas.height = rows * cell + 2;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        PixelRevealRenderer.drawGrid(ctx, this.project, 1, 1, cell, { mode: 'solution', lines: false, boldEvery: 0 });
        return canvas.toDataURL('image/png');
    }

    async save(silent = false) {
        if (this.isSaving) return;
        this.isSaving = true;

        const saveBtn = document.getElementById('saveBtn');
        if (!silent && saveBtn) saveBtn.disabled = true;

        try {
            this.project.updatedAt = new Date().toISOString();
            const origSaveText = saveBtn ? saveBtn.innerHTML : '';
            if (saveBtn) saveBtn.innerHTML = '<span class="result-icon">⏳</span> Saving...';

            const activeWorkspaceId = storage.getActiveWorkspaceId();
            const workspaceData = this.project.toJSON();
            workspaceData.id = activeWorkspaceId;
            workspaceData.workspaceType = 'pixelreveal';
            workspaceData.folderId = this.project.folderId;

            await storage.saveWorkspace(workspaceData);

            let colId = this.project.collectionId;
            if (!colId) {
                colId = `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                this.project.collectionId = colId;
                workspaceData.collectionId = colId;
                await storage.saveWorkspace(workspaceData);
            }

            const collectionData = {
                ...this.project.toJSON(),
                id: colId,
                folderId: this.project.folderId,
                thumbnail: this.generateThumbnail()
            };
            await storage.saveCollection(collectionData);

            if (saveBtn) {
                saveBtn.innerHTML = '<span style="color:var(--color-success)">✓ Saved</span>';
                saveBtn.classList.add('btn-success');
                setTimeout(() => {
                    saveBtn.innerHTML = origSaveText;
                    saveBtn.classList.remove('btn-success');
                    saveBtn.disabled = false;
                }, 1500);
            }
        } catch (error) {
            console.error('[PixelRevealEditor] Save failed:', error);
            alert('Failed to save. See console for details.');
            if (saveBtn) saveBtn.disabled = false;
        } finally {
            this.isSaving = false;
            if (saveBtn) saveBtn.disabled = false;
        }
    }

    async saveAsNew() {
        if (this.isSaving) return;
        this.isSaving = true;

        const btn = document.getElementById('saveAsNewBtn');
        if (btn) btn.disabled = true;

        try {
            const isClone = !!this.project.collectionId;
            this.project.updatedAt = new Date().toISOString();
            const origText = btn ? btn.innerHTML : '';
            if (btn) btn.innerHTML = '<span class="result-icon">⏳</span> Saving...';

            const activeWorkspaceId = storage.getActiveWorkspaceId();
            const newCollectionId = `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            this.project.collectionId = newCollectionId;
            this.project.id = `pxr_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

            if (isClone) {
                const baseName = this.project.name.replace(/\s*\(Copy\)[\d\s]*/g, '');
                this.project.name = `${baseName} (Copy) ${Date.now().toString().slice(-4)}`;
            } else {
                this.project.name = this.project.name || 'Untitled Pixel Reveal';
            }
            const titleInput = document.getElementById('puzzleTitleInput');
            if (titleInput) titleInput.value = this.project.name;

            const workspaceData = this.project.toJSON();
            workspaceData.id = activeWorkspaceId;
            workspaceData.workspaceType = 'pixelreveal';
            workspaceData.collectionId = newCollectionId;
            workspaceData.folderId = this.project.folderId;
            await storage.saveWorkspace(workspaceData);

            const collectionData = {
                ...this.project.toJSON(),
                id: newCollectionId,
                folderId: this.project.folderId,
                thumbnail: this.generateThumbnail()
            };
            await storage.saveCollection(collectionData);

            if (btn) {
                btn.innerHTML = '<span style="color:var(--color-success)">✓ Saved New</span>';
                setTimeout(() => {
                    btn.innerHTML = origText;
                    btn.disabled = false;
                }, 1500);
            }
        } catch (error) {
            console.error('[PixelRevealEditor] Save As New failed:', error);
            alert('Failed to save. See console for details.');
            if (btn) btn.disabled = false;
        } finally {
            this.isSaving = false;
            if (btn) btn.disabled = false;
        }
    }

    escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
}

new PixelRevealEditor();
