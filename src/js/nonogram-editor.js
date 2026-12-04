import { NonogramProject } from './models/NonogramProject.js';
import { NonogramRenderer } from './nonogram/NonogramRenderer.js';
import { NonogramSolver } from './nonogram/NonogramSolver.js';
import { NonogramExporter } from './nonogram/NonogramExporter.js';
import { NonogramPatternGenerator } from './nonogram/NonogramPatternGenerator.js';
import { NonogramSVGRasterizer } from './nonogram/NonogramSVGRasterizer.js';
import { SVG_CATEGORIES, SVG_LIBRARY, getByCategory, searchLibrary } from './nonogram/SvgLibrary.js';
import { storage } from './storage/ProjectStorage.js';
import { GridInteraction } from './grid/GridInteraction.js';
import { MASTER_PALETTE } from './constants/Colors.js';
import { RecolorUtils } from './utils/RecolorUtils.js';

/**
 * Nonogram Editor — Main controller
 */
class NonogramEditor {
    constructor() {
        this.project = null;
        this.renderer = null;
        this.exporter = null;
        this.currentTool = 'draw'; // 'draw' | 'erase' | 'select' | 'shape'
        this.gridInteraction = null;
        this.isSaving = false;
        this.navContext = null; // folder navigation context

        // Pan state
        this.isPanning = false;
        this.panStartX = 0;
        this.panStartY = 0;
        this.panStartPanX = 0;
        this.panStartPanY = 0;

        this.init();
    }

    async init() {
        try {
            await storage.init();
            await this.loadProject();
            this.setupCanvas();
            this.setupEventListeners();
            this.setupClipboardListeners();
            this.populateGeneratorUI();
            this.updateUI();
            this.setupFolderNav();
            if(!this.project.palette || this.project.palette.length === 0) {
                this.project.palette = [{
                    id: `color_${Date.now()}`,
                    name: MASTER_PALETTE[0].name,
                    hex: MASTER_PALETTE[0].hex,
                    number: 0,
                    letter: 'X',
                    isVisible: true
                }];
                this.project.currentColorIndex = 0;
            }
            this.healPaletteNames();
            this.renderColorPalette();
            this.render();
            // Default to selecting the active color index or tool
            if (this.project.currentColorIndex !== undefined) {
                this.selectColor(this.project.currentColorIndex);
            }
            console.log('[NonogramEditor] Initialized');
        } catch (error) {
            console.error('[NonogramEditor] Init failed:', error);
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
            if (type === 'pixel') {
                window.location.replace('editor.html');
                return;
            } else if (type === 'pixelreveal') {
                window.location.replace('pixel-reveal-editor.html');
                return;
            } else if (type === 'vector') {
                window.location.replace('vector-editor.html');
                return;
            }

            this.project = new NonogramProject(workspace);
            this.project.workspaceId = workspace?.id || storage.getActiveWorkspaceId();

            // Load folder navigation context if present
            this.navContext = workspace.navFolderContext || null;

            // Populate workspace name in header
            const workspaceTitleInput = document.getElementById('workspaceTitleInput');
            if (workspaceTitleInput && workspace) {
                workspaceTitleInput.value = workspace.workspaceName || workspace.name || 'New Workspace';
            }
        } catch (error) {
            console.error('[NonogramEditor] Failed to load:', error);
            this.project = new NonogramProject();
        }

        // Sync UI with loaded project
        const puzzleTitle = document.getElementById('puzzleTitleInput');
        if (puzzleTitle) puzzleTitle.value = this.project.name || '';

        const gridSizeSelect = document.getElementById('gridSizeSelect');
        if (gridSizeSelect) gridSizeSelect.value = this.project.gridSize;

        const bookSizeSelect = document.getElementById('bookSizeSelect');
        if (bookSizeSelect) bookSizeSelect.value = this.project.bookSize;

        // Display import color warnings if any exist
        if (this.project.importWarnings && this.project.importWarnings.length > 0) {
            this.showImportWarningsBanner();
        }
    }

    showImportWarningsBanner() {
        document.getElementById('importWarningsBanner')?.remove();
        if (!this.project || !this.project.importWarnings || this.project.importWarnings.length === 0) return;

        const container = document.querySelector('.canvas-container');
        if (!container) return;

        const banner = document.createElement('div');
        banner.id = 'importWarningsBanner';
        banner.style.cssText = `
            background: #fff3cd;
            border: 1px solid #ffeeba;
            border-radius: 8px;
            padding: 12px 16px;
            margin: 10px 20px 0;
            font-family: 'Inter', sans-serif;
            font-size: 13px;
            color: #856404;
            display: flex;
            align-items: center;
            justify-content: space-between;
            box-shadow: 0 4px 12px rgba(0,0,0,0.05);
            z-index: 100;
        `;

        const textDiv = document.createElement('div');
        textDiv.innerHTML = `
            <strong style="display:block;margin-bottom:3px;">⚠️ Print Safety Color Replacements</strong>
            <ul style="margin:0; padding-left:16px;">
                ${this.project.importWarnings.map(w => `<li>${w}</li>`).join('')}
            </ul>
        `;
        banner.appendChild(textDiv);

        const closeBtn = document.createElement('button');
        closeBtn.textContent = '✕';
        closeBtn.style.cssText = `
            background:none; border:none; color:#856404; font-size:16px; font-weight:bold;
            cursor:pointer; margin-left:16px; padding:0 4px;
        `;
        closeBtn.onclick = () => banner.remove();
        banner.appendChild(closeBtn);

        container.insertBefore(banner, container.firstChild);
    }

    setupCanvas() {
        const canvas = document.getElementById('nonogramCanvas');
        if (!canvas) return;

        // Clean up old interaction instance before creating a new one
        if (this.gridInteraction) {
            this.gridInteraction.destroy();
            this.gridInteraction = null;
        }
        // Disconnect old resize observer if any
        if (this._resizeObserver) {
            this._resizeObserver.disconnect();
            this._resizeObserver = null;
        }

        this.renderer = new NonogramRenderer(canvas, this.project);
        this.exporter = new NonogramExporter(this.project, this.renderer);

        // Initialize pixel GridInteraction system
        this.gridInteraction = new GridInteraction(canvas, this.renderer, this.project);
        this.gridInteraction.setTool('paint');

        // Setup initial tool sidebars
        this.setTool('paint');

        // Handle resize
        this._resizeObserver = new ResizeObserver(() => {
            this.renderer.setupCanvas();
            this.render();
        });
        this._resizeObserver.observe(canvas.parentElement);
    }

    setupEventListeners() {
        const canvas = document.getElementById('nonogramCanvas');
        if (!canvas) return;

        // ── Panning Support (Middle Mouse) ───────────────
        canvas.addEventListener('mousedown', (e) => {
            if (e.button === 1) {
                this.isPanning = true;
                this.panStartX = e.clientX;
                this.panStartY = e.clientY;
                this.panStartPanX = this.renderer.panX;
                this.panStartPanY = this.renderer.panY;
            }
        });
        window.addEventListener('mousemove', (e) => {
            if (this.isPanning) {
                const dx = e.clientX - this.panStartX;
                const dy = e.clientY - this.panStartY;
                this.renderer.panX = this.panStartPanX + dx;
                this.renderer.panY = this.panStartPanY + dy;
                this.render();
            }
        });
        window.addEventListener('mouseup', (e) => {
            if (e.button === 1) {
                this.isPanning = false;
            }
        });

        // GridInteraction handles the left click drawing/shapes/selection interactions!

        // Window-level Color Selection event from Eyedropper
        window.addEventListener('colorChanged', (e) => {
            if (this.gridInteraction) {
                this.gridInteraction.setColor(e.detail.colorIndex);
                this.selectColor(e.detail.colorIndex);
            }
        });

        // Mouse wheel zoom
        canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            if (e.deltaY < 0) {
                this.renderer.zoomIn(1.1);
            } else {
                this.renderer.zoomOut(1.1);
            }
            this.updateZoomDisplay();
        }, { passive: false });

        // ── Zoom controls ────────────────────────────────
        document.getElementById('zoomInBtn')?.addEventListener('click', () => {
            this.renderer.zoomIn();
            this.updateZoomDisplay();
        });
        document.getElementById('zoomOutBtn')?.addEventListener('click', () => {
            this.renderer.zoomOut();
            this.updateZoomDisplay();
        });

        // ── Tool selection ───────────────────────────────
        document.querySelectorAll('.tool-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const tool = btn.dataset.tool;
                this.setTool(tool);
            });
        });

        document.getElementById('shapeToolType')?.addEventListener('change', (e) => {
            if (this.gridInteraction) {
                this.gridInteraction.setShapeType(e.target.value);
            }
        });

        document.getElementById('flipHorizontalBtn')?.addEventListener('click', () => {
            this.gridInteraction?.flipHorizontal();
        });

        document.getElementById('flipVerticalBtn')?.addEventListener('click', () => {
            this.gridInteraction?.flipVertical();
        });

        document.getElementById('rotateBtn')?.addEventListener('click', () => {
            if (this.gridInteraction) this.gridInteraction.rotate90();
        });


        // ── Undo/Redo ────────────────────────────────────
        document.getElementById('undoBtn')?.addEventListener('click', () => {
            if (this.gridInteraction && this.gridInteraction.undo()) {
                this.project.computeClues();
                this.validate();
            }
        });
        document.getElementById('redoBtn')?.addEventListener('click', () => {
            if (this.gridInteraction && this.gridInteraction.redo()) {
                this.project.computeClues();
                this.validate();
            }
        });

        const autoFixBtn = document.getElementById('autoFixCluesBtn');
        if (autoFixBtn) autoFixBtn.addEventListener('click', () => this.autoBreakClues());

        const autoFixAmbBtn = document.getElementById('autoFixAmbiguityBtn');
        if (autoFixAmbBtn) autoFixAmbBtn.addEventListener('click', () => this.autoFixAmbiguity());

        // ── Settings ─────────────────────────────────────
        document.getElementById('workspaceTitleInput')?.addEventListener('change', async (e) => {
            const newName = e.target.value.trim();
            if (!newName) return;
            const activeId = storage.getActiveWorkspaceId();
            await storage.renameWorkspace(activeId, newName);
            if (this.project) this.project.workspaceName = newName;
            console.log(`[NonogramEditor] Renamed workspace to: ${newName}`);
        });

        document.getElementById('puzzleTitleInput')?.addEventListener('input', (e) => {
            this.project.name = e.target.value;
        });

        // Custom Grid Size
        let isGridAspectLocked = true;
        const widthInput = document.getElementById('gridWidthInput');
        const heightInput = document.getElementById('gridHeightInput');
        const lockBtn = document.getElementById('gridAspectLockBtn');

        const updateGridSize = () => {
            if (!widthInput || !heightInput) return;
            let w = parseInt(widthInput.value) || 15;
            let h = parseInt(heightInput.value) || 15;

            // Bounds check
            w = Math.max(5, Math.min(100, w));
            h = Math.max(5, Math.min(100, h));

            widthInput.value = w;
            heightInput.value = h;

            this.project.resizeGrid(`${w}x${h}`);
            this.saveState();
            this.updateUI();
            this.render();
        };

        widthInput?.addEventListener('change', () => {
            if (isGridAspectLocked && heightInput) heightInput.value = widthInput.value;
            updateGridSize();
        });

        heightInput?.addEventListener('change', () => {
            if (isGridAspectLocked && widthInput) widthInput.value = heightInput.value;
            updateGridSize();
        });

        lockBtn?.addEventListener('click', () => {
            isGridAspectLocked = !isGridAspectLocked;

            const lockedIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>`;
            const unlockedIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 9.9-1" /></svg>`;

            if (isGridAspectLocked) {
                lockBtn.style.color = 'var(--accent)';
                lockBtn.style.background = 'rgba(124, 58, 237, 0.1)';
                lockBtn.innerHTML = lockedIcon;
                // Auto-sync height to width when locking
                if (widthInput && heightInput) {
                    heightInput.value = widthInput.value;
                    updateGridSize();
                }
            } else {
                lockBtn.style.color = 'var(--text-muted)';
                lockBtn.style.background = 'transparent';
                lockBtn.innerHTML = unlockedIcon;
            }
        });

        const addColorBtn = document.getElementById('addColorBtn');
        const masterPalettePicker = document.getElementById('masterPalettePicker');

        if (addColorBtn && masterPalettePicker) {
            addColorBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleMasterPalette(masterPalettePicker);
            });
        }

        document.getElementById('purgePaletteBtn')?.addEventListener('click', () => {
            this.purgeUnusedColors();
        });

        document.getElementById('smartColorizeBtn')?.addEventListener('click', () => {
            this.smartColorize();
        });
        
        document.getElementById('islandColorizeBtn')?.addEventListener('click', () => {
            this.applyIslandColorize();
        });

        const rerollAllBtn = document.getElementById('rerollAllBtn');
        if (rerollAllBtn) {
            rerollAllBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.rerollPalette();
            });
        }
        
        const pinPaletteBtn = document.getElementById('pinPaletteBtn');
        if (pinPaletteBtn) {
            pinPaletteBtn.addEventListener('click', () => this.togglePalettePin());
        }

        document.getElementById('bookSizeSelect')?.addEventListener('change', (e) => {
            this.project.bookSize = e.target.value;
        });

        // ── Validate ─────────────────────────────────────
        document.getElementById('validateBtn')?.addEventListener('click', () => {
            this.validatePuzzle();
        });

        // ── Clear ────────────────────────────────────────
        document.getElementById('clearCanvasBtn')?.addEventListener('click', () => {
            if (this.gridInteraction) this.gridInteraction.saveState();
            this.project.clearGrid();
            if (this.gridInteraction && this.gridInteraction.selectionManager) {
                this.gridInteraction.selectionManager.reset();
            }
            this.updateUI();
            this.render();
        });

        // ── Save ─────────────────────────────────────────
        document.getElementById('saveBtn')?.addEventListener('click', () => this.save());
        document.getElementById('saveAsNewBtn')?.addEventListener('click', () => this.saveAsNew());

        // ── Toggle Design Visibility ─────────────────────
        document.getElementById('toggleDesignBtn')?.addEventListener('click', () => {
            if (!this.renderer) return;
            const isVisible = !this.renderer.showDesign;
            this.renderer.showDesign = isVisible;
            this.renderer.render();

            const btn = document.getElementById('toggleDesignBtn');
            const span = btn?.querySelector('span');
            if (span) span.textContent = isVisible ? 'Hide Design' : 'Show Design';

            // Toggle eye icon
            const svg = btn?.querySelector('svg');
            if (svg) {
                if (isVisible) {
                    // Eye icon
                    svg.innerHTML = `
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                    `;
                } else {
                    // Eye-off icon
                    svg.innerHTML = `
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                    `;
                }
            }
        });

        // ── Export buttons (sidebar) ─────────────────────
        document.getElementById('exportPuzzlePngBtn')?.addEventListener('click', () => {
            this.exporter.exportPuzzlePNG();
        });
        document.getElementById('exportSolutionPngBtn')?.addEventListener('click', () => {
            this.exporter.exportSolutionPNG();
        });
        document.getElementById('exportPdfBtn')?.addEventListener('click', () => {
            this.exporter.exportPDF();
        });

        // ── Export button (header) ───────────────────────
        document.getElementById('exportBtn')?.addEventListener('click', () => {
            document.getElementById('exportModal')?.classList.remove('hidden');
        });
        document.getElementById('closeExportModal')?.addEventListener('click', () => {
            document.getElementById('exportModal')?.classList.add('hidden');
        });
        document.getElementById('cancelExportModal')?.addEventListener('click', () => {
            document.getElementById('exportModal')?.classList.add('hidden');
        });

        // Modal export buttons
        document.getElementById('modalExportPuzzle')?.addEventListener('click', () => {
            this.exporter.exportPuzzlePNG();
            document.getElementById('exportModal')?.classList.add('hidden');
        });
        document.getElementById('modalExportSolution')?.addEventListener('click', () => {
            this.exporter.exportSolutionPNG();
            document.getElementById('exportModal')?.classList.add('hidden');
        });
        document.getElementById('modalExportPdf')?.addEventListener('click', () => {
            this.exporter.exportPDF();
            document.getElementById('exportModal')?.classList.add('hidden');
        });

        // ── Import ───────────────────────────────────────
        document.getElementById('importPixelBtn')?.addEventListener('click', () => {
            this.showImportModal();
        });
        document.getElementById('closeImportModal')?.addEventListener('click', () => {
            document.getElementById('importModal')?.classList.add('hidden');
        });
        document.getElementById('cancelImportBtn')?.addEventListener('click', () => {
            document.getElementById('importModal')?.classList.add('hidden');
        });

        // ── Generator ────────────────────────────────────
        document.getElementById('generateBtn')?.addEventListener('click', () => {
            this.generateDesign();
        });
        document.getElementById('randomBtn')?.addEventListener('click', () => {
            this.generateRandom();
        });
        document.getElementById('genCategorySelect')?.addEventListener('change', () => {
            this.updateDesignDropdown();
        });

        // ── Title: sidebar puzzleTitleInput → project.name + header ─
        const puzzleTitleInput = document.getElementById('puzzleTitleInput');
        const headerTitleInput = document.getElementById('projectTitleInput');

        if (puzzleTitleInput) {
            puzzleTitleInput.value = this.project.name || '';
            puzzleTitleInput.addEventListener('input', (e) => {
                const newName = e.target.value;
                this.project.name = newName;
                if (headerTitleInput) headerTitleInput.value = newName;
            });
        }
        if (headerTitleInput) {
            headerTitleInput.value = this.project.name || 'Untitled Nonogram';
            headerTitleInput.addEventListener('change', (e) => {
                const newName = e.target.value.trim() || 'Untitled Nonogram';
                this.project.name = newName;
                headerTitleInput.value = newName;
                if (puzzleTitleInput) puzzleTitleInput.value = newName;
            });
        }

        // ── Sidebar toggles ─────────────────────────────
        document.getElementById('toggleLeftSidebar')?.addEventListener('click', () => {
            document.getElementById('sidebarLeft')?.classList.toggle('collapsed');
            document.getElementById('toggleLeftSidebar')?.classList.toggle('toggled');
            setTimeout(() => {
                this.renderer.setupCanvas();
                this.render();
            }, 300);
        });

        document.getElementById('toggleRightSidebar')?.addEventListener('click', () => {
            document.getElementById('sidebarRight')?.classList.toggle('collapsed');
            document.getElementById('toggleRightSidebar')?.classList.toggle('toggled');
            setTimeout(() => {
                this.renderer.setupCanvas();
                this.render();
            }, 300);
        });

        // ── Accordions ──────────────────────────────────
        document.querySelectorAll('.accordion-header').forEach(header => {
            header.addEventListener('click', () => {
                const targetId = header.dataset.target;
                const body = document.getElementById(targetId);
                if (body) {
                    body.classList.toggle('collapsed');
                    header.classList.toggle('collapsed');
                }
            });
        });

        // ── Keyboard shortcuts ───────────────────────────
        document.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;

            if (e.ctrlKey && e.key === 'z') {
                e.preventDefault();
                if (this.gridInteraction) this.gridInteraction.undo();
            } else if (e.ctrlKey && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
                e.preventDefault();
                if (this.gridInteraction) this.gridInteraction.redo();
            } else if (e.ctrlKey && e.key === 's') {
                e.preventDefault();
                this.save();
            } else {
                // Tool shortcuts
                const keyMap = {
                    's': 'select',
                    'p': 'paint',
                    'h': 'shape',
                    'f': 'fill',
                    'e': 'erase',
                    'x': 'x'
                };
                const tool = keyMap[e.key.toLowerCase()];
                if (tool) {
                    this.setTool(tool);
                }
            }
        });

    }


    setupClipboardListeners() {
        // ── Clipboard image paste ───────────────────────
        window.addEventListener('paste', (e) => {
            const target = e.target;
            if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;

            const items = e.clipboardData?.items;
            const files = e.clipboardData?.files;

            // Try clipboard items first
            if (items) {
                for (let i = 0; i < items.length; i++) {
                    if (items[i].type.indexOf('image/') !== -1) {
                        e.preventDefault();
                        const file = items[i].getAsFile();
                        if (file) this.handlePastedImage(file);
                        return;
                    }
                }
            }
            // Fallback to files
            if (files) {
                for (let i = 0; i < files.length; i++) {
                    if (files[i].type.indexOf('image/') !== -1) {
                        e.preventDefault();
                        this.handlePastedImage(files[i]);
                        return;
                    }
                }
            }
        });

        // ── Drag-and-drop image import ──────────────────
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
                            this.handlePastedImage(files[i]);
                            return;
                        }
                    }
                }
            });
        }
    }

    // ── Tool selection ──────────────────────────────────

    setTool(tool) {
        if (this.gridInteraction) {
            this.gridInteraction.setTool(tool);
        }

        document.querySelectorAll('.tool-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tool === tool);
        });

        // Toggle Tool Options functionality
        const toolOptions = document.getElementById('toolOptions');
        const selectionOptions = document.getElementById('selectionOptions');

        if (toolOptions) toolOptions.style.display = 'none';
        if (selectionOptions) selectionOptions.style.display = 'none';

        if (tool === 'shape' && toolOptions) {
            toolOptions.style.display = 'block';
            toolOptions.classList.remove('hidden');
        } else if (tool === 'select' && selectionOptions) {
            selectionOptions.style.display = 'block';
            selectionOptions.classList.remove('hidden');
        } else {
            // Ensure they are hidden
            if (toolOptions) toolOptions.classList.add('hidden');
            if (selectionOptions) selectionOptions.classList.add('hidden');
        }
    }

    // ── Validation ──────────────────────────────────────

    validatePuzzle() {
        const resultEl = document.getElementById('validationResult');
        if (!resultEl) return;

        const filled = this.project.getFilledCount();
        if (filled === 0) {
            resultEl.style.display = 'block';
            resultEl.className = 'validation-result warning';
            resultEl.innerHTML = `
                <span class="result-icon">⚠️</span>
                <strong>Empty puzzle</strong>
                <span class="result-detail">Draw some cells first before validating.</span>
            `;
            return;
        }

        resultEl.style.display = 'block';
        resultEl.className = 'validation-result warning';
        resultEl.innerHTML = `<span class="result-icon">⏳</span> Analyzing...`;

        // Use setTimeout to let UI update before blocking solver
        setTimeout(() => {
            this.project.computeClues();

            const profileSelect = document.getElementById('volumeProfileSelect');
            const activeProfile = profileSelect ? profileSelect.value : 'none';

            let result;
            let validateType = 'standard';

            if (activeProfile !== 'none') {
                result = NonogramSolver.validateImport(
                    this.project.gridData,
                    this.project.rowClues,
                    this.project.colClues,
                    activeProfile
                );
                validateType = 'import';
                
                // Polyfill base properties for UI consistency
                if (result.metrics) {
                   result.difficulty = result.metrics.usedBacktracking ? 'expert' 
                                     : result.metrics.usedLookAhead ? 'hard'
                                     : result.metrics.usedBoundaryLogic ? 'medium' : 'easy';
                   result.unique = result.accepted || (result.rejectReason && !result.rejectReason.includes('multiple solutions')); 
                   result.solvable = result.accepted || (result.rejectReason && !result.rejectReason.includes('unsolvable'));
                } else {
                   result.difficulty = 'unknown';
                   result.unique = false;
                   result.solvable = false;
                }
            } else {
                result = NonogramSolver.validate(
                    this.project.gridData,
                    this.project.rowClues,
                    this.project.colClues
                );
            }

            this.project.difficulty = result.difficulty;

            let resultIcon = '';
            let resultTitle = '';
            let resultDetail = '';
            let resultClass = '';

            if (validateType === 'import') {
                if (result.accepted) {
                    this.project.validationState = 'unique';
                    resultClass = 'success';
                    resultIcon = '✅';
                    resultTitle = 'Accepted for Volume';
                    resultDetail = `Difficulty: ${result.difficulty}. Matches ${activeProfile} constraints.`;
                } else {
                    this.project.validationState = 'invalid';
                    resultClass = 'error';
                    resultIcon = '❌';
                    resultTitle = 'Rejected';
                    resultDetail = result.rejectReason || 'Failed volume constraints.';
                }

                // Show Auto-Break button if rejected for large clues
                const breakBtn = document.getElementById('autoFixCluesBtn');
                if (breakBtn) {
                    if (!result.accepted && result.rejectReason && result.rejectReason.includes('large clue')) {
                        breakBtn.classList.remove('hidden');
                    } else {
                        breakBtn.classList.add('hidden');
                    }
                }
                // Hide ambiguity button if rejected for other reasons
                document.getElementById('autoFixAmbiguityBtn')?.classList.add('hidden');
            } else {
                // Determine ambiguity button visibility
                const ambBtn = document.getElementById('autoFixAmbiguityBtn');
                if (ambBtn) {
                    if (result.solvable && !result.unique && result.unique !== 'timeout') {
                        ambBtn.classList.remove('hidden');
                    } else {
                        ambBtn.classList.add('hidden');
                    }
                }
                // Hide clue break button if valid
                document.getElementById('autoFixCluesBtn')?.classList.add('hidden');

                if (result.unique === true) {
                    this.project.validationState = 'unique';
                    resultClass = 'success';
                    resultIcon = '✅';
                    resultTitle = 'Unique solution!';
                    resultDetail = `Difficulty: ${result.difficulty}. This puzzle is valid for publishing.`;
                } else if (result.unique === 'timeout') {
                    this.project.validationState = 'timeout';
                    resultClass = 'warning';
                    resultIcon = '⏳';
                    resultTitle = 'Potentially Unique';
                    resultDetail = `Solver timed out after ${NonogramSolver.TIMEOUT || 60}s. Grid is likely unique but complex.`;
                } else if (result.solvable) {
                    this.project.validationState = 'multiple';
                    resultClass = 'warning';
                    resultIcon = '⚠️';
                    resultTitle = 'Multiple solutions';
                    resultDetail = 'The puzzle is solvable but has more than one valid solution. Add more filled cells to make it unique.';
                } else {
                    this.project.validationState = 'invalid';
                    resultClass = 'error';
                    resultIcon = '❌';
                    resultTitle = 'Not solvable';
                    resultDetail = 'Could not find a valid solution. Check your clues and grid design.';
                }
            }

            resultEl.className = `validation-result ${resultClass}`;
            resultEl.innerHTML = `
                <span class="result-icon">${resultIcon}</span>
                <strong>${resultTitle}</strong>
                <span class="result-detail">${resultDetail}</span>
            `;

            // Check for and display print color conflicts
            const conflicts = this.checkColorConflicts();
            if (conflicts) {
                const conflictHtml = `
                    <div class="validation-conflicts-warning" style="margin-top: 10px; padding: 10px; border-radius: 6px; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); font-size: 13px; color: #f87171; text-align: left;">
                        <strong>⚠️ Print Color Conflicts:</strong>
                        <ul style="margin: 5px 0 0; padding-left: 20px;">
                            ${conflicts.map(c => `<li>${c} used together.</li>`).join('')}
                        </ul>
                        <div style="margin-top: 6px; font-size: 11px; opacity: 0.85;">
                            These colors will clash in print. Resolve them by recoloring/merging before exporting.
                        </div>
                    </div>
                `;
                resultEl.innerHTML += conflictHtml;
            }

            // Update info panel
            document.getElementById('difficultyInfo').textContent = result.difficulty || '—';
            document.getElementById('solvableInfo').textContent =
                result.unique ? '✅ Unique' : result.solvable ? '✔️ Solvable' : '❌ No';
                
            const frustEl = document.getElementById('frustrationInfo');
            if (frustEl) {
                frustEl.textContent = result.metrics ? result.metrics.frustrationScore : '—';
            }
        }, 50);
    }

    checkColorConflicts() {
        if (!this.project || !this.project.isColorMode || !this.project.palette) return null;
        
        // Find which master colors are actually used in the grid
        const usedColors = new Set();
        const data = this.project.gridData;
        const rows = data.length;
        const cols = data[0]?.length || 0;
        
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const val = data[r][c];
                if (val > 0) {
                    const color = this.project.palette[val];
                    if (color && color.hex) {
                        const mi = MASTER_PALETTE.findIndex(m => m.hex.toUpperCase() === color.hex.toUpperCase());
                        if (mi !== -1) {
                            usedColors.add(mi);
                        }
                    }
                }
            }
        }
        
        const conflicts = [];
        if (usedColors.has(1) && usedColors.has(4)) {
            conflicts.push("Midnight Black and Chocolate Brown");
        }
        if (usedColors.has(19) && (usedColors.has(1) || usedColors.has(2))) {
            conflicts.push("Navy Blue and another dark color (Midnight Black/Dark Grey)");
        }
        if (usedColors.has(1) && usedColors.has(2)) {
            conflicts.push("Midnight Black and Dark Grey");
        }
        if (usedColors.has(7) && usedColors.has(6)) {
            conflicts.push("Bright Red and Crimson Red");
        }
        
        return conflicts.length > 0 ? conflicts : null;
    }

    autoFixAmbiguity() {
        if (!this.project) return;

        // Save state for undo
        this.gridInteraction?.saveState();
        
        let toggledCount = 0;
        let isUnique = false;
        let iterations = 0;
        const maxFixIters = 10; 

        while (!isUnique && iterations < maxFixIters) {
            iterations++;
            const rows = this.project.gridData.length;
            const cols = this.project.gridData[0].length;
            const result = NonogramSolver._solve(this.project.rowClues, this.project.colClues, rows, cols);
            
            if (result.unique === true || result.unique === 'timeout') {
                isUnique = true;
                break;
            }

            if (!result.solutions || result.solutions.length < 2) break;

            const current = this.project.gridData;
            let targetAlt = null;
            
            // Find a solution that is different from the current grid
            for (const sol of result.solutions) {
                let isDifferent = false;
                for (let r = 0; r < rows; r++) {
                    for (let c = 0; c < cols; c++) {
                        if (current[r][c] !== sol[r][c]) {
                            isDifferent = true;
                            break;
                        }
                    }
                    if (isDifferent) break;
                }
                if (isDifferent) {
                    targetAlt = sol;
                    break;
                }
            }

            if (!targetAlt) break;

            let found = false;
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    if (current[r][c] !== targetAlt[r][c]) {
                        // Toggle this pixel to break the symmetry
                        this.project.gridData[r][c] = targetAlt[r][c];
                        found = true;
                        break;
                    }
                }
                if (found) break;
            }

            if (found) {
                toggledCount++;
                this.project.computeClues();
            } else {
                break;
            }
        }

        if (toggledCount > 0) {
            this.render();
            this.validate();
            
            const toast = document.createElement('div');
            toast.className = 'toast success';
            toast.textContent = `Auto-Fixed Uniqueness: Adjusted ${toggledCount} pixel(s) to make puzzle unique.`;
            document.body.appendChild(toast);
            setTimeout(() => {
                toast.classList.add('fade-out');
                setTimeout(() => toast.remove(), 300);
            }, 3000);
        }
    }

    autoBreakClues() {
        if (!this.project) return;
        
        // Save state for undo
        this.gridInteraction?.saveState();
        
        const profileSelect = document.getElementById('volumeProfileSelect');
        const activeProfile = profileSelect ? profileSelect.value : 'none';
        
        if (activeProfile === 'none') {
            alert("No active volume profile selected.");
            return;
        }

        const profile = NonogramSolver.DIFFICULTY_PROFILES[activeProfile];
        
        if (!profile || !profile.maxClueRatio) {
            alert("This profile does not restrict clue size.");
            return;
        }

        const removedCount = this.project.autoBreakLargeClues(profile.maxClueRatio);
        
        if (removedCount > 0) {
            // Recompute clues inside project just to be safe
            this.project.computeClues();
            
            // Show toast
            const toast = document.createElement('div');
            toast.className = 'toast success';
            toast.textContent = `Auto-Fixed: Removed ${removedCount} pixel(s).`;
            document.body.appendChild(toast);
            setTimeout(() => {
                toast.classList.add('fade-out');
                setTimeout(() => toast.remove(), 300);
            }, 3000);
            
            this.render();
            // Re-validate instantly
            this.validatePuzzle();
        } else {
            alert("No offending clues found or they couldn't be broken further.");
        }
    }

    // ── Import ──────────────────────────────────────────

    async showImportModal() {
        const modal = document.getElementById('importModal');
        const listEl = document.getElementById('importProjectList');
        if (!modal || !listEl) return;

        modal.classList.remove('hidden');
        listEl.innerHTML = '<p class="text-muted">Loading projects...</p>';

        try {
            const collections = await storage._getAllFromStore('collections');
            const pixelProjects = (collections || []).filter(c => c.type === 'pixel' || !c.type);

            if (pixelProjects.length === 0) {
                listEl.innerHTML = '<p class="text-muted">No pixel projects found. Create one first in the Pixel Editor.</p>';
                return;
            }

            listEl.innerHTML = '';
            pixelProjects.forEach(proj => {
                const item = document.createElement('div');
                item.className = 'import-project-item';
                item.innerHTML = `
                    <div class="import-project-thumb">
                        ${proj.thumbnail
                        ? `<img src="${proj.thumbnail}" alt="${proj.name}">`
                        : `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                                <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
                                <rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
                            </svg>`
                    }
                    </div>
                    <div class="import-project-info">
                        <div class="import-project-name">${proj.name || 'Untitled'}</div>
                        <div class="import-project-meta">${proj.gridSize || '?'}</div>
                    </div>
                `;
                item.addEventListener('click', () => {
                    this.importPixelProject(proj);
                    modal.classList.add('hidden');
                });
                listEl.appendChild(item);
            });
        } catch (err) {
            console.error('[NonogramEditor] Import list error:', err);
            listEl.innerHTML = '<p class="text-muted">Failed to load projects.</p>';
        }
    }

    importPixelProject(pixelProject) {
        if (!pixelProject.gridData) {
            alert('Selected project has no grid data.');
            return;
        }

        this.project.importFromPixelGrid(pixelProject.gridData, pixelProject.gridSize);

        // Sync grid size dropdown
        const gridSizeSelect = document.getElementById('gridSizeSelect');
        if (gridSizeSelect) {
            // Add option if not in list
            const opts = Array.from(gridSizeSelect.options).map(o => o.value);
            if (!opts.includes(this.project.gridSize)) {
                const opt = document.createElement('option');
                opt.value = this.project.gridSize;
                const [w, h] = this.project.gridSize.split('x');
                opt.textContent = `${w} × ${h} (Custom)`;
                gridSizeSelect.appendChild(opt);
            }
            gridSizeSelect.value = this.project.gridSize;
        }

        this.saveState();
        this.updateUI();
        this.render();
    }

    // ── Colour import helpers ────────────────────────────

    /**
     * Find the nearest MASTER_PALETTE index for an RGB colour.
     * Uses perceptual (redmean) distance. Skips index 0 (white/background).
     */
    _findNearestMasterColor(r, g, b) {
        let minDist = Infinity;
        let nearest = 1;
        for (let i = 1; i < MASTER_PALETTE.length; i++) {
            const hex = MASTER_PALETTE[i].hex;
            const pr = parseInt(hex.slice(1, 3), 16);
            const pg = parseInt(hex.slice(3, 5), 16);
            const pb = parseInt(hex.slice(5, 7), 16);
            const rmean = (r + pr) / 2;
            const dr = r - pr, dg = g - pg, db = b - pb;
            const dist = Math.sqrt((2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db);
            if (dist < minDist) { minDist = dist; nearest = i; }
        }
        return nearest;
    }

    /**
     * Import a pixel area from an image canvas as a colour nonogram grid.
     * @param {ImageData.data} pixels - flat RGBA pixel array
     * @param {number} imgW / imgH - dimensions of the source image
     * @param {number} gridX, gridY, gridW, gridH - bounding box of the design grid in the image
     * @param {number} bgR, bgG, bgB - detected background colour
     */
    _importColorGrid(pixels, imgW, imgH, gridX, gridY, gridW, gridH, bgR, bgG, bgB) {
        const { cols, rows } = this.project.getGridDimensions();
        const cellW = gridW / cols;
        const cellH = gridH / rows;

        // Phase 1: sample each cell and map to master palette
        const masterIndexGrid = [];
        const usedMasterIndices = new Set();
        const warnings = [];

        for (let r = 0; r < rows; r++) {
            masterIndexGrid[r] = [];
            for (let c = 0; c < cols; c++) {
                const px = Math.floor(gridX + c * cellW + cellW / 2);
                const py = Math.floor(gridY + r * cellH + cellH / 2);

                if (px < 0 || px >= imgW || py < 0 || py >= imgH) {
                    masterIndexGrid[r][c] = -1; // empty
                    continue;
                }

                const idx = (py * imgW + px) * 4;
                const rVal = pixels[idx], gVal = pixels[idx + 1], bVal = pixels[idx + 2];

                // Distance from background
                const bgDist = Math.sqrt(
                    (bgR - rVal) ** 2 + (bgG - gVal) ** 2 + (bgB - bVal) ** 2
                );

                if (bgDist < 40) {
                    masterIndexGrid[r][c] = -1; // empty
                } else {
                    const mi = this._findNearestMasterColor(rVal, gVal, bVal);
                    masterIndexGrid[r][c] = mi;
                    usedMasterIndices.add(mi);
                }
            }
        }

        // Phase 1b: Post-process to resolve KDP print similarity conflicts only if they co-exist
        if (usedMasterIndices.has(19) && (usedMasterIndices.has(1) || usedMasterIndices.has(2))) { // Navy Blue -> Royal Blue
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    if (masterIndexGrid[r][c] === 19) masterIndexGrid[r][c] = 16;
                }
            }
            usedMasterIndices.delete(19);
            usedMasterIndices.add(16);
            warnings.push("Navy Blue co-existed with another dark color (Midnight Black/Dark Grey): auto-replaced Navy Blue with Royal Blue for printing contrast.");
        }
        if (usedMasterIndices.has(1) && usedMasterIndices.has(4)) { // Midnight Black and Chocolate Brown
            let replacement = 25; // Lighter Brown
            let note = "Lighter Brown";
            if (usedMasterIndices.has(25)) {
                if (!usedMasterIndices.has(24)) {
                    replacement = 24; // Olive Green
                    note = "Olive Green";
                } else {
                    replacement = 5; // Tan / Beige
                    note = "Tan / Beige";
                }
            }
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    if (masterIndexGrid[r][c] === 4) masterIndexGrid[r][c] = replacement;
                }
            }
            usedMasterIndices.delete(4);
            usedMasterIndices.add(replacement);
            warnings.push(`Midnight Black and Chocolate Brown co-existed: auto-replaced Chocolate Brown with ${note} for printing contrast.`);
        }
        if (usedMasterIndices.has(1) && usedMasterIndices.has(2)) { // Midnight Black -> Dark Grey -> Light Grey
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    if (masterIndexGrid[r][c] === 2) masterIndexGrid[r][c] = 3;
                }
            }
            usedMasterIndices.delete(2);
            usedMasterIndices.add(3);
            warnings.push("Midnight Black and Dark Grey co-existed: auto-replaced Dark Grey with Light Grey for printing contrast.");
        }
        if (usedMasterIndices.has(7) && usedMasterIndices.has(6)) { // Bright Red and Crimson Red -> Bright Red
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    if (masterIndexGrid[r][c] === 6) masterIndexGrid[r][c] = 7;
                }
            }
            usedMasterIndices.delete(6);
            usedMasterIndices.add(7);
            warnings.push("Bright Red and Crimson Red co-existed: auto-replaced Crimson Red with Bright Red for printing contrast.");
        }

        // Phase 2: build local palette (index 0 = background, 1+ = colours)
        const sortedIndices = [...usedMasterIndices].sort((a, b) => a - b);
        const masterToLocal = new Map();
        const palette = [{ hex: '#ffffff', name: 'Background', isVisible: false }];
        sortedIndices.forEach((mi, li) => {
            masterToLocal.set(mi, li + 1);
            palette.push({
                hex: MASTER_PALETTE[mi].hex,
                name: MASTER_PALETTE[mi].name,
                isVisible: true,
                number: li + 1
            });
        });

        // Phase 3: write grid with local palette indices
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const mi = masterIndexGrid[r][c];
                this.project.gridData[r][c] = mi === -1 ? 0 : masterToLocal.get(mi);
            }
        }

        // Enable colour mode
        this.project.palette = palette;
        this.project.isColorMode = sortedIndices.length > 0;
        this.project.importWarnings = warnings;
    }

    // ── Clipboard paste (image → grid) ─────────────────

    /**
     * Detect the design grid bounding box in a full nonogram puzzle image.
     * Looks for the gray corner block (top-left) to find where the design starts.
     * Returns { gridX, gridY, gridW, gridH } or null.
     */
    _detectNonogramGrid(pixels, imgW, imgH) {
        // Step 1: Check if top-left area is a gray block.
        // Sample a few pixels in from the corner to avoid any border.
        const sampleX = Math.min(5, Math.floor(imgW * 0.03));
        const sampleY = Math.min(5, Math.floor(imgH * 0.03));
        const sIdx = (sampleY * imgW + sampleX) * 4;
        const sR = pixels[sIdx], sG = pixels[sIdx + 1], sB = pixels[sIdx + 2];

        // Gray means R≈G≈B and in the mid-range (not white, not black)
        const isGray = Math.abs(sR - sG) < 30 && Math.abs(sG - sB) < 30 &&
            sR > 100 && sR < 240;

        if (!isGray) {
            console.log('[GridDetect] No gray corner block found, using fallback.');
            return null;
        }

        console.log(`[GridDetect] Gray block detected: rgb(${sR},${sG},${sB})`);
        const grayR = sR, grayG = sG, grayB = sB;

        // Step 2: Find the right and bottom edges of the gray block.
        const isGrayPixel = (x, y) => {
            const i = (y * imgW + x) * 4;
            const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
            const diff = Math.abs(r - grayR) + Math.abs(g - grayG) + Math.abs(b - grayB);
            return diff < 60;
        };

        let grayRight = sampleX;
        for (let x = sampleX; x < imgW; x++) {
            if (!isGrayPixel(x, sampleY)) { grayRight = x; break; }
        }

        let grayBottom = sampleY;
        for (let y = sampleY; y < imgH; y++) {
            if (!isGrayPixel(sampleX, y)) { grayBottom = y; break; }
        }

        console.log(`[GridDetect] Gray block ends at right=${grayRight}, bottom=${grayBottom}`);

        if (grayRight < 10 || grayBottom < 10) {
            console.log('[GridDetect] Gray block too small, using fallback.');
            return null;
        }

        // Step 3: Find the outer border of the design grid.
        const isDark = (x, y) => {
            const i = (y * imgW + x) * 4;
            return (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3 < 128;
        };

        // Scan for rightmost vertical border line
        let gridRight = imgW - 1;
        for (let x = imgW - 1; x > grayRight; x--) {
            let darkCount = 0;
            const scanStart = grayBottom;
            const scanEnd = Math.min(imgH, grayBottom + Math.floor((imgH - grayBottom) * 0.5));
            for (let y = scanStart; y < scanEnd; y++) {
                if (isDark(x, y)) darkCount++;
            }
            if (darkCount > (scanEnd - scanStart) * 0.5) {
                gridRight = x;
                break;
            }
        }

        // Scan for bottommost horizontal border line
        let gridBottom = imgH - 1;
        for (let y = imgH - 1; y > grayBottom; y--) {
            let darkCount = 0;
            const scanStart = grayRight;
            const scanEnd = Math.min(imgW, grayRight + Math.floor((imgW - grayRight) * 0.5));
            for (let x = scanStart; x < scanEnd; x++) {
                if (isDark(x, y)) darkCount++;
            }
            if (darkCount > (scanEnd - scanStart) * 0.5) {
                gridBottom = y;
                break;
            }
        }

        const gridX = grayRight;
        const gridY = grayBottom;
        const gridW = gridRight - grayRight;
        const gridH = gridBottom - grayBottom;

        if (gridW < 20 || gridH < 20) {
            console.log('[GridDetect] Design grid area too small, using fallback.');
            return null;
        }

        console.log(`[GridDetect] Design grid at (${gridX},${gridY}) size ${gridW}x${gridH}`);
        return { gridX, gridY, gridW, gridH };
    }

    handlePastedImage(file) {
        // Thin wrapper — delegates to the static parser, then updates the live editor UI
        NonogramEditor.parseImageFileIntoProject(file, this.project).then(() => {
            // Sync name fields in the editor header
            const name = this.project.name;
            const puzzleTitleInput = document.getElementById('puzzleTitleInput');
            if (puzzleTitleInput) puzzleTitleInput.value = name;
            const headerTitleInput = document.getElementById('projectTitleInput');
            if (headerTitleInput) headerTitleInput.value = name;

            this.saveState();
            this.updateUI();
            this.render();

            if (this.project.importWarnings && this.project.importWarnings.length > 0) {
                this.showImportWarningsBanner();
            } else {
                document.getElementById('importWarningsBanner')?.remove();
            }
        });
    }

    /**
     * Parse a PNG/JPEG file into a NonogramProject.
     * Static so it can be called from the dashboard batch importer without a live editor instance.
     *
     * Steps:
     *   1. Extract design name from filename (guillemets, chevrons, or bare name)
     *   2. Load image pixels into an offscreen canvas
     *   3. Run grid detection → _importColorGrid (or fallback bounding-box approach)
     *   4. computeClues()
     *
     * @param {File}            file    - the image file to parse
     * @param {NonogramProject} project - project instance to write grid data into (mutated in place)
     * @returns {Promise<void>} resolves when grid data + clues are written
     */
    static parseImageFileIntoProject(file, project) {
        return new Promise((resolve, reject) => {
            // 1. Extract design name from filename
            let designName = '';
            if (file instanceof File) {
                const fileName = file.name;
                const guillemetMatch = fileName.match(/«(.*?)»/);
                const chevronMatch   = fileName.match(/<<(.*?)>>/);
                if (guillemetMatch) {
                    designName = guillemetMatch[1];
                } else if (chevronMatch) {
                    designName = chevronMatch[1];
                } else {
                    const dotIndex = fileName.lastIndexOf('.');
                    designName = dotIndex !== -1 ? fileName.substring(0, dotIndex) : fileName;
                }
            }

            if (designName) {
                project.name        = designName;
                project.collectionId = null;
                project.id          = project.generateId();
                console.log(`[NonogramEditor] parseImageFileIntoProject: name="${designName}"`);
            }

            // 2. Load image via FileReader
            const reader = new FileReader();
            reader.onerror = () => reject(new Error(`FileReader failed for ${file.name}`));
            reader.onload = (e) => {
                const img = new Image();
                img.onerror = () => reject(new Error(`Image decode failed for ${file.name}`));
                img.onload = () => {
                    const imgW = img.naturalWidth;
                    const imgH = img.naturalHeight;

                    const canvas = document.createElement('canvas');
                    canvas.width  = imgW;
                    canvas.height = imgH;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, 0, 0);
                    const pixels = ctx.getImageData(0, 0, imgW, imgH).data;

                    // 3a. Helper: find nearest MASTER_PALETTE index (same logic as instance method)
                    const findNearest = (r, g, b) => {
                        let minDist = Infinity, nearest = 1;
                        for (let i = 1; i < MASTER_PALETTE.length; i++) {
                            const hex = MASTER_PALETTE[i].hex;
                            const pr = parseInt(hex.slice(1, 3), 16);
                            const pg = parseInt(hex.slice(3, 5), 16);
                            const pb = parseInt(hex.slice(5, 7), 16);
                            const rmean = (r + pr) / 2;
                            const dr = r - pr, dg = g - pg, db = b - pb;
                            const dist = Math.sqrt((2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db);
                            if (dist < minDist) { minDist = dist; nearest = i; }
                        }
                        return nearest;
                    };

                    // 3b. importColorGrid standalone (mirrors instance _importColorGrid)
                    const importColorGrid = (gridX, gridY, gridW, gridH, bgR, bgG, bgB) => {
                        const { cols, rows } = project.getGridDimensions();
                        const cellW = gridW / cols;
                        const cellH = gridH / rows;
                        const masterIndexGrid = [];
                        const usedMasterIndices = new Set();
                        const warnings = [];

                        for (let r = 0; r < rows; r++) {
                            masterIndexGrid[r] = [];
                            for (let c = 0; c < cols; c++) {
                                const px = Math.floor(gridX + c * cellW + cellW / 2);
                                const py = Math.floor(gridY + r * cellH + cellH / 2);
                                if (px < 0 || px >= imgW || py < 0 || py >= imgH) {
                                    masterIndexGrid[r][c] = -1; continue;
                                }
                                const idx = (py * imgW + px) * 4;
                                const rV = pixels[idx], gV = pixels[idx + 1], bV = pixels[idx + 2];
                                const bgDist = Math.sqrt((bgR - rV) ** 2 + (bgG - gV) ** 2 + (bgB - bV) ** 2);
                                if (bgDist < 40) {
                                    masterIndexGrid[r][c] = -1;
                                } else {
                                    const mi = findNearest(rV, gV, bV);
                                    masterIndexGrid[r][c] = mi;
                                    usedMasterIndices.add(mi);
                                }
                            }
                        }

                        // Phase 1b: Post-process to resolve KDP print similarity conflicts only if they co-exist
                        if (usedMasterIndices.has(19) && (usedMasterIndices.has(1) || usedMasterIndices.has(2))) { // Navy Blue -> Royal Blue
                            for (let r = 0; r < rows; r++) {
                                for (let c = 0; c < cols; c++) {
                                    if (masterIndexGrid[r][c] === 19) masterIndexGrid[r][c] = 16;
                                }
                            }
                            usedMasterIndices.delete(19);
                            usedMasterIndices.add(16);
                            warnings.push("Navy Blue co-existed with another dark color (Midnight Black/Dark Grey): auto-replaced Navy Blue with Royal Blue for printing contrast.");
                        }
                        if (usedMasterIndices.has(1) && usedMasterIndices.has(4)) { // Midnight Black and Chocolate Brown
                            let replacement = 25; // Lighter Brown
                            let note = "Lighter Brown";
                            if (usedMasterIndices.has(25)) {
                                if (!usedMasterIndices.has(24)) {
                                    replacement = 24; // Olive Green
                                    note = "Olive Green";
                                } else {
                                    replacement = 5; // Tan / Beige
                                    note = "Tan / Beige";
                                }
                            }
                            for (let r = 0; r < rows; r++) {
                                for (let c = 0; c < cols; c++) {
                                    if (masterIndexGrid[r][c] === 4) masterIndexGrid[r][c] = replacement;
                                }
                            }
                            usedMasterIndices.delete(4);
                            usedMasterIndices.add(replacement);
                            warnings.push(`Midnight Black and Chocolate Brown co-existed: auto-replaced Chocolate Brown with ${note} for printing contrast.`);
                        }
                        if (usedMasterIndices.has(1) && usedMasterIndices.has(2)) { // Midnight Black -> Dark Grey -> Light Grey
                            for (let r = 0; r < rows; r++) {
                                for (let c = 0; c < cols; c++) {
                                    if (masterIndexGrid[r][c] === 2) masterIndexGrid[r][c] = 3;
                                }
                            }
                            usedMasterIndices.delete(2);
                            usedMasterIndices.add(3);
                            warnings.push("Midnight Black and Dark Grey co-existed: auto-replaced Dark Grey with Light Grey for printing contrast.");
                        }
                        if (usedMasterIndices.has(7) && usedMasterIndices.has(6)) { // Bright Red and Crimson Red -> Bright Red
                            for (let r = 0; r < rows; r++) {
                                for (let c = 0; c < cols; c++) {
                                    if (masterIndexGrid[r][c] === 6) masterIndexGrid[r][c] = 7;
                                }
                            }
                            usedMasterIndices.delete(6);
                            usedMasterIndices.add(7);
                            warnings.push("Bright Red and Crimson Red co-existed: auto-replaced Crimson Red with Bright Red for printing contrast.");
                        }

                        const sortedIndices = [...usedMasterIndices].sort((a, b) => a - b);
                        const masterToLocal = new Map();
                        const palette = [{ hex: '#ffffff', name: 'Background', isVisible: false }];
                        sortedIndices.forEach((mi, li) => {
                            masterToLocal.set(mi, li + 1);
                            palette.push({ hex: MASTER_PALETTE[mi].hex, name: MASTER_PALETTE[mi].name, isVisible: true, number: li + 1 });
                        });

                        for (let r = 0; r < rows; r++) {
                            for (let c = 0; c < cols; c++) {
                                const mi = masterIndexGrid[r][c];
                                project.gridData[r][c] = mi === -1 ? 0 : masterToLocal.get(mi);
                            }
                        }
                        project.palette     = palette;
                        project.isColorMode = sortedIndices.length > 0;
                        project.importWarnings = warnings;
                    };

                    // 3c. Find lightest pixel (background)
                    let bgR = 255, bgG = 255, bgB = 255, maxL = -1;
                    for (let i = 0; i < pixels.length; i += 4) {
                        const l = pixels[i] + pixels[i + 1] + pixels[i + 2];
                        if (l > maxL) { maxL = l; bgR = pixels[i]; bgG = pixels[i + 1]; bgB = pixels[i + 2]; if (maxL === 765) break; }
                    }

                    // 3d. Try gray-corner grid detection
                    const sX = Math.min(5, Math.floor(imgW * 0.03));
                    const sY = Math.min(5, Math.floor(imgH * 0.03));
                    const sIdx = (sY * imgW + sX) * 4;
                    const sR = pixels[sIdx], sG = pixels[sIdx + 1], sB = pixels[sIdx + 2];
                    const isGray = Math.abs(sR - sG) < 30 && Math.abs(sG - sB) < 30 && sR > 100 && sR < 240;

                    if (isGray) {
                        const isGrayPx = (x, y) => {
                            const i = (y * imgW + x) * 4;
                            return Math.abs(pixels[i] - sR) + Math.abs(pixels[i+1] - sG) + Math.abs(pixels[i+2] - sB) < 60;
                        };
                        let grayRight = sX;
                        for (let x = sX; x < imgW; x++) { if (!isGrayPx(x, sY)) { grayRight = x; break; } }
                        let grayBottom = sY;
                        for (let y = sY; y < imgH; y++) { if (!isGrayPx(sX, y)) { grayBottom = y; break; } }

                        if (grayRight >= 10 && grayBottom >= 10) {
                            const isDark = (x, y) => (pixels[(y * imgW + x) * 4] + pixels[(y * imgW + x) * 4 + 1] + pixels[(y * imgW + x) * 4 + 2]) / 3 < 128;
                            let gridRight = imgW - 1;
                            for (let x = imgW - 1; x > grayRight; x--) {
                                let dk = 0;
                                const se = Math.min(imgH, grayBottom + Math.floor((imgH - grayBottom) * 0.5));
                                for (let y = grayBottom; y < se; y++) if (isDark(x, y)) dk++;
                                if (dk > (se - grayBottom) * 0.5) { gridRight = x; break; }
                            }
                            let gridBottom = imgH - 1;
                            for (let y = imgH - 1; y > grayBottom; y--) {
                                let dk = 0;
                                const se = Math.min(imgW, grayRight + Math.floor((imgW - grayRight) * 0.5));
                                for (let x = grayRight; x < se; x++) if (isDark(x, y)) dk++;
                                if (dk > (se - grayRight) * 0.5) { gridBottom = y; break; }
                            }
                            const gW = gridRight - grayRight, gH = gridBottom - grayBottom;
                            if (gW >= 20 && gH >= 20) {
                                importColorGrid(grayRight, grayBottom, gW, gH, bgR, bgG, bgB);
                                project.computeClues();
                                return resolve();
                            }
                        }
                    }

                    // 3e. Fallback: bounding-box crop
                    const xSums = new Int32Array(imgW);
                    const ySums = new Int32Array(imgH);
                    for (let y = 0; y < imgH; y++) {
                        for (let x = 0; x < imgW; x++) {
                            const idx = (y * imgW + x) * 4;
                            const dist = Math.sqrt((bgR - pixels[idx]) ** 2 + (bgG - pixels[idx+1]) ** 2 + (bgB - pixels[idx+2]) ** 2);
                            if (pixels[idx + 3] > 128 && dist > 30) { xSums[x]++; ySums[y]++; }
                        }
                    }
                    const thX = imgH * 0.05, thY = imgW * 0.05;
                    let boxL = 0; while (boxL < imgW && xSums[boxL] < thX) boxL++;
                    let boxR = imgW - 1; while (boxR >= 0 && xSums[boxR] < thX) boxR--;
                    let boxT = 0; while (boxT < imgH && ySums[boxT] < thY) boxT++;
                    let boxB = imgH - 1; while (boxB >= 0 && ySums[boxB] < thY) boxB--;
                    if (boxL > boxR || boxT > boxB) { boxL = 0; boxR = imgW - 1; boxT = 0; boxB = imgH - 1; }

                    importColorGrid(boxL, boxT, boxR - boxL + 1, boxB - boxT + 1, bgR, bgG, bgB);
                    project.computeClues();
                    resolve();
                };
                img.src = e.target.result;
            };
            reader.readAsDataURL(file);
        });
    }

    // ── Pattern Generator — SVG Library ─────────────────────

    /** State for the SVG-based generator */
    _genState = {
        mode: 'svg',           // 'svg' | 'shapes'
        category: 'fantasy',   // current category key
        selectedId: null,      // selected SvgLibrary entry id
        renderMode: 'binary',  // 'binary' | 'color'
        difficulty: 'medium',  // 'easy' | 'medium' | 'hard' | 'any'
        chipEntries: [],       // entries currently shown in chip grid
    };

    populateGeneratorUI() {
        this._initGeneratorModeTabs();
        this._initCategoryPills();
        this._initChipGridSearch();
        this._initRenderDifficultyToggles();
        this._initShapesFallback();
        this._renderChipGrid(getByCategory(this._genState.category));

        // SVG Apply button
        const svgBtn = document.getElementById('svgGenerateBtn');
        if (svgBtn) {
            svgBtn.addEventListener('click', () => this.generateFromSVG());
        }
    }

    /** Mode tabs: SVG Library | Shapes */
    _initGeneratorModeTabs() {
        const tabs = document.querySelectorAll('#genModeTabs .gen-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                this._genState.mode = tab.dataset.mode;
                document.getElementById('genSvgPanel').style.display = tab.dataset.mode === 'svg' ? '' : 'none';
                document.getElementById('genShapesPanel').style.display = tab.dataset.mode === 'shapes' ? '' : 'none';
            });
        });
    }

    /** Category pills */
    _initCategoryPills() {
        const container = document.getElementById('genCategoryTabs');
        if (!container) return;

        // Add "All" pill
        const allPill = document.createElement('button');
        allPill.className = 'gen-cat-pill';
        allPill.textContent = '✨ All';
        allPill.dataset.cat = 'all';
        container.appendChild(allPill);

        for (const [key, meta] of Object.entries(SVG_CATEGORIES)) {
            const pill = document.createElement('button');
            pill.className = 'gen-cat-pill';
            pill.textContent = meta.label;
            pill.dataset.cat = key;
            container.appendChild(pill);
        }

        // Set first active
        const firstPill = container.querySelector('[data-cat="fantasy"]');
        if (firstPill) firstPill.classList.add('active');

        container.addEventListener('click', (e) => {
            const pill = e.target.closest('.gen-cat-pill');
            if (!pill) return;
            container.querySelectorAll('.gen-cat-pill').forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            this._genState.category = pill.dataset.cat;
            // Clear search when changing category
            const searchInput = document.getElementById('genSearchInput');
            if (searchInput) searchInput.value = '';
            document.getElementById('genSearchClear').style.display = 'none';
            const entries = pill.dataset.cat === 'all' ? SVG_LIBRARY : getByCategory(pill.dataset.cat);
            this._renderChipGrid(entries);
        });
    }

    /** Search input */
    _initChipGridSearch() {
        const input = document.getElementById('genSearchInput');
        const clear = document.getElementById('genSearchClear');
        if (!input) return;

        let debounce = null;
        input.addEventListener('input', () => {
            clearTimeout(debounce);
            debounce = setTimeout(() => {
                const q = input.value.trim();
                clear.style.display = q ? '' : 'none';
                if (q) {
                    // Deactivate category when searching
                    document.querySelectorAll('.gen-cat-pill').forEach(p => p.classList.remove('active'));
                    this._renderChipGrid(searchLibrary(q));
                } else {
                    const cat = this._genState.category;
                    const entries = cat === 'all' ? SVG_LIBRARY : getByCategory(cat);
                    this._renderChipGrid(entries);
                }
            }, 180);
        });

        clear.addEventListener('click', () => {
            input.value = '';
            clear.style.display = 'none';
            const cat = this._genState.category;
            const entries = cat === 'all' ? SVG_LIBRARY : getByCategory(cat);
            this._renderChipGrid(entries);
        });
    }

    /** Render/Difficulty toggle groups */
    _initRenderDifficultyToggles() {
        ['genRenderMode', 'genDifficulty'].forEach(groupId => {
            const group = document.getElementById(groupId);
            if (!group) return;
            group.addEventListener('click', (e) => {
                const btn = e.target.closest('.gen-toggle');
                if (!btn) return;
                group.querySelectorAll('.gen-toggle').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                if (groupId === 'genRenderMode') this._genState.renderMode = btn.dataset.value;
                else this._genState.difficulty = btn.dataset.value;
            });
        });
    }

    /** Keep existing shapes fallback wired up */
    _initShapesFallback() {
        const catSelect = document.getElementById('genCategorySelect');
        if (!catSelect) return;
        catSelect.innerHTML = '';
        const cats = NonogramPatternGenerator.CATEGORIES;
        for (const [key, val] of Object.entries(cats)) {
            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = val.label;
            catSelect.appendChild(opt);
        }
        catSelect.addEventListener('change', () => this._updateShapesDesignDropdown());
        this._updateShapesDesignDropdown();

        const genBtn = document.getElementById('generateBtn');
        if (genBtn) genBtn.addEventListener('click', () => this._generateShape());
    }

    _updateShapesDesignDropdown() {
        const catSelect = document.getElementById('genCategorySelect');
        const designSelect = document.getElementById('genDesignSelect');
        if (!catSelect || !designSelect) return;
        const cats = NonogramPatternGenerator.CATEGORIES;
        const designs = cats[catSelect.value]?.designs || [];
        designSelect.innerHTML = '';
        designs.forEach(d => {
            const opt = document.createElement('option');
            opt.value = d;
            opt.textContent = d;
            designSelect.appendChild(opt);
        });
    }

    _generateShape() {
        const catSelect = document.getElementById('genCategorySelect');
        const designSelect = document.getElementById('genDesignSelect');
        if (!catSelect || !designSelect) return;
        const { cols, rows } = this.project.getGridDimensions();
        const size = Math.max(cols, rows);
        const grid = NonogramPatternGenerator.generate(catSelect.value, designSelect.value, size);
        this._applyGeneratedGrid(grid, size);
    }

    /**
     * Render the icon chip grid with given entries.
     */
    async _renderChipGrid(entries) {
        const grid = document.getElementById('genChipGrid');
        if (!grid) return;
        grid.innerHTML = '';
        this._genState.chipEntries = entries;
        this._genState.selectedId = null;

        const svgBtn = document.getElementById('svgGenerateBtn');
        if (svgBtn) { svgBtn.disabled = true; }
        const hint = document.getElementById('genHint');
        if (hint) hint.textContent = `${entries.length} designs — select one`;
        document.getElementById('genQualityBar').style.display = 'none';

        if (entries.length === 0) {
            grid.innerHTML = '<p style="grid-column:1/-1;font-size:11px;color:var(--text-muted);text-align:center;padding:12px 0;">No results</p>';
            return;
        }

        entries.forEach(entry => {
            const chip = document.createElement('div');
            chip.className = 'gen-chip loading';
            chip.dataset.id = entry.id;
            chip.title = entry.name;

            const canvas = document.createElement('canvas');
            canvas.className = 'gen-chip-canvas';
            canvas.width = 36;
            canvas.height = 36;

            const label = document.createElement('span');
            label.className = 'gen-chip-label';
            label.textContent = entry.name;

            chip.appendChild(canvas);
            chip.appendChild(label);
            grid.appendChild(chip);

            // Load icon preview asynchronously
            this._loadChipPreview(entry, canvas, chip);

            chip.addEventListener('click', () => this._selectChip(entry, chip));
        });
    }

    /** Load a small preview render into the chip canvas */
    async _loadChipPreview(entry, canvas, chipEl) {
        // Use inlineSvg directly (offline, e.g. pixel-art digits) or build Iconify CDN URL
        const source = entry.inlineSvg ||
            NonogramSVGRasterizer.iconifyUrl(entry.iconifyId, {
                color: entry.colorMode === 'bw' ? '000000' : undefined,
            });
        try {
            const { grid } = await NonogramSVGRasterizer.rasterize(source, 36, 36, {
                mode: entry.colorMode === 'color' ? 'color' : 'binary',
                palette: this.project?.palette || [],
                threshold: 60,
            });

            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, 36, 36);

            const palette = this.project?.palette || [];
            for (let y = 0; y < 36; y++) {
                for (let x = 0; x < 36; x++) {
                    const v = grid[y]?.[x] ?? 0;
                    if (v > 0) {
                        if (entry.colorMode === 'color' && palette[v]) {
                            ctx.fillStyle = palette[v].hex || '#222';
                        } else {
                            ctx.fillStyle = '#1a1a2e';
                        }
                        ctx.fillRect(x, y, 1, 1);
                    }
                }
            }
            chipEl.classList.remove('loading');
        } catch {
            chipEl.innerHTML = `<span class="gen-chip-error">🖼</span><span class="gen-chip-label">${entry.name}</span>`;
            chipEl.classList.remove('loading');
        }
    }

    /** Handle chip selection */
    _selectChip(entry, chipEl) {
        document.querySelectorAll('.gen-chip').forEach(c => c.classList.remove('selected'));
        chipEl.classList.add('selected');
        this._genState.selectedId = entry.id;

        const svgBtn = document.getElementById('svgGenerateBtn');
        if (svgBtn) svgBtn.disabled = false;

        // Show quality preview for current grid size
        this._updateQualityPreview(entry);

        const hint = document.getElementById('genHint');
        if (hint) hint.textContent = `"${entry.name}" — min ${entry.minGrid}×${entry.minGrid}, best at ${entry.recommendedGrid}×${entry.recommendedGrid}`;
    }

    /** Show quality bar based on current grid vs recommended */
    _updateQualityPreview(entry) {
        const bar = document.getElementById('genQualityBar');
        const fill = document.getElementById('genQualityFill');
        const value = document.getElementById('genQualityValue');
        const label = document.getElementById('genQualityLabel');
        if (!bar || !fill || !value) return;

        const { cols, rows } = this.project.getGridDimensions();
        const gridMin = Math.min(cols, rows);
        const isPortrait = rows >= cols;

        let score;
        if (gridMin < entry.minGrid) {
            score = 0.2;
        } else if (gridMin < entry.recommendedGrid) {
            score = 0.5 + 0.3 * ((gridMin - entry.minGrid) / (entry.recommendedGrid - entry.minGrid));
        } else {
            score = 0.85 + Math.min(0.15, (gridMin - entry.recommendedGrid) / entry.recommendedGrid * 0.5);
        }
        score = Math.min(1, score);

        bar.style.display = 'flex';
        fill.style.width = `${Math.round(score * 100)}%`;
        fill.style.background = score < 0.4 ? '#ef4444' : score < 0.7 ? '#f59e0b' : '#22c55e';
        value.textContent = `${Math.round(score * 100)}%`;
        label.textContent = score < 0.4 ? 'Too small' : score < 0.7 ? 'OK' : 'Good';
    }

    /**
     * Generate a nonogram from the selected SVG entry.
     * Runs through rasterizer → applies to grid → runs solver → shows difficulty badge.
     */
    async generateFromSVG() {
        const entry = SVG_LIBRARY.find(e => e.id === this._genState.selectedId);
        if (!entry) return;

        const svgBtn = document.getElementById('svgGenerateBtn');
        const hint = document.getElementById('genHint');
        if (svgBtn) { svgBtn.disabled = true; svgBtn.textContent = '⏳ Generating…'; }
        if (hint) hint.textContent = 'Rasterizing…';

        try {
            const { cols, rows } = this.project.getGridDimensions();
            const isColorMode = this._genState.renderMode === 'color' && this.project.palette?.length > 1;

            // Use inlineSvg directly (offline, e.g. pixel-art digits) or build Iconify CDN URL
            const source = entry.inlineSvg ||
                NonogramSVGRasterizer.iconifyUrl(entry.iconifyId, {
                    color: (!isColorMode && entry.colorMode === 'bw') ? '000000' : undefined,
                });

            const { grid, quality } = await NonogramSVGRasterizer.rasterize(source, cols, rows, {
                mode: isColorMode ? 'color' : 'binary',
                palette: isColorMode ? this.project.palette : [],
                threshold: 60,
            });

            // Apply to project
            this._applyGeneratedGrid(grid, cols);

            // Score difficulty via the solver
            const metrics = NonogramSolver.simulateDifficulty(
                this.project.rowClues,
                this.project.colClues,
                rows, cols
            );

            const targetDifficulty = this._genState.difficulty;
            const actualDifficulty = metrics.difficultyLabel;

            // Build feedback message
            const diffColors = { easy: '🟢', medium: '🟡', hard: '🟠', expert: '🔴' };
            const qualityLabel = quality.recommendation === 'good' ? '✅ Good' :
                quality.recommendation === 'acceptable' ? '⚠️ OK' : '❌ Small';

            let msg = `${diffColors[actualDifficulty] || '⚪'} ${actualDifficulty.charAt(0).toUpperCase() + actualDifficulty.slice(1)} • ${qualityLabel}`;
            if (targetDifficulty !== 'any' && targetDifficulty !== actualDifficulty) {
                msg += ` (target: ${targetDifficulty})`;
            }
            if (hint) hint.innerHTML = msg;

        } catch (err) {
            console.error('[generateFromSVG]', err);
            if (hint) hint.textContent = '⚠ Failed to load icon. Check internet connection.';
        } finally {
            if (svgBtn) {
                svgBtn.disabled = false;
                svgBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12l7 7 7-7"/></svg> Apply to Grid`;
            }
        }
    }

    updateDesignDropdown() { this._updateShapesDesignDropdown(); }
    generateDesign() { this._generateShape(); }
    generateRandom() { this._generateShape(); }



    _applyGeneratedGrid(grid, size) {
        // Apply to project grid
        const { cols, rows } = this.project.getGridDimensions();
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (r < grid.length && c < grid[0].length) {
                    this.project.gridData[r][c] = grid[r][c];
                } else {
                    this.project.gridData[r][c] = 0;
                }
            }
        }

        this.project.computeClues();
        this.saveState();
        this.updateUI();
        this.render();
    }

    // ── Duplicate Name Check ─────────────────────────────

    /**
     * Checks if a puzzle with the same name already exists in the same folder.
     * Returns true if the user wants to proceed (no duplicate found, or they confirmed).
     * @param {string} nameToCheck - The name to check against.
     * @param {string|null} excludeCollectionId - The current puzzle's own ID to exclude from the check.
     */
    async _checkDuplicateName(nameToCheck, excludeCollectionId = null) {
        if (!nameToCheck || !nameToCheck.trim()) return true;

        try {
            const allCollections = await storage.getAllCollections();
            const currentFolderId = this.project.folderId || null;

            // Find puzzles in the same folder with the same name (case-insensitive)
            const duplicates = allCollections.filter(c => {
                if (c.id === excludeCollectionId) return false; // Skip self
                const sameFolder = (c.folderId || null) === currentFolderId;
                const sameName = (c.name || '').trim().toLowerCase() === nameToCheck.trim().toLowerCase();
                return sameFolder && sameName;
            });

            if (duplicates.length === 0) return true; // No duplicate, proceed

            // Build a friendly folder label
            const folderName = currentFolderId
                ? (this.project.folderName || 'this folder')
                : 'Unsorted';

            return new Promise(resolve => {
                // Create styled modal instead of using browser confirm()
                const overlay = document.createElement('div');
                overlay.style.cssText = `
                    position: fixed; inset: 0; z-index: 9999;
                    background: rgba(0,0,0,0.65); backdrop-filter: blur(4px);
                    display: flex; align-items: center; justify-content: center;
                    font-family: inherit;
                `;

                const dialog = document.createElement('div');
                dialog.style.cssText = `
                    background: #1e1e2e; border: 1px solid #f59e0b;
                    border-radius: 12px; padding: 28px 32px;
                    max-width: 420px; width: 90%; box-shadow: 0 20px 60px rgba(0,0,0,0.5);
                    color: #e2e8f0; text-align: center;
                `;

                const dupName = duplicates[0].name;
                dialog.innerHTML = `
                    <div style="font-size: 2rem; margin-bottom: 12px;">⚠️</div>
                    <h3 style="margin: 0 0 10px; font-size: 1.1rem; color: #f59e0b;">Duplicate Name Detected</h3>
                    <p style="margin: 0 0 8px; font-size: 0.9rem; color: #94a3b8; line-height: 1.5;">
                        A puzzle named <strong style="color:#e2e8f0;">&quot;${dupName}&quot;</strong>
                        already exists in <strong style="color:#e2e8f0;">${folderName}</strong>.
                    </p>
                    <p style="margin: 0 0 20px; font-size: 0.85rem; color: #64748b;">
                        This could be a duplicate. Would you like to save anyway?
                    </p>
                    <div style="display: flex; gap: 10px; justify-content: center;">
                        <button id="dupCancelBtn" style="
                            padding: 8px 20px; border-radius: 8px; border: 1px solid #475569;
                            background: transparent; color: #94a3b8; cursor: pointer;
                            font-size: 0.9rem; font-family: inherit;
                        ">Cancel</button>
                        <button id="dupProceedBtn" style="
                            padding: 8px 20px; border-radius: 8px; border: none;
                            background: #f59e0b; color: #1e1e2e; cursor: pointer;
                            font-size: 0.9rem; font-weight: 600; font-family: inherit;
                        ">Save Anyway</button>
                    </div>
                `;

                overlay.appendChild(dialog);
                document.body.appendChild(overlay);

                const cleanup = () => overlay.remove();

                dialog.querySelector('#dupProceedBtn').addEventListener('click', () => {
                    cleanup();
                    resolve(true);
                });
                dialog.querySelector('#dupCancelBtn').addEventListener('click', () => {
                    cleanup();
                    resolve(false);
                });
                overlay.addEventListener('click', (e) => {
                    if (e.target === overlay) { cleanup(); resolve(false); }
                });
            });
        } catch (err) {
            console.warn('[NonogramEditor] Duplicate check failed (proceeding):', err);
            return true; // Fail-safe: don't block saves on error
        }
    }

    togglePalettePin() {
        if (!this.project) return;
        this.project.palettePinned = !this.project.palettePinned;
        console.log('Palette pinning toggled:', this.project.palettePinned);
        this.renderColorPalette();
        this.save(true);
    }

    renderColorPalette() {
        const container = document.getElementById('colorPalette');
        if (!container || !this.project) return;

        const isPinned = this.project.palettePinned || false;

        container.innerHTML = this.project.palette.map((color, index) => {
            if (!color || color.number === undefined || color.hex === undefined) return '';
            const isActive = index === this.project.currentColorIndex;
            const label = this.project.useLetters && color.number >= 10 && color.letter
                ? color.letter
                : color.number.toString();


            return `
                <div class="color-item ${isActive ? 'active' : ''}" data-index="${index}">
                    <div class="color-item-swatch" style="background-color: ${color.hex.trim()} !important; color-scheme: light;"></div>
                    <div class="color-item-info">
                        <div class="color-item-number">${label}</div>
                        <div class="color-item-details">
                            <span class="color-item-name">${color.name}</span>
                            <span class="color-item-code">${color.hex}</span>
                        </div>
                    </div>
                    <div class="color-item-actions">
                        <button class="color-item-action color-item-toggle" data-index="${index}" title="${color.isVisible === false ? 'Show' : 'Hide'} Color">
                            ${color.isVisible === false
                    ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>'
                    : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>'
                }
                        </button>
                        <button class="color-item-action color-item-merge" data-index="${index}" title="Merge pixels into another color...">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />
                            </svg>
                        </button>
                        <button class="color-item-action color-item-reroll" data-index="${index}" title="Re-roll Color">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
                            </svg>
                        </button>
                        ${index > 0 ? `
                        <button class="color-item-action color-item-delete" data-index="${index}" title="Delete Color">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <polyline points="3 6 5 6 21 6"></polyline>
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                            </svg>
                        </button>
                        ` : ''}
                    </div>
                </div>
            `;
        }).join('');

        container.querySelectorAll('.color-item').forEach(item => {
            item.addEventListener('click', (e) => {
                const index = parseInt(item.dataset.index);
                this.selectColor(index);
            });
        });

        container.querySelectorAll('.color-item-reroll').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.index);
                this.rerollColor(index);
            });
        });

        container.querySelectorAll('.color-item-toggle').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.index);
                this.project.toggleColorVisibility(index);
                this.renderColorPalette();
                if (this.renderer) this.renderer.render();
            });
        });

        container.querySelectorAll('.color-item-delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.index);
                if (this.gridInteraction) this.gridInteraction.saveState();
                this.project.deleteColor(index);
                this.renderColorPalette();
                this.project.isColorMode = this.project.palette && this.project.palette.length > 1;
                this.project.computeClues();
                if (this.renderer) this.renderer.render();
                this.save(true);
            });
        });

        container.querySelectorAll('.color-item-merge').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.index);
                this.showMergePicker(index, btn);
            });
        });

        const pinBtn = document.getElementById('pinPaletteBtn');
        if (pinBtn) {
            pinBtn.classList.toggle('active', isPinned);
            pinBtn.title = isPinned ? 'Palette Pinned: Patterns will use these colors' : 'Pin Palette: Lock current colors';
            pinBtn.style.color = '';
        }
    }

    showMergePicker(fromIndex, anchorBtn) {
        const picker = document.createElement('div');
        picker.className = 'merge-picker-overlay';

        const otherColors = this.project.palette.filter((_, i) => i !== fromIndex);

        if (otherColors.length === 0) {
            alert("No other colors to merge into.");
            return;
        }

        picker.innerHTML = `
            <div class="merge-picker-content">
                <div class="merge-picker-header">Merge ${this.project.palette[fromIndex].name} into:</div>
                <div class="merge-picker-grid">
                    ${otherColors.map(c => {
            const actualIndex = this.project.palette.findIndex(p => p.id === c.id);
            return `
                            <div class="merge-picker-item" data-target="${actualIndex}" title="${c.name}">
                                <div class="picker-swatch" style="background-color: ${c.hex}"></div>
                                <span>${c.number}</span>
                            </div>
                        `;
        }).join('')}
                </div>
                <button class="btn btn-ghost btn-xs btn-full" id="cancelMerge">Cancel</button>
            </div>
        `;

        document.body.appendChild(picker);

        const rect = anchorBtn.getBoundingClientRect();
        const content = picker.querySelector('.merge-picker-content');
        content.style.position = 'absolute';
        content.style.left = `${Math.max(10, rect.left - 200)}px`;
        content.style.top = `${Math.min(window.innerHeight - 300, rect.top)}px`;

        picker.querySelectorAll('.merge-picker-item').forEach(item => {
            item.addEventListener('click', () => {
                const targetIndex = parseInt(item.dataset.target);
                this.mergeColorInto(fromIndex, targetIndex);
                picker.remove();
            });
        });

        picker.querySelector('#cancelMerge').addEventListener('click', () => picker.remove());
        picker.addEventListener('click', (e) => {
            if (e.target === picker) picker.remove();
        });
    }

    mergeColorInto(fromIndex, toIndex) {
        if (fromIndex === toIndex) return;

        if (this.gridInteraction) this.gridInteraction.saveState();
        this.project.replaceColorUsage(fromIndex, toIndex);
        this.purgeUnusedColors();
        
        this.project.isColorMode = this.project.palette && this.project.palette.length > 1;
        this.project.computeClues();
        if (this.renderer) this.renderer.render();
        this.save(true);
    }

    rerollColor(index) {
        const currentHexes = this.project.palette.map(c => c.hex);
        const availableColors = MASTER_PALETTE.filter(c => !currentHexes.includes(c.hex));

        if (availableColors.length > 0) {
            if (this.gridInteraction) this.gridInteraction.saveState();
            const randomColor = availableColors[Math.floor(Math.random() * availableColors.length)];
            this.project.palette[index].hex = randomColor.hex;
            this.project.palette[index].name = randomColor.name;

            this.renderColorPalette();
            if (this.renderer) this.renderer.render();
            this.save(true);
        }
    }

    toggleMasterPalette(container) {
        if (container.style.display === 'none') {
            container.style.display = 'grid';

            if (container.children.length === 0) {
                const usedColorIndices = new Set();
                if (this.project?.gridData) {
                    for (let y = 0; y < this.project.gridData.length; y++) {
                        for (let x = 0; x < this.project.gridData[y].length; x++) {
                            const colorIndex = this.project.gridData[y][x];
                            if (colorIndex !== null && colorIndex !== undefined) {
                                usedColorIndices.add(colorIndex);
                            }
                        }
                    }
                }

                const usedHexes = new Set();
                usedColorIndices.forEach(index => {
                    if (this.project?.palette?.[index]) {
                        usedHexes.add(this.project.palette[index].hex);
                    }
                });

                MASTER_PALETTE.forEach(color => {
                    const swatch = document.createElement('div');
                    swatch.className = 'picker-swatch';
                    swatch.style.backgroundColor = color.hex;
                    swatch.title = color.name;

                    if (usedHexes.has(color.hex)) {
                        swatch.classList.add('selected');
                    }

                    swatch.addEventListener('click', () => {
                        if (this.gridInteraction) this.gridInteraction.saveState();
                        this.project.addColor(color);
                        this.project.isColorMode = true; // Activating color mode when adding colors
                        this.renderColorPalette();
                        this.selectColor(this.project.palette.length - 1);
                        if (this.renderer) this.renderer.render();
                        container.style.display = 'none';
                    });

                    container.appendChild(swatch);
                });
            }
        } else {
            container.style.display = 'none';
        }
    }

    purgeUnusedColors() {
        if (!this.project || !this.project.gridData) return;

        if (this.gridInteraction) this.gridInteraction.saveState();

        const usedIndices = new Set();
        const { width, height } = this.project.getGridDimensions();

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                let val = this.project.gridData[y][x];
                if (val === null || val === undefined) val = 0;
                usedIndices.add(val);
            }
        }

        const newPalette = [];
        const indexMap = new Map();

        let newIndex = 0;
        this.project.palette.forEach((color, oldIndex) => {
            if (usedIndices.has(oldIndex)) {
                const colorCopy = { ...color };
                colorCopy.number = newIndex;
                colorCopy.letter = newIndex <= 9 ? newIndex.toString() : String.fromCharCode(65 + (newIndex - 10));

                newPalette.push(colorCopy);
                indexMap.set(oldIndex, newIndex);
                newIndex++;
            }
        });

        if (newPalette.length === 0) {
            newPalette.push({ ...MASTER_PALETTE[0], number: 0, letter: '0', isVisible: true });
        }

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                let oldVal = this.project.gridData[y][x];
                if (oldVal === null || oldVal === undefined) oldVal = 0;

                if (indexMap.has(oldVal)) {
                    this.project.gridData[y][x] = indexMap.get(oldVal);
                } else {
                    this.project.gridData[y][x] = 0;
                }
            }
        }

        this.project.palette = newPalette;
        this.project.currentColorIndex = 0;

        this.renderColorPalette();
        
        this.project.isColorMode = this.project.palette && this.project.palette.length > 1;
        this.project.computeClues();
        if (this.renderer) this.renderer.render();
        
        this.updateCurrentColor();
        this.save(true);

        const btn = document.getElementById('purgePaletteBtn');
        if (btn) {
            const originalText = btn.innerHTML;
            btn.innerHTML = '✨ Cleaned!';
            btn.classList.add('success');
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.classList.remove('success');
            }, 1500);
        }
    }

    rerollPalette() {
        const count = this.project.palette.length;
        if (count < 1) return;

        const newPalette = [];
        let pool = [...MASTER_PALETTE];

        if (this.gridInteraction) this.gridInteraction.saveState();

        for (let i = 0; i < count; i++) {
            if (pool.length === 0) break;
            const randomIndex = Math.floor(Math.random() * pool.length);
            const color = pool.splice(randomIndex, 1)[0];

            newPalette.push({
                id: `color_${i} `,
                name: color.name,
                hex: color.hex,
                number: i + 1,
                letter: String.fromCharCode(65 + i)
            });
        }

        this.project.palette = newPalette;
        this.renderColorPalette();
        if (this.renderer) this.renderer.render();
        this.save(true);
    }

    getLuminance(hex) {
        if (!hex) return 0;
        const h = hex.replace('#', '');
        const bigint = parseInt(h, 16);
        const r = (bigint >> 16) & 255;
        const g = (bigint >> 8) & 255;
        const b = bigint & 255;
        return (0.2126 * r + 0.7152 * g + 0.0722 * b);
    }

    applyIslandColorize() {
        if (!this.project || !this.project.gridData) return;
        if (this.gridInteraction) this.gridInteraction.saveState();

        const regions = RecolorUtils.findConnectedRegions(this.project.gridData);
        if (regions.length === 0) return;

        let paletteIndices = this.project.palette.map((_, i) => i).filter(i => i > 0);

        if (paletteIndices.length < 5 || (regions.length > 5 && paletteIndices.length < regions.length / 2)) {
            const creativePool = [
                { hex: '#FF0055', name: 'Electric Rose' },
                { hex: '#00FF99', name: 'Neo-Mint' },
                { hex: '#5544FF', name: 'Cyber Blue' },
                { hex: '#FFCC00', name: 'Cyber Yellow' },
                { hex: '#FF8800', name: 'Plasma Orange' },
                { hex: '#AA22FF', name: 'Deep Violet' },
                { hex: '#00FFFF', name: 'Aqua Glow' },
                { hex: '#FF00FF', name: 'Neon Fuchsia' }
            ];

            let added = 0;
            for (const c of creativePool) {
                if (added >= 4) break;
                const exists = this.project.palette.some(p => p.hex.toLowerCase() === c.hex.toLowerCase());
                if (!exists) {
                    this.project.addColor(c);
                    added++;
                }
            }
            paletteIndices = this.project.palette.map((_, i) => i).filter(i => i > 0);
        }

        const shuffledIndices = [...paletteIndices].sort(() => Math.random() - 0.5);
        regions.sort((a, b) => b.area - a.area);

        const randomSeed = Math.floor(Math.random() * 100);

        regions.forEach((region, i) => {
            const colorIdx = shuffledIndices[(i + randomSeed) % shuffledIndices.length];
            region.pixels.forEach(p => {
                this.project.gridData[p.y][p.x] = colorIdx;
            });
        });

        this.renderColorPalette();
        
        this.project.isColorMode = this.project.palette && this.project.palette.length > 1;
        this.project.computeClues();
        if (this.renderer) this.renderer.render();
        
        this.save(true);

        const btn = document.getElementById('islandColorizeBtn');
        if (btn) {
            btn.style.color = '#7c3aed';
            btn.classList.add('pulse-animation');
            setTimeout(() => {
                btn.style.color = '';
                btn.classList.remove('pulse-animation');
            }, 800);
        }
    }

    smartColorize() {
        if (!this.project || !this.project.palette) return;
        if (this.gridInteraction) this.gridInteraction.saveState();

        const entries = this.project.palette
            .map((c, i) => ({ index: i, color: { ...c } }))
            .filter(e => e.index > 0);

        if (entries.length === 0) return;

        entries.sort((a, b) => this.getLuminance(a.color.hex) - this.getLuminance(b.color.hex));

        const availablePool = [...MASTER_PALETTE].filter(c => c.hex.toLowerCase() !== '#ffffff');
        const targetColors = [];

        for (let i = 0; i < entries.length; i++) {
            if (availablePool.length === 0) break;
            const idx = Math.floor(Math.random() * availablePool.length);
            targetColors.push(availablePool.splice(idx, 1)[0]);
        }

        targetColors.sort((a, b) => this.getLuminance(a.hex) - this.getLuminance(b.hex));

        entries.forEach((entry, i) => {
            if (i < targetColors.length) {
                const target = targetColors[i];
                this.project.palette[entry.index].hex = target.hex;
                this.project.palette[entry.index].name = target.name;
            }
        });

        this.renderColorPalette();
        if (this.renderer) this.renderer.render();
        this.save(true);

        const btn = document.getElementById('smartColorizeBtn');
        if (btn) {
            btn.style.color = '#4CBB17';
            setTimeout(() => btn.style.color = '', 1000);
        }
    }

    healPaletteNames() {
        if (!this.project || !this.project.palette) return;

        this.project.palette.forEach(color => {
            if (!color) return; // skip null/undefined slots
            if (!color.name || color.name.startsWith('color_')) {
                const match = MASTER_PALETTE.find(m => m.hex.toUpperCase() === color.hex?.toUpperCase());
                if (match) {
                    color.name = match.name;
                } else {
                    color.name = `Color ${color.number || ''} `;
                }
            }
        });
    }

    selectColor(index) {
        this.project.currentColorIndex = index;
        if (this.gridInteraction) {
            this.gridInteraction.setColor(index);
            this.setTool('paint');
        }
        this.renderColorPalette();
        this.updateCurrentColor();
    }

    updateCurrentColor() {
        const titleEl = document.getElementById('puzzleTitleInput');
        // We can re-use the status badge from pixel editor if available, but in nonogram editor we have the puzzle mode badge.
        // Doing minimal UI update for current color
    }

    // ── Folder Navigation ────────────────────────────────

    /** Update the nav bar UI to reflect this.navContext. Wires listeners once only. */
    setupFolderNav() {
        const bar = document.getElementById('folderNavBar');
        if (!bar) return;

        if (!this.navContext || !this.navContext.sortedIds?.length) {
            bar.classList.add('hidden');
            return;
        }

        const { sortedIds, currentIndex, folderName } = this.navContext;
        const total = sortedIds.length;

        bar.classList.remove('hidden');

        const label  = document.getElementById('folderNavLabel');
        const nameEl = document.getElementById('folderNavName');
        const prevBtn = document.getElementById('folderNavPrev');
        const nextBtn = document.getElementById('folderNavNext');
        const exitBtn = document.getElementById('folderNavExit');

        // Update display text and button state (every call)
        if (label)  label.textContent  = `${currentIndex + 1} of ${total}`;
        if (nameEl) nameEl.textContent = folderName || '';
        if (prevBtn) prevBtn.disabled  = currentIndex <= 0;
        if (nextBtn) nextBtn.disabled  = currentIndex >= total - 1;

        // Wire listeners exactly ONCE — they always read this.navContext at call-time
        if (!this._navListenersAttached) {
            this._navListenersAttached = true;

            prevBtn?.addEventListener('click', () => {
                if (!this.navContext) return;
                this.navigateTo(-1);
            });

            nextBtn?.addEventListener('click', () => {
                if (!this.navContext) return;
                this.navigateTo(1);
            });

            exitBtn?.addEventListener('click', async () => {
                this.navContext = null;
                bar.classList.add('hidden');
                try {
                    const ws = await storage.getOrCreateWorkspace();
                    if (ws) { delete ws.navFolderContext; await storage.saveWorkspace(ws); }
                } catch (_) {}
            });

            // Arrow key nav — only when no input has focus
            this._navKeyListener = (e) => {
                if (!this.navContext) return;
                const tag = document.activeElement?.tagName;
                if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
                if (e.key === 'ArrowRight') { e.preventDefault(); this.navigateTo(1); }
                else if (e.key === 'ArrowLeft') { e.preventDefault(); this.navigateTo(-1); }
            };
            document.addEventListener('keydown', this._navKeyListener);
        }
    }

    async navigateTo(delta) {
        if (!this.navContext || this.isSaving) return;
        const { sortedIds, currentIndex } = this.navContext;
        const newIndex = currentIndex + delta;
        if (newIndex < 0 || newIndex >= sortedIds.length) return;

        // Update navContext immediately — before any async work that could interfere
        const newNavContext = { ...this.navContext, currentIndex: newIndex };
        this.navContext = newNavContext;

        console.log(`[Nav] navigateTo: ${currentIndex} → ${newIndex}`);

        // Fire save concurrently — don't await it so it can't race with navContext
        this.save(true).catch(err => console.warn('[Nav] background save failed:', err));

        const targetId = sortedIds[newIndex];
        try {
            const collection = await storage.getCollection(targetId);
            if (!collection) { console.warn('[Nav] Collection not found:', targetId); return; }

            const activeWorkspaceId = storage.getActiveWorkspaceId();

            // Build new workspace record for the target puzzle (mirrors loadFromCollection)
            const newWsData = {
                id: activeWorkspaceId,
                collectionId: collection.id,
                folderId: collection.folderId,
                type: 'nonogram',
                workspaceName: this.project.workspaceName || 'Untitled Workspace',
                name: collection.name,
                gridSize: collection.gridSize || '15x15',
                bookSize: collection.bookSize || '8.5x11',
                gridData: JSON.parse(JSON.stringify(collection.gridData)),
                rowClues: collection.rowClues || [],
                colClues: collection.colClues || [],
                difficulty: collection.difficulty || 'medium',
                title: collection.title || '',
                validationState: collection.validationState || 'empty',
                isColorMode: collection.isColorMode || false,
                palette: collection.palette ? JSON.parse(JSON.stringify(collection.palette)) : null,
                rowColorClues: collection.rowColorClues ? JSON.parse(JSON.stringify(collection.rowColorClues)) : [],
                colColorClues: collection.colColorClues ? JSON.parse(JSON.stringify(collection.colColorClues)) : [],
                updatedAt: collection.updatedAt || new Date().toISOString(),
                navFolderContext: newNavContext
            };
            // Persist the new workspace state (fire-and-forget)
            storage.saveWorkspace(newWsData).catch(err => console.warn('[Nav] workspace persist failed:', err));

            // Build the new project directly from collection data (no loadProject round-trip)
            this.project = new NonogramProject(newWsData);
            this.project.workspaceId = activeWorkspaceId;

            // Sync title input
            const puzzleTitle = document.getElementById('puzzleTitleInput');
            if (puzzleTitle) puzzleTitle.value = this.project.name || '';

            const bookSizeSelect = document.getElementById('bookSizeSelect');
            if (bookSizeSelect) bookSizeSelect.value = this.project.bookSize || '8.5x11';

            // Re-init canvas and grid interaction for new puzzle
            this.setupCanvas();
            this.healPaletteNames?.();
            this.renderColorPalette();
            this.updateUI();

            console.log(`[Nav] before setupFolderNav, this.navContext.currentIndex =`, this.navContext?.currentIndex);
            this.setupFolderNav();
            console.log(`[Nav] after setupFolderNav, label =`, document.getElementById('folderNavLabel')?.textContent);

            this.render();

            console.log(`[Nav] ✓ Moved to puzzle ${newIndex + 1}/${sortedIds.length}: "${collection.name}"`);
        } catch (err) {
            console.error('[Nav] navigateTo failed:', err);
        }
    }

    // ── Save ────────────────────────────────────────────


    async save(silent = false) {
        if (this.isSaving) return;

        // Duplicate name check — only on first-time save (no collectionId yet) and non-silent
        if (!silent && !this.project.collectionId) {
            const proceed = await this._checkDuplicateName(this.project.name, null);
            if (!proceed) return;
        }

        this.isSaving = true;

        const saveBtn = document.getElementById('saveBtn');
        const origText = saveBtn?.innerHTML;
        if (!silent && saveBtn) saveBtn.disabled = true;

        try {
            this.project.computeClues();
            this.project.updatedAt = new Date().toISOString();

            const origSaveText = saveBtn ? saveBtn.innerHTML : '';
            if (saveBtn) saveBtn.innerHTML = '<span class="result-icon">⏳</span> Saving...';

            const activeWorkspaceId = storage.getActiveWorkspaceId();
            // Update active workspace to point to this design
            // Update active workspace — preserve navFolderContext if navigating
            const workspaceData = this.project.toJSON();
            workspaceData.id = activeWorkspaceId;
            workspaceData.folderId = this.project.folderId;
            if (this.navContext) workspaceData.navFolderContext = this.navContext;

            await storage.saveWorkspace(workspaceData);

            // Save to collections store (for dashboard)
            let colId = this.project.collectionId;
            if (!colId) {
                colId = `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                this.project.collectionId = colId;
                workspaceData.collectionId = colId;
                workspaceData.folderId = this.project.folderId;
                if (this.navContext) workspaceData.navFolderContext = this.navContext;
                await storage.saveWorkspace(workspaceData);
            }

            // Save the thumbnail to the collection store
            const collectionData = {
                ...this.project.toJSON(),
                id: colId,
                folderId: this.project.folderId,
                thumbnail: this.generateThumbnail()
            };
            await storage.saveCollection(collectionData);

            // Flash save button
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
            console.error('[NonogramEditor] Save failed:', error);
            alert('Failed to save. See console for details.');
            if (saveBtn) saveBtn.disabled = false;
        } finally {
            this.isSaving = false;
            // Always re-enable for safety
            if (saveBtn) saveBtn.disabled = false;
        }
    }

    async saveAsNew() {
        if (this.isSaving) return;

        // Determine the name that will be saved — for clones, it will have "(Copy)" suffix
        const isClone = !!this.project.collectionId;
        const nameForCheck = isClone
            ? `${this.project.name.replace(/\s*\(Copy\)[\d\s]*/g, '')} (Copy)`
            : (this.project.name || 'Untitled Nonogram');

        // Duplicate name check — exclude the current puzzle if it's a clone
        const proceed = await this._checkDuplicateName(nameForCheck, this.project.collectionId);
        if (!proceed) return;

        this.isSaving = true;

        const saveAsNewBtn = document.getElementById('saveAsNewBtn');
        if (saveAsNewBtn) saveAsNewBtn.disabled = true;

        try {
            this.project.computeClues();
            this.project.updatedAt = new Date().toISOString();

            const origSaveAsNewText = saveAsNewBtn ? saveAsNewBtn.innerHTML : '';
            if (saveAsNewBtn) saveAsNewBtn.innerHTML = '<span class="result-icon">⏳</span> Saving...';

            const activeWorkspaceId = storage.getActiveWorkspaceId();

            // Generate completely new IDs for the clone
            const newCollectionId = `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            this.project.collectionId = newCollectionId;
            this.project.id = `nono_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

            if (isClone) {
                // Strip existing "(Copy)" sequences to prevent infinite chaining
                const baseName = this.project.name.replace(/\s*\(Copy\)[\d\s]*/g, '');
                this.project.name = `${baseName} (Copy) ${Date.now().toString().slice(-4)}`;
            } else {
                // For fresh imports or brand new projects, use the name as-is
                // Ensure it's not empty
                this.project.name = this.project.name || 'Untitled Nonogram';
            }

            // Update UI input to reflect the new name so standard save stays in sync
            const puzzleTitleInput = document.getElementById('puzzleTitleInput');
            if (puzzleTitleInput) puzzleTitleInput.value = this.project.name;

            // Update active workspace to point to this new design
            const workspaceData = this.project.toJSON();
            workspaceData.id = activeWorkspaceId;
            workspaceData.collectionId = newCollectionId;
            workspaceData.folderId = this.project.folderId; // Keep folder during clone

            await storage.saveWorkspace(workspaceData);

            // Save the clone to the collection store
            const collectionData = {
                ...this.project.toJSON(),
                id: newCollectionId,
                folderId: this.project.folderId, // Keep folder during clone
                thumbnail: this.generateThumbnail()
            };
            await storage.saveCollection(collectionData);

            if (saveAsNewBtn) {
                saveAsNewBtn.innerHTML = '<span style="color:var(--color-success)">✓ Saved New</span>';
                setTimeout(() => {
                    saveAsNewBtn.innerHTML = origSaveAsNewText;
                    saveAsNewBtn.disabled = false;
                }, 1500);
            }
        } catch (error) {
            console.error('[NonogramEditor] Save As New failed:', error);
            alert('Failed to save. See console for details.');
            if (saveAsNewBtn) saveAsNewBtn.disabled = false;
        } finally {
            this.isSaving = false;
            if (saveAsNewBtn) saveAsNewBtn.disabled = false;
        }
    }

    /**
     * Generate a small thumbnail for the dashboard
     * Uses the renderer to include the clues and precise grid lines
     */
    generateThumbnail() {
        try {
            if (this.renderer) {
                const canvas = this.renderer.renderThumbnail();
                return canvas.toDataURL('image/png');
            }
            return null;
        } catch (e) {
            console.error('[NonogramEditor] Thumb generation error:', e);
            return null;
        }
    }

    // ── UI updates ──────────────────────────────────────

    updateUI() {
        const { cols, rows } = this.project.getGridDimensions();
        const filled = this.project.getFilledCount();

        const filledEl = document.getElementById('filledCount');
        if (filledEl) filledEl.textContent = filled;

        const gridSizeInfo = document.getElementById('gridSizeInfo');
        if (gridSizeInfo) gridSizeInfo.textContent = `${cols}×${rows}`;

        const clueStackEl = document.getElementById('clueStackInfo');
        if (clueStackEl) {
            const rowsClues = this.project.isColorMode ? (this.project.rowColorClues || []) : (this.project.rowClues || []);
            const colsClues = this.project.isColorMode ? (this.project.colColorClues || []) : (this.project.colClues || []);

            const getRealClueCount = (line) => {
                if (!line || line.length === 0) return 0;
                if (line.length === 1) {
                    const first = line[0];
                    if (first === 0 || (first && first.count === 0)) return 0;
                }
                return line.length;
            };

            const maxRowClues = rowsClues.reduce((max, r) => Math.max(max, getRealClueCount(r)), 0);
            const maxColClues = colsClues.reduce((max, c) => Math.max(max, getRealClueCount(c)), 0);
            clueStackEl.textContent = `${maxRowClues} × ${maxColClues}`;
            clueStackEl.title = `Max Row Clue Width: ${maxRowClues}, Max Column Clue Height: ${maxColClues}`;
        }

        // Sync custom grid inputs
        const widthInput = document.getElementById('gridWidthInput');
        const heightInput = document.getElementById('gridHeightInput');
        if (widthInput && widthInput.value != cols) widthInput.value = cols;
        if (heightInput && heightInput.value != rows) heightInput.value = rows;

        // Restore persisted validation state into the info panel + result box
        this.restoreValidationUI();
    }

    /** Repopulate info panel and validation result box from saved project.validationState */
    restoreValidationUI() {
        const state = this.project?.validationState;
        const difficulty = this.project?.difficulty;

        // Always update the info panel fields from saved data
        const diffEl = document.getElementById('difficultyInfo');
        const solvEl = document.getElementById('solvableInfo');
        if (diffEl) diffEl.textContent = difficulty && difficulty !== 'medium' ? difficulty : '—';

        const stateMap = {
            unique:      { solvable: '✅ Unique', icon: '✅', title: 'Unique solution', cls: 'success' },
            timeout:     { solvable: '⏳ Likely unique', icon: '⏳', title: 'Potentially Unique', cls: 'warning' },
            multiple:    { solvable: '⚠️ Multiple', icon: '⚠️', title: 'Multiple solutions', cls: 'warning' },
            invalid:     { solvable: '❌ No', icon: '❌', title: 'Not solvable', cls: 'error' },
            unvalidated: { solvable: '✏️ Edited', icon: '✏️', title: 'Edited since last validation', cls: 'warning' },
        };

        const meta = stateMap[state];
        if (solvEl) solvEl.textContent = meta ? meta.solvable : '—';

        // Restore the result panel if there's something meaningful to show
        const resultEl = document.getElementById('validationResult');
        if (!resultEl) return;

        if (!meta || state === 'empty') {
            resultEl.style.display = 'none';
            return;
        }

        // Show as "stale" — subdued opacity and a note that it's from a prior session
        resultEl.className = `validation-result ${meta.cls} validation-stale`;
        resultEl.style.display = 'block';
        const staleNote = state === 'unvalidated'
            ? 'Grid was edited — re-validate to confirm.'
            : 'From previous session — re-validate to confirm.';
        resultEl.innerHTML = `
            <span class="result-icon">${meta.icon}</span>
            <strong>${meta.title}</strong>
            <span class="result-detail">${staleNote}</span>
            ${difficulty && state !== 'unvalidated' ? `<span class="result-detail">Difficulty: ${difficulty}</span>` : ''}
        `;
    }


    updateZoomDisplay() {
        const el = document.getElementById('zoomLevel');
        if (el) el.textContent = `${Math.round(this.renderer.zoom * 100)}%`;
    }

    render() {
        if (this.renderer) {
            this.renderer.render();
        }
    }

    saveState() {
        // Any edit invalidates the puzzle's validated status
        if (this.project.validationState && this.project.validationState !== 'empty' && this.project.validationState !== 'unvalidated') {
            this.project.validationState = 'unvalidated';

            // Clear validation UI panel if it's currently showing success
            const resultEl = document.getElementById('validationResult');
            if (resultEl && resultEl.style.display === 'block') {
                resultEl.style.display = 'none';
            }
        }

        if (this.gridInteraction) {
            this.gridInteraction.saveState();
        }
    }
}

// ── Bootstrap ──────────────────────────────────────────
new NonogramEditor();

// Export class for dynamic import (e.g. batch importer in main.js)
export { NonogramEditor };
