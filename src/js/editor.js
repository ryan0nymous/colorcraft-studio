import { Project } from './models/Project.js';
import { storage } from './storage/ProjectStorage.js';
import { PixelGrid } from './grid/PixelGrid.js';
import { GridInteraction } from './grid/GridInteraction.js';
import { Exporter } from './export/Exporter.js';
import { PatternGenerator } from './generators/PatternGenerator.js';
import { ImageProcessor } from './image/ImageProcessor.js';
import { MASTER_PALETTE } from './constants/Colors.js';
import { RecolorUtils } from './utils/RecolorUtils.js';

class Editor {
    constructor() {
        this.project = null;
        this.pixelGrid = null;
        this.gridInteraction = null;
        this.exporter = null;
        this.isSaving = false;
        this.imageProcessor = new ImageProcessor();
        this.lastImportedFile = null;
        this.baseStateBeforeImport = null;
        this.importDebounceTimer = null;

        // Initialize editor
        this.init();
    }

    async init() {
        // No longer need project ID - always load workspace
        await storage.init();
        const workspaceData = await storage.getOrCreateWorkspace();

        if (!workspaceData) {
            alert('Failed to load workspace');
            window.location.href = './';
            return;
        }

        const type = workspaceData.workspaceType || workspaceData.type || 'pixel';
        if (type === 'nonogram') {
            window.location.replace('nonogram-editor.html');
            return;
        } else if (type === 'pixelreveal') {
            window.location.replace('pixel-reveal-editor.html');
            return;
        } else if (type === 'vector') {
            window.location.replace('vector-editor.html');
            return;
        }

        this.project = Project.fromJSON(workspaceData);
        this.project.workspaceId = workspaceData.id || storage.getActiveWorkspaceId();
        this.project.healData();
        this.normalizeGridData(); // Ensure consistent 0s instead of nulls/strings
        this.healPaletteNames();

        if (this.project.gridSize === '37x52') {
            this.project.gridSize = '37x53';
        }

        const canvas = document.getElementById('pixelCanvas');
        this.pixelGrid = new PixelGrid(canvas, this.project);
        this.gridInteraction = new GridInteraction(canvas, this.pixelGrid, this.project);
        this.exporter = new Exporter(this.project, this.pixelGrid);
        this.patternGenerator = new PatternGenerator(this.project);

        this.pixelGrid.onZoomChange = () => this.updateZoomDisplay();

        this.setupUI();
        this.setupEventListeners();
        this.setupKeyboardShortcuts();
        this.setupNewUIBehaviors();

        this.pixelGrid.render();
        this.selectColor(this.project.currentColorIndex);
        this.zoomToFit();
    }

    setupUI() {
        // Populate workspace name in header
        const workspaceTitleInput = document.getElementById('workspaceTitleInput');
        if (workspaceTitleInput) {
            const activeId = storage.getActiveWorkspaceId();
            storage.getWorkspace(activeId).then(workspace => {
                if (workspace) workspaceTitleInput.value = workspace.workspaceName || workspace.name || 'New Workspace';
            });

            workspaceTitleInput.addEventListener('change', async (e) => {
                const newName = e.target.value.trim();
                if (!newName) return;
                const activeId = storage.getActiveWorkspaceId();
                await storage.renameWorkspace(activeId, newName);
                if (this.project) this.project.workspaceName = newName;
                console.log(`[Editor] Renamed workspace to: ${newName}`);
            });
        }

        // Project Title (Puzzle Title) in Sidebar
        const puzzleTitleInput = document.getElementById('puzzleTitleInput');
        if (puzzleTitleInput) {
            puzzleTitleInput.value = this.project.name || '';
            puzzleTitleInput.addEventListener('input', (e) => {
                this.project.name = e.target.value;
            });
        }

        const bookSizeSelect = document.getElementById('bookSizeSelect');
        if (bookSizeSelect) {
            bookSizeSelect.value = this.project.bookSize;
            this.updateGridSizeOptions();
        }

        const gridSizeSelect = document.getElementById('gridSizeSelect');
        if (gridSizeSelect) gridSizeSelect.value = this.project.gridSize;

        // Initialize numeric grid size inputs
        const widthInput = document.getElementById('gridWidthInput');
        const heightInput = document.getElementById('gridHeightInput');
        if (widthInput && heightInput) {
            const [w, h] = this.project.gridSize.split('x');
            widthInput.value = w;
            heightInput.value = h;
        }

        const shapeSelect = document.getElementById('shapeSelect');
        if (shapeSelect) shapeSelect.value = this.project.shape;

        const strokeWidth = document.getElementById('strokeWidth');
        const strokeWidthValue = document.getElementById('strokeWidthValue');
        if (strokeWidth) {
            strokeWidth.value = this.project.strokeWidth;
            if (strokeWidthValue) strokeWidthValue.textContent = this.project.strokeWidth;
        }

        const showColorsToggle = document.getElementById('showColorsToggle');
        if (showColorsToggle) showColorsToggle.checked = this.project.showColors;

        const showNumbersToggle = document.getElementById('showNumbersToggle');
        if (showNumbersToggle) showNumbersToggle.checked = this.project.showNumbers;

        const grayscaleToggle = document.getElementById('grayscaleToggle');
        if (grayscaleToggle) grayscaleToggle.checked = this.project.grayscaleMode || false;

        const useLettersToggle = document.getElementById('useLettersToggle');
        if (useLettersToggle) useLettersToggle.checked = this.project.useLetters || false;

        const binderGutter = document.getElementById('binderGutter');
        if (binderGutter) binderGutter.checked = this.project.binderGutter;

        const whitePageToggle = document.getElementById('whitePageToggle');
        if (whitePageToggle) whitePageToggle.checked = this.project.whitePageBackground || false;

        // Live Source Re-hydration
        const ditherSelect = document.getElementById('ditherMode');
        if (ditherSelect && this.project.ditherMode) {
            ditherSelect.value = this.project.ditherMode;
        }

        const claritySlider = document.getElementById('clarityThreshold');
        if (claritySlider && this.project.clarity !== undefined) {
            claritySlider.value = this.project.clarity;
            const label = document.getElementById('clarityValue');
            if (label) label.textContent = this.project.clarity === 0 ? 'Off' : this.project.clarity;
        }

        // NEW: Initial Grid State automation
        const gridToggle = document.getElementById('gridToggle');
        if (gridToggle) {
            if (this.project.shape === 'circle') {
                this.pixelGrid.showGrid = false;
                gridToggle.checked = false;
            } else {
                this.pixelGrid.showGrid = true;
                gridToggle.checked = true;
            }
        }

        this.updateZoomDisplay();
    }

    zoomToFit() {
        const wrapper = document.getElementById('canvasWrapper');
        const wrapperWidth = wrapper.clientWidth;
        const wrapperHeight = wrapper.clientHeight;

        // Use CSS dimensions, not physical pixels
        const canvasWidth = this.pixelGrid.canvas.offsetWidth;
        const canvasHeight = this.pixelGrid.canvas.offsetHeight;

        const zoomX = wrapperWidth / canvasWidth;
        const zoomY = wrapperHeight / canvasHeight;
        const zoom = Math.min(zoomX, zoomY) * 0.95;

        this.pixelGrid.setZoom(zoom);
        this.updateZoomDisplay();
    }

    zoomIn() {
        this.pixelGrid.zoomIn();
        this.updateZoomDisplay();
    }

    zoomOut() {
        this.pixelGrid.zoomOut();
        this.updateZoomDisplay();
    }

    updateZoomDisplay() {
        const zoomPercent = Math.round(this.pixelGrid.zoom * 100);
        document.getElementById('zoomLevel').textContent = `${zoomPercent}%`;
    }

    setupEventListeners() {
        console.log('[Editor] Setting up event listeners...');

        // CRITICAL: Attach Nonogram Import Listeners FIRST for maximum robustness
        this.setupNonogramImportListeners();

        document.querySelectorAll('.tool-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const tool = btn.dataset.tool;
                this.setTool(tool);
            });
        });

        document.getElementById('undoBtn')?.addEventListener('click', () => this.undo());
        document.getElementById('redoBtn')?.addEventListener('click', () => this.redo());
        document.getElementById('saveBtn')?.addEventListener('click', () => this.save());
        document.getElementById('saveAsNewBtn')?.addEventListener('click', () => this.saveAsNew());

        const rerollAllBtn = document.getElementById('rerollAllBtn');
        if (rerollAllBtn) {
            rerollAllBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.rerollPalette();
            });
        }

        document.getElementById('exportBtn')?.addEventListener('click', () => this.showExportMenu());
        document.getElementById('zoomInBtn')?.addEventListener('click', () => this.zoomIn());
        document.getElementById('zoomOutBtn')?.addEventListener('click', () => this.zoomOut());

        const pinPaletteBtn = document.getElementById('pinPaletteBtn');
        if (pinPaletteBtn) {
            pinPaletteBtn.addEventListener('click', () => this.togglePalettePin());
        }
        document.getElementById('gridToggle')?.addEventListener('change', (e) => {
            this.pixelGrid.showGrid = e.target.checked;
            this.pixelGrid.render();
        });

        document.getElementById('showColorsToggle')?.addEventListener('change', (e) => {
            this.project.showColors = e.target.checked;
            this.pixelGrid.showColors = e.target.checked;
            this.pixelGrid.render();
        });

        document.getElementById('showNumbersToggle')?.addEventListener('change', (e) => {
            this.project.showNumbers = e.target.checked;
            this.pixelGrid.showNumbers = e.target.checked;
            this.pixelGrid.render();
        });

        document.getElementById('grayscaleToggle')?.addEventListener('change', (e) => {
            this.project.grayscaleMode = e.target.checked;
            this.pixelGrid.grayscaleMode = e.target.checked;
            this.pixelGrid.syncGrayscaleFilter();
            this.pixelGrid.render();
            this.save(true);
        });

        document.getElementById('useLettersToggle')?.addEventListener('change', (e) => {
            this.project.useLetters = e.target.checked;
            this.pixelGrid.render();
            this.renderColorPalette();
            this.save(true);
        });

        document.getElementById('binderGutter')?.addEventListener('change', (e) => {
            this.project.binderGutter = e.target.checked;
            this.pixelGrid.setupCanvas();
            this.pixelGrid.render();
            this.save(true);
        });

        document.getElementById('whitePageToggle')?.addEventListener('change', (e) => {
            this.project.whitePageBackground = e.target.checked;
            this.save(true);
        });


        const claritySlider = document.getElementById('clarityThreshold');
        if (claritySlider) {
            claritySlider.addEventListener('input', (e) => {
                const val = parseInt(e.target.value);
                this.project.clarity = val; // Persist to project
                const label = document.getElementById('clarityValue');
                if (label) {
                    label.textContent = val === 0 ? 'Off' : val;
                }

                // REAL-TIME PREVIEW
                const source = this.lastImportedFile || this.project.sourceImage;
                if (source) {
                    if (this.importDebounceTimer) clearTimeout(this.importDebounceTimer);
                    this.importDebounceTimer = setTimeout(() => {
                        this.handleImageUpload(source, true);
                    }, 150);
                }
            });
            claritySlider.addEventListener('change', () => this.save(true));
        }

        const ditherSelect = document.getElementById('ditherMode');
        if (ditherSelect) {
            ditherSelect.addEventListener('change', (e) => {
                const mode = e.target.value;
                this.project.ditherMode = mode; // Persist to project
                const source = this.lastImportedFile || this.project.sourceImage;
                if (source) {
                    this.handleImageUpload(source, true);
                }
                this.save(true);
            });
        }

        const genBtn = document.getElementById('generatePatternBtn');
        if (genBtn) {
            genBtn.addEventListener('click', (e) => {
                console.log('Generate Button Clicked');
                try {
                    genBtn.textContent = 'Generating...';
                    const type = document.getElementById('patternType').value;
                    this.generatePattern(type);
                    setTimeout(() => genBtn.textContent = 'Generate Pattern', 500);
                } catch (e) {
                    console.error('Click Handler Error:', e);
                    alert('Error: ' + e.message);
                    genBtn.textContent = 'Error!';
                }
            });
        } else {
            console.error('CRITICAL: Generate Button NOT found!');
        }

        document.getElementById('saveToCollectionBtn')?.addEventListener('click', () => {
            this.saveToCollection();
        });

        document.getElementById('bookSizeSelect')?.addEventListener('change', (e) => {
            this.project.bookSize = e.target.value;
            this.updateGridSizeOptions();
            this.pixelGrid.setupCanvas();
            this.pixelGrid.render();
        });

        document.getElementById('gridSizeSelect')?.addEventListener('change', (e) => {
            this.changeGridSize(e.target.value);
        });

        document.getElementById('shapeSelect')?.addEventListener('change', (e) => {
            const shape = e.target.value;
            this.project.shape = shape;

            // Automation: Turn grid OFF for circles, ON for others
            const gridToggle = document.getElementById('gridToggle');
            if (shape === 'circle') {
                this.pixelGrid.showGrid = false;
                if (gridToggle) gridToggle.checked = false;
            } else if (shape === 'square') {
                this.pixelGrid.showGrid = true;
                if (gridToggle) gridToggle.checked = true;
            }

            this.pixelGrid.setupCanvas();
            this.pixelGrid.render();
            this.save(true);
        });

        const strokeWidth = document.getElementById('strokeWidth');
        if (strokeWidth) {
            strokeWidth.addEventListener('input', (e) => {
                this.project.strokeWidth = parseFloat(e.target.value);
                const label = document.getElementById('strokeWidthValue');
                if (label) label.textContent = e.target.value;
                this.pixelGrid.render();
            });

            strokeWidth.addEventListener('change', () => {
                this.save(true);
            });
        }

        document.getElementById('shapeToolType')?.addEventListener('change', (e) => {
            if (this.gridInteraction) {
                this.gridInteraction.setShapeType(e.target.value);
            }
        });

        document.getElementById('clearGridBtn')?.addEventListener('click', () => {
            // Save state before clearing
            if (this.gridInteraction) {
                this.gridInteraction.saveState();
            }

            // 1. Clear Grid
            this.project.gridData = this.project.createEmptyGrid();

            // 2. Clear Selection
            if (this.gridInteraction && this.gridInteraction.selectionManager) {
                this.gridInteraction.selectionManager.reset();
            }

            // 3. Clear Palette (New)
            const firstColor = MASTER_PALETTE[0];
            this.project.palette = [{
                id: `color_${Date.now()}`,
                name: firstColor.name,
                hex: firstColor.hex,
                number: 0,
                letter: 'X',
                isVisible: true
            }];
            this.project.currentColorIndex = 0;

            // FIX: Unpin palette when clearing
            this.project.palettePinned = false;

            // 4. Clear Live Source (New)
            this.project.sourceImage = null;
            this.project.clarity = 5;
            this.project.ditherMode = 'none';
            this.lastImportedFile = null;

            // Update UI to match reset state
            document.getElementById('ditherMode').value = 'none';
            document.getElementById('clarityThreshold').value = 5;
            const clarityVal = document.getElementById('clarityValue');
            if (clarityVal) clarityVal.textContent = '5';

            const pinBtn = document.getElementById('pinPaletteBtn');
            if (pinBtn) {
                pinBtn.classList.remove('active');
                pinBtn.title = 'Pin Palette: Lock current colors';
            }

            // 4. Update UI
            this.pixelGrid.render();
            this.renderColorPalette();
            this.selectColor(0);
            this.save(true);
        });

        document.getElementById('flipHorizontalBtn')?.addEventListener('click', () => {
            console.log('Main: Flip Horizontal');
            this.gridInteraction?.flipHorizontal();
        });

        document.getElementById('flipVerticalBtn')?.addEventListener('click', () => {
            console.log('Main: Flip Vertical');
            this.gridInteraction?.flipVertical();
        });

        document.getElementById('rotateBtn')?.addEventListener('click', () => {
            if (this.gridInteraction) this.gridInteraction.rotate90();
        });

        document.getElementById('resampleSelectionBtn')?.addEventListener('click', () => {
            this.resampleSelection();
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

        const uploadArea = document.getElementById('uploadArea');
        const imageUpload = document.getElementById('imageUpload');

        if (uploadArea && imageUpload) {
            const browseBtn = document.getElementById('browseBtn');

            // Revert click handler: Clicking the area NO LONGER opens file explorer
            // This allows browsing via link and pasting via global listener
            uploadArea.addEventListener('click', (e) => {
                if (e.target === browseBtn) return;
                console.log('Upload Area Clicked (Ready for Paste)');
            });

            browseBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                imageUpload.click();
            });
            imageUpload.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    this.handleImageUpload(file);
                    e.target.value = ''; // Reset input
                }
            });

        }

        // --- GLOBAL CLIPBOARD PASTE LISTENER ---
        // Listens anywhere in the window unless in a text input field
        window.addEventListener('paste', (e) => {
            const target = e.target;
            if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
                return;
            }

            console.log('[Editor] Paste event detected');

            const items = e.clipboardData.items;
            const files = e.clipboardData.files;

            console.log('[Editor] Clipboard items:', items ? items.length : 0);
            console.log('[Editor] Clipboard files:', files ? files.length : 0);

            // 1. Try System Image Paste first (e.g. Copy Image from browser)
            if (items && items.length > 0) {
                for (let i = 0; i < items.length; i++) {
                    console.log(`[Editor] Item ${i} type: ${items[i].type}`);
                    if (items[i].type.indexOf('image/') !== -1) {
                        e.preventDefault();
                        const file = items[i].getAsFile();
                        if (file) {
                            console.log('[Editor] Found system image, starting import...');
                            this.handleImageUpload(file);
                        }
                        return;
                    }
                }
            }

            // 2. Fallback to Files (e.g. Copy file in OS)
            if (files && files.length > 0) {
                for (let i = 0; i < files.length; i++) {
                    console.log(`[Editor] File ${i} type: ${files[i].type}`);
                    if (files[i].type.indexOf('image/') !== -1) {
                        e.preventDefault();
                        console.log('[Editor] Found file image, starting import...');
                        this.handleImageUpload(files[i]);
                        return;
                    }
                }
            }

            // 3. Last Resort: Internal Pixel Paste (Fallback for Selection Manager)
            console.log('[Editor] No image found in system clipboard, checking internal pixel clipboard...');
            if (this.gridInteraction && this.gridInteraction.selectionManager) {
                this.gridInteraction.selectionManager.paste();
            } else {
                console.warn('[Editor] Unable to perform internal paste: selectionManager not found.');
            }
        });

        // --- GLOBAL DRAG & DROP LISTENERS ---
        window.addEventListener('dragover', (e) => {
            e.preventDefault();
            const uploadArea = document.getElementById('uploadArea');
            if (uploadArea) uploadArea.classList.add('drag-over');
        });

        window.addEventListener('dragleave', (e) => {
            const uploadArea = document.getElementById('uploadArea');
            if (uploadArea && !uploadArea.contains(e.relatedTarget)) {
                uploadArea.classList.remove('drag-over');
            }
        });

        window.addEventListener('drop', (e) => {
            const uploadArea = document.getElementById('uploadArea');
            if (uploadArea) uploadArea.classList.remove('drag-over');

            const target = e.target;
            if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
                return;
            }

            e.preventDefault();
            const files = e.dataTransfer?.files;
            if (files && files.length > 0) {
                for (let i = 0; i < files.length; i++) {
                    if (files[i].type.startsWith('image/')) {
                        console.log('[Editor] Global drop detected, starting import...');
                        this.handleImageUpload(files[i]);
                        break;
                    }
                }
            }
        });

        window.addEventListener('colorChanged', (e) => {
            if (this.gridInteraction) {
                this.gridInteraction.setColor(e.detail.colorIndex);
                this.selectColor(e.detail.colorIndex);
            }
        });

        const colorPicker = document.getElementById('colorPicker');
        if (colorPicker) {
            colorPicker.addEventListener('change', (e) => {
                const hex = e.target.value.toUpperCase();
                const index = parseInt(colorPicker.dataset.colorIndex);
                if (this.project.palette[index]) {
                    if (this.gridInteraction) this.gridInteraction.saveState();
                    this.project.palette[index].hex = hex;
                    this.renderColorPalette();
                    this.pixelGrid.render();
                    this.save(true);
                }
            });
        }

        this.setupGridSizeListeners();
    }

    setupGridSizeListeners() {
        const widthInput = document.getElementById('gridWidthInput');
        const heightInput = document.getElementById('gridHeightInput');
        const lockBtn = document.getElementById('gridAspectLockBtn');
        const gridSizeSelect = document.getElementById('gridSizeSelect');

        if (!widthInput || !heightInput || !lockBtn) return;

        let isLocked = true;

        const syncInputs = (gridSize) => {
            const [w, h] = gridSize.split('x');
            widthInput.value = w;
            heightInput.value = h;
            if (gridSizeSelect) gridSizeSelect.value = gridSize;
        };

        const updateFromInputs = () => {
            let w = parseInt(widthInput.value) || 31;
            let h = parseInt(heightInput.value) || 41;

            // Bounds check
            const maxDims = Project.getMaxGridDimensions(this.project.bookSize);
            w = Math.max(5, Math.min(maxDims.width, w));
            h = Math.max(5, Math.min(maxDims.height, h));

            widthInput.value = w;
            heightInput.value = h;

            const newSize = `${w}x${h}`;
            if (newSize !== this.project.gridSize) {
                this.changeGridSize(newSize);
            }
        };

        widthInput.addEventListener('change', () => {
            if (isLocked) heightInput.value = widthInput.value;
            updateFromInputs();
        });

        heightInput.addEventListener('change', () => {
            if (isLocked) widthInput.value = heightInput.value;
            updateFromInputs();
        });

        lockBtn.addEventListener('click', () => {
            isLocked = !isLocked;
            lockBtn.classList.toggle('unlocked', !isLocked);

            // Update Icon
            const lockedIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>`;
            const unlockedIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 9.9-1" /></svg>`;
            lockBtn.innerHTML = isLocked ? lockedIcon : unlockedIcon;
        });

        if (gridSizeSelect) {
            gridSizeSelect.addEventListener('change', (e) => {
                const newSize = e.target.value;
                syncInputs(newSize);
                this.changeGridSize(newSize);
            });
        }
    }

    setupNonogramImportListeners() {
        const overlay = document.getElementById('importNonogramOverlay');
        const closeBtn = document.getElementById('closeNonogramImportModal');
        const cancelBtn = document.getElementById('cancelNonogramImportBtn');

        // New Image-based puzzle import elements
        const puzzleBtn = document.getElementById('importPuzzleImageBtn');
        const puzzleInput = document.getElementById('puzzleImageUpload');

        if (closeBtn && overlay) closeBtn.onclick = () => overlay.classList.add('hidden');
        if (cancelBtn && overlay) cancelBtn.onclick = () => overlay.classList.add('hidden');

        if (puzzleBtn && puzzleInput) {
            puzzleBtn.onclick = () => puzzleInput.click();
            puzzleInput.onchange = (e) => {
                if (e.target.files && e.target.files[0]) {
                    this.handleNonogramImageImport(e.target.files[0]);
                    e.target.value = ''; // Reset for consecutive imports of same file
                }
            };
        }
    }

    setupKeyboardShortcuts() {
        document.addEventListener('keydown', (e) => {
            if (e.key === 'p' || e.key === 'P') this.setTool('paint');
            if (e.key === 'f' || e.key === 'F') this.setTool('fill');
            if (e.key === 'e' || e.key === 'E') this.setTool('erase');
            if (e.key === 'i' || e.key === 'I') this.setTool('eyedropper');

            if (e.ctrlKey || e.metaKey) {
                if (e.key === 'z' || e.key === 'Z') {
                    e.preventDefault();
                    if (e.shiftKey) this.redo();
                    else this.undo();
                }
                if (e.key === 'y' || e.key === 'Y') {
                    e.preventDefault();
                    this.redo();
                }
                if (e.key === 's' || e.key === 'S') {
                    e.preventDefault();
                    this.save();
                }
            }
        });
    }

    setupNewUIBehaviors() {
        // ── Accordion Toggle ──
        document.querySelectorAll('.accordion-header').forEach(header => {
            header.addEventListener('click', (e) => {
                // Don't collapse if clicking palette action buttons
                if (e.target.closest('.palette-actions') && !e.target.closest('.accordion-chevron')) return;

                const targetId = header.dataset.target;
                const body = document.getElementById(targetId);
                if (!body) return;

                const isCollapsed = body.classList.toggle('collapsed');
                header.classList.toggle('collapsed', isCollapsed);
            });
        });

        // ── Sidebar Toggle Buttons ──
        const leftSidebar = document.getElementById('sidebarLeft');
        const rightSidebar = document.getElementById('sidebarRight');
        const toggleLeft = document.getElementById('toggleLeftSidebar');
        const toggleRight = document.getElementById('toggleRightSidebar');

        if (toggleLeft && leftSidebar) {
            toggleLeft.addEventListener('click', () => {
                leftSidebar.classList.toggle('sidebar-hidden');
                toggleLeft.classList.toggle('toggled');
            });
        }

        if (toggleRight && rightSidebar) {
            toggleRight.addEventListener('click', () => {
                rightSidebar.classList.toggle('sidebar-hidden');
                toggleRight.classList.toggle('toggled');
            });
        }

        // ── View Options Popover ──
        const viewBtn = document.getElementById('viewOptionsBtn');
        const viewPopover = document.getElementById('viewOptionsPopover');

        if (viewBtn && viewPopover) {
            viewBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const isOpen = viewPopover.style.display !== 'none';
                viewPopover.style.display = isOpen ? 'none' : 'flex';
            });

            // Close popover when clicking outside
            document.addEventListener('click', (e) => {
                if (viewPopover.style.display !== 'none' && !viewPopover.contains(e.target) && e.target !== viewBtn) {
                    viewPopover.style.display = 'none';
                }
            });
        }

        // Recolor & Styling Tools in Palette Header
        const islandColorBtn = document.getElementById('islandColorizeBtn');
        if (islandColorBtn) {
            islandColorBtn.onclick = () => this.applyIslandColorize();
        }

        const smartColorBtn = document.getElementById('smartColorizeBtn');
        if (smartColorBtn) {
            smartColorBtn.onclick = () => this.smartColorize();
        }
    }

    setTool(tool) {
        this.gridInteraction.setTool(tool);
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

    togglePalettePin() {
        if (!this.project) return;
        this.project.palettePinned = !this.project.palettePinned;
        console.log('Palette pinning toggled:', this.project.palettePinned);

        // Update UI immediately
        this.renderColorPalette();

        // Save state
        this.save(true); // Silent save
    }
    renderColorPalette() {
        const container = document.getElementById('colorPalette');
        if (!container || !this.project) return;

        const isPinned = this.project.palettePinned || false;

        container.innerHTML = this.project.palette.map((color, index) => {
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
                this.pixelGrid.render();
            });
        });

        container.querySelectorAll('.color-item-delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(btn.dataset.index);
                if (this.gridInteraction) this.gridInteraction.saveState();
                this.project.deleteColor(index);
                this.renderColorPalette();
                this.pixelGrid.render();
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

        // Update Pin Button State if it exists
        const pinBtn = document.getElementById('pinPaletteBtn');
        if (pinBtn) {
            pinBtn.classList.toggle('active', isPinned);
            pinBtn.title = isPinned ? 'Palette Pinned: Patterns will use these colors' : 'Pin Palette: Lock current colors';
            pinBtn.style.color = '';
        }
    }

    showMergePicker(fromIndex, anchorBtn) {
        // Create a temporary overlay picker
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

        // Position it near the anchor but keep it visible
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

        const fromColor = this.project.palette[fromIndex];
        const toColor = this.project.palette[toIndex];

        console.log(`Merging color ${fromIndex} (${fromColor.name}) into ${toIndex} (${toColor.name})`);

        // 1. Replace all pixels
        this.project.replaceColorUsage(fromIndex, toIndex);

        // 2. Perform a purge to clean up the now-unused color
        // This is safer than manual splice as it handles all indexing
        this.purgeUnusedColors();

        this.pixelGrid.render();
        this.save(true);
    }

    rerollColor(index) {
        // Allow rerolling any color index
        const currentHexes = this.project.palette.map(c => c.hex);
        const availableColors = MASTER_PALETTE.filter(c => !currentHexes.includes(c.hex));

        if (availableColors.length > 0) {
            if (this.gridInteraction) this.gridInteraction.saveState();
            const randomColor = availableColors[Math.floor(Math.random() * availableColors.length)];
            this.project.palette[index].hex = randomColor.hex;
            this.project.palette[index].name = randomColor.name;

            this.renderColorPalette();
            this.pixelGrid.render();
            this.save(true);
        }
    }

    toggleMasterPalette(container) {
        if (container.style.display === 'none') {
            container.style.display = 'grid';

            // Populate if empty
            if (container.children.length === 0) {
                // Get colors that are actually used in the grid (have pixels)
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

                // Convert color indices to hex values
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

                    // Only mark as selected if this color has actual pixels in the grid
                    if (usedHexes.has(color.hex)) {
                        swatch.classList.add('selected');
                    }

                    swatch.addEventListener('click', () => {
                        if (this.gridInteraction) this.gridInteraction.saveState();
                        this.project.addColor(color);
                        this.renderColorPalette();
                        this.selectColor(this.project.palette.length - 1);
                        this.pixelGrid.render();
                        container.style.display = 'none'; // Auto-close
                    });

                    container.appendChild(swatch);
                });
            }
        } else {
            container.style.display = 'none';
        }
    }

    /**
     * Removes any colors from the palette that are not currently used in the grid.
     * Remaps grid indices to match the new compacted palette.
     */
    purgeUnusedColors() {
        if (!this.project || !this.project.gridData) return;

        if (this.gridInteraction) this.gridInteraction.saveState();

        // 1. Identify all used indices
        const usedIndices = new Set();
        const { width, height } = this.project.getGridDimensions();

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                let val = this.project.gridData[y][x];
                if (val === null || val === undefined) val = 0;
                usedIndices.add(val);
            }
        }

        // 2. Filter palette and create mapping
        const newPalette = [];
        const indexMap = new Map(); // Old Index -> New Index

        let newIndex = 0;
        this.project.palette.forEach((color, oldIndex) => {
            if (usedIndices.has(oldIndex)) {
                // create shallow copy of color
                const colorCopy = { ...color };

                // precise re-numbering
                colorCopy.number = newIndex;
                colorCopy.letter = newIndex <= 9 ? newIndex.toString() : String.fromCharCode(65 + (newIndex - 10));

                newPalette.push(colorCopy);
                indexMap.set(oldIndex, newIndex);
                newIndex++;
            }
        });

        if (newPalette.length === 0) {
            // Safety: If grid was somehow empty or invalid, keep at least one color (White/0)
            newPalette.push({ ...MASTER_PALETTE[0], number: 0, letter: '0', isVisible: true });
        }

        // 3. Remap the Grid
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

        // 4. Update Project
        this.project.palette = newPalette;
        this.project.currentColorIndex = 0; // Reset selection to safety

        // 5. Render & Save
        this.renderColorPalette();
        this.pixelGrid.render();
        this.updateCurrentColor();
        this.save(true);

        // Feedback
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
        const currentHexes = [];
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
        this.pixelGrid.render();
        this.save(true);
    }

    getLuminance(hex) {
        if (!hex) return 0;
        const h = hex.replace('#', '');
        const bigint = parseInt(h, 16);
        const r = (bigint >> 16) & 255;
        const g = (bigint >> 8) & 255;
        const b = bigint & 255;
        // Relative luminance formula: 0.2126*R + 0.7152*G + 0.0722*B
        return (0.2126 * r + 0.7152 * g + 0.0722 * b);
    }

    /**
     * Advanced Island-based Colorizer
     * Finds disconnected regions and applies unique palette colors.
     */
    applyIslandColorize() {
        if (!this.project || !this.project.gridData) return;

        console.log('[Editor] Starting Creative Island Colorize...');
        if (this.gridInteraction) this.gridInteraction.saveState();

        const regions = RecolorUtils.findConnectedRegions(this.project.gridData);
        if (regions.length === 0) return;

        // 1. Identify valid palette indices (excluding index 0)
        let paletteIndices = this.project.palette.map((_, i) => i).filter(i => i > 0);

        // 2. Creative Auto-Expansion: 
        // If we have many islands but few colors, inject some vibrant ones automatically
        if (paletteIndices.length < 5 || (regions.length > 5 && paletteIndices.length < regions.length / 2)) {
            console.log('[Editor] Expanding palette for more variety...');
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

            // Add up to 4 new colors that don't exist yet
            let added = 0;
            for (const c of creativePool) {
                if (added >= 4) break;
                const exists = this.project.palette.some(p => p.hex.toLowerCase() === c.hex.toLowerCase());
                if (!exists) {
                    this.project.addColor(c);
                    added++;
                }
            }
            // Refresh indices
            paletteIndices = this.project.palette.map((_, i) => i).filter(i => i > 0);
        }

        // 3. Randomization & Variety: Shuffle the indices every time
        const shuffledIndices = [...paletteIndices].sort(() => Math.random() - 0.5);

        // 4. Sort islands by area (largest first)
        regions.sort((a, b) => b.area - a.area);

        // 5. Build a unique "Island Signature" map to prevent same islands getting same colors if possible
        // but since we want re-roll, we'll use a random seed per call.
        const randomSeed = Math.floor(Math.random() * 100);

        regions.forEach((region, i) => {
            // Mapping strategy:
            // - Use shuffled indices coupled with the island index and a random seed
            // - This ensures that clicking the button again results in a totally different look
            const colorIdx = shuffledIndices[(i + randomSeed) % shuffledIndices.length];

            region.pixels.forEach(p => {
                this.project.gridData[p.y][p.x] = colorIdx;
            });
        });

        this.renderColorPalette();
        this.pixelGrid.render();
        this.save(true);

        // Feedback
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

        console.log('[Editor] Starting Smart Colorizer...');
        if (this.gridInteraction) this.gridInteraction.saveState();

        // 1. Identify entries to colorize (skipping index 0/White Background)
        // We preserve the identity of the palette slots but swap their colors
        const entries = this.project.palette
            .map((c, i) => ({ index: i, color: { ...c } }))
            .filter(e => e.index > 0);

        if (entries.length === 0) return;

        // 2. Sort current entries by luminance to establish "tonal map"
        // This ensures dark pixels always map to dark colors in the new set
        entries.sort((a, b) => this.getLuminance(a.color.hex) - this.getLuminance(b.color.hex));

        // 3. Generate target colors from MASTER_PALETTE
        const availablePool = [...MASTER_PALETTE].filter(c => c.hex.toLowerCase() !== '#ffffff');
        const targetColors = [];

        // Pick unique random colors
        for (let i = 0; i < entries.length; i++) {
            if (availablePool.length === 0) break;
            const idx = Math.floor(Math.random() * availablePool.length);
            targetColors.push(availablePool.splice(idx, 1)[0]);
        }

        // Sort target colors by luminance
        targetColors.sort((a, b) => this.getLuminance(a.hex) - this.getLuminance(b.hex));

        // 4. Apply back to palette
        entries.forEach((entry, i) => {
            if (i < targetColors.length) {
                const target = targetColors[i];
                this.project.palette[entry.index].hex = target.hex;
                this.project.palette[entry.index].name = target.name;
            }
        });

        this.renderColorPalette();
        this.pixelGrid.render();
        this.save(true);

        // Feedback
        const btn = document.getElementById('smartColorizeBtn');
        if (btn) {
            btn.style.color = '#4CBB17';
            setTimeout(() => btn.style.color = '', 1000);
        }
    }



    healPaletteNames() {
        if (!this.project || !this.project.palette) return;

        this.project.palette.forEach(color => {
            if (!color.name || color.name.startsWith('color_')) {
                const match = MASTER_PALETTE.find(m => m.hex.toUpperCase() === color.hex.toUpperCase());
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
        const statusEl = document.getElementById('drawingModeStatus');
        if (statusEl) {
            const index = this.project.currentColorIndex;
            const color = this.project.palette[index];
            const textEl = statusEl.querySelector('.status-text') || statusEl;
            const dotEl = statusEl.querySelector('.status-dot');
            if (index === 0) {
                textEl.textContent = 'Background';
                if (dotEl) dotEl.style.background = '#000';
            } else {
                textEl.textContent = color.name;
                if (dotEl) { dotEl.style.background = color.hex; dotEl.style.boxShadow = `0 0 6px ${color.hex}80`; }
            }
        }
    }



    changeGridSize(gridSize) {
        this.project.gridSize = gridSize;
        this.project.gridData = this.project.createEmptyGrid();

        // Clear Live Source since design is reset
        this.project.sourceImage = null;
        this.project.clarity = 5;
        this.project.ditherMode = 'none';
        this.lastImportedFile = null;

        const widthInput = document.getElementById('gridWidthInput');
        const heightInput = document.getElementById('gridHeightInput');
        const gridSizeSelect = document.getElementById('gridSizeSelect');

        if (widthInput && heightInput) {
            const [w, h] = gridSize.split('x');
            widthInput.value = w;
            heightInput.value = h;
        }
        if (gridSizeSelect) gridSizeSelect.value = gridSize;

        this.pixelGrid.updateGridSize(gridSize);
    }

    updateGridSizeOptions() {
        const bookSize = this.project.bookSize;
        const gridSizeSelect = document.getElementById('gridSizeSelect');
        const recommendedSizes = Project.getRecommendedGridSizes(bookSize);

        let optionsHtml = recommendedSizes.map(size =>
            `<option value="${size.value}">${size.label}</option>`
        ).join('');



        gridSizeSelect.innerHTML = optionsHtml;
        gridSizeSelect.value = this.project.gridSize;
        document.getElementById('strokeWidthValue').textContent = this.project.strokeWidth;
    }

    undo() {
        if (this.gridInteraction.undo()) {
            this.renderColorPalette();
            this.updateCurrentColor();
        }
    }

    redo() {
        if (this.gridInteraction.redo()) {
            this.renderColorPalette();
            this.updateCurrentColor();
        }
    }

    // ── Duplicate Name Check ─────────────────────────────

    /**
     * Checks if a design with the same name already exists in the same folder.
     * Returns true if the user wants to proceed (no duplicate found, or they confirmed).
     * @param {string} nameToCheck - The name to check against.
     * @param {string|null} excludeCollectionId - The current design's own ID to exclude from the check.
     */
    async _checkDuplicateName(nameToCheck, excludeCollectionId = null) {
        if (!nameToCheck || !nameToCheck.trim()) return true;

        try {
            const allCollections = await storage.getAllCollections();
            const currentFolderId = this.project.folderId || null;

            // Find designs in the same folder with the same name (case-insensitive)
            const duplicates = allCollections.filter(c => {
                if (c.id === excludeCollectionId) return false; // Skip self
                const sameFolder = (c.folderId || null) === currentFolderId;
                const sameName = (c.name || '').trim().toLowerCase() === nameToCheck.trim().toLowerCase();
                return sameFolder && sameName;
            });

            if (duplicates.length === 0) return true; // No duplicate, proceed

            // Build a friendly folder label
            const folderName = currentFolderId ? 'this folder' : 'Unsorted';

            return new Promise(resolve => {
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
                        A design named <strong style="color:#e2e8f0;">&quot;${dupName}&quot;</strong>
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
                    cleanup(); resolve(true);
                });
                dialog.querySelector('#dupCancelBtn').addEventListener('click', () => {
                    cleanup(); resolve(false);
                });
                overlay.addEventListener('click', (e) => {
                    if (e.target === overlay) { cleanup(); resolve(false); }
                });
            });
        } catch (err) {
            console.warn('[Editor] Duplicate check failed (proceeding):', err);
            return true; // Fail-safe: don't block saves on error
        }
    }

    async save(silent = false) {
        if (this.isSaving) return;

        // Duplicate name check — only on first-time save (no collectionId yet) and non-silent
        if (!silent && !this.project.collectionId) {
            const proceed = await this._checkDuplicateName(this.project.name, null);
            if (!proceed) return;
        }

        this.isSaving = true;

        const saveBtn = document.getElementById('saveBtn');
        const originalText = saveBtn?.innerHTML;
        if (!silent && saveBtn) saveBtn.disabled = true;

        try {
            this.project.updatedAt = new Date().toISOString();
            const activeWorkspaceId = storage.getActiveWorkspaceId();

            if (!this.project.collectionId) {
                this.project.collectionId = `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            }

            const workspaceData = this.project.toJSON();
            workspaceData.id = activeWorkspaceId;
            workspaceData.folderId = this.project.folderId; // Preserve folderId
            await storage.saveWorkspace(workspaceData);

            if (!silent) {
                const collectionData = {
                    ...this.project.toJSON(),
                    id: this.project.collectionId,
                    folderId: this.project.folderId, // Preserve folderId
                    thumbnail: this.generateThumbnail()
                };
                await storage.saveCollection(collectionData);
            }

            if (!silent && saveBtn) {
                saveBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg> Saved!';
                setTimeout(() => {
                    saveBtn.innerHTML = originalText;
                    saveBtn.disabled = false;
                }, 2000);
            }
        } catch (error) {
            console.error('[Editor] Save failed:', error);
            if (!silent && saveBtn) {
                saveBtn.innerHTML = 'Error';
                saveBtn.disabled = false;
                setTimeout(() => saveBtn.innerHTML = originalText, 2000);
            }
        } finally {
            this.isSaving = false;
            // Always re-enable for safety, especially for silent saves
            if (saveBtn && (silent || !saveBtn.innerHTML.includes('Saved'))) {
                saveBtn.disabled = false;
            }
        }
    }

    /**
     * Generate a thumbnail for the dashboard with zoom-out effect for small grids
     */
    generateThumbnail() {
        const thumbCanvas = document.createElement('canvas');
        Project.renderToCanvas(this.project.gridData, this.project.palette, thumbCanvas, 4, true);
        return thumbCanvas.toDataURL('image/png');
    }


    async saveAsNew() {
        if (this.isSaving) return;

        // Determine the name that will be saved — for clones it will have "(Copy)" suffix
        const baseName = this.project.name.replace(/\s*\(Copy\)[\d\s]*/g, '');
        const nameForCheck = `${baseName} (Copy)`;

        // Duplicate name check — exclude the current design's own ID
        const proceed = await this._checkDuplicateName(nameForCheck, this.project.collectionId);
        if (!proceed) return;

        this.isSaving = true;

        const saveAsNewBtn = document.getElementById('saveAsNewBtn');
        const originalText = saveAsNewBtn?.innerHTML;
        if (saveAsNewBtn) saveAsNewBtn.disabled = true;

        try {
            const activeWorkspaceId = storage.getActiveWorkspaceId();

            // 1. Generate new IDs for the clone
            const newCollectionId = `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            this.project.collectionId = newCollectionId;
            this.project.id = `project_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

            // Strip existing "(Copy)" sequences to prevent infinite chaining
            const baseName = this.project.name.replace(/\s*\(Copy\)[\d\s]*/g, '');
            this.project.name = `${baseName} (Copy) ${Date.now().toString().slice(-4)}`;

            // Update UI input to reflect the new name so standard save stays in sync
            const puzzleTitleInput = document.getElementById('projectTitle');
            if (puzzleTitleInput) puzzleTitleInput.value = this.project.name;

            // 2. Update active workspace to point to this new design
            const workspaceData = this.project.toJSON();
            workspaceData.id = activeWorkspaceId;
            workspaceData.collectionId = newCollectionId;
            workspaceData.folderId = this.project.folderId; // Keep folder during clone
            await storage.saveWorkspace(workspaceData);

            // 3. Save clone to collection store (Dashboard)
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
                    saveAsNewBtn.innerHTML = originalText;
                    saveAsNewBtn.disabled = false;
                }, 2000);
            }
        } catch (e) {
            console.error('[Editor] Save As New failed:', e);
            if (saveAsNewBtn) {
                saveAsNewBtn.innerHTML = 'Error';
                saveAsNewBtn.disabled = false;
                setTimeout(() => saveAsNewBtn.innerHTML = originalText, 2000);
            }
        } finally {
            this.isSaving = false;
            if (saveAsNewBtn) saveAsNewBtn.disabled = false;
        }
    }

    generateThumbnail() {
        const tempCanvas = document.createElement('canvas');
        Project.renderToCanvas(this.project.gridData, this.project.palette, tempCanvas, 4);
        return tempCanvas.toDataURL('image/png');
    }

    async saveToCollection() {
        // Prompt for collection name
        const defaultName = `${this.project.name} - ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} `;
        const collectionName = prompt('Save to collection as:', defaultName);

        if (!collectionName || collectionName.trim() === '') {
            return; // User cancelled
        }

        try {
            const tempCanvas = document.createElement('canvas');
            // Render 1:1 view for collection storage
            Project.renderToCanvas(this.project.gridData, this.project.palette, tempCanvas, 4);
            const thumbnail = tempCanvas.toDataURL('image/png');

            const collection = {
                id: `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                name: collectionName.trim(),
                gridData: JSON.parse(JSON.stringify(this.project.gridData)),
                palette: JSON.parse(JSON.stringify(this.project.palette)),
                gridSize: this.project.gridSize,
                bookSize: this.project.bookSize,
                shape: this.project.shape,
                strokeWidth: this.project.strokeWidth,
                showNumbers: this.project.showNumbers,
                showColors: this.project.showColors,
                binderGutter: this.project.binderGutter,
                thumbnail: thumbnail,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };

            await storage.saveCollection(collection);

            const btn = document.getElementById('saveToCollectionBtn');
            const originalHtml = btn.innerHTML;
            btn.innerHTML = '✅ Saved to Collection!';
            btn.classList.add('success');

            setTimeout(() => {
                btn.innerHTML = originalHtml;
                btn.classList.remove('success');
            }, 3000);

        } catch (error) {
            console.error('Failed to save to collection:', error);
            alert('Failed to save to collection. Please try again.');
        }
    }

    showExportMenu() {
        const options = [
            '1. 🖼️ High-Res Pattern (PNG, Black Page)',
            '2. 🖼️ Grayscale Preview (PNG Image)',
            '3. 🎨 Color Palette Guide (PNG Image)',
            '4. 💾 Backup CURRENT Design only (JSON)',
            '5. 🗄️ FULL App Backup (All Designs & Folders)'
        ];

        const choice = prompt(`📥 Export Options (KDP Optimized): \n\n${options.join('\n')} \n\nEnter 1 - 5: `);
        const index = parseInt(choice) - 1;

        if (index >= 0 && index < 5) {
            switch (index) {
                case 0:
                    this.exporter.exportColorByNumber();
                    alert('✅ Pattern template exported as PNG! Check your downloads folder.');
                    break;
                case 1:
                    this.exporter.exportAsPNG();
                    alert('✅ Grayscale showcase preview exported as PNG!');
                    break;
                case 2:
                    this.exporter.exportPaletteList();
                    alert('✅ Color Palette Guide exported as PNG!');
                    break;
                case 3:
                    this.exporter.exportJSON();
                    alert('✅ CURRENT design backup exported! Check your downloads.');
                    break;
                case 4:
                    import('./storage/ProjectStorage.js').then(({ storage }) => {
                        storage.backupAll();
                        alert('✅ FULL app backup initiated! Includes all designs and folders.');
                    });
                    break;
            }
        }
    }

    generatePattern(type) {
        try {
            if (!this.patternGenerator) throw new Error('PatternGenerator not initialized');

            const genMode = document.getElementById('genMode')?.value || 'replace';
            const targetColorIndex = this.project.currentColorIndex;

            // Save state before modifying grid/palette
            if (this.gridInteraction) {
                this.gridInteraction.saveState();
            }

            const { width, height } = this.project.getGridDimensions();

            // FIX: Force unpin if palette has too few colors to be useful for generation
            if (this.project.palette.length <= 1) {
                this.project.palettePinned = false;
                // update UI button too
                const pinBtn = document.getElementById('pinPaletteBtn');
                if (pinBtn) pinBtn.classList.remove('active');
            }

            // Collect options for palette pinning
            const options = {
                palettePinned: this.project.palettePinned || false,
                existingPalette: this.project.palette || []
            };

            const result = this.patternGenerator.generate(
                type,
                width,
                height,
                this.project.palette.length,
                this.project.palette,
                options
            );

            if (result && result.grid) {
                if (genMode === 'replace') {
                    if (this.project.palettePinned && result.palette) {
                        // REMAP LOGIC: Map generator indices to project palette indices
                        const colorMap = new Map();
                        result.palette.forEach((c, i) => {
                            // Find matching color in project palette by HEX
                            const matchIdx = this.project.palette.findIndex(p => p.hex.toLowerCase() === c.hex.toLowerCase());
                            if (matchIdx !== -1) {
                                colorMap.set(i, matchIdx);
                            } else {
                                // Fallback: If for some reason color not found (shouldn't happen with pinned options), map to 0
                                colorMap.set(i, 0);
                            }
                        });

                        // Apply mapping to grid
                        const remappedGrid = result.grid.map(row =>
                            row.map(val => colorMap.has(val) ? colorMap.get(val) : val)
                        );
                        this.project.gridData = remappedGrid;

                    } else {
                        // Standard replace (unpinned)
                        this.project.gridData = result.grid;
                        if (result.palette) {
                            this.project.palette = result.palette;
                            this.healPaletteNames();
                        }
                    }
                } else {
                    // Overlay/Merge logic
                    const oldGrid = this.project.gridData;
                    const newGrid = result.grid;
                    const resultPalette = result.palette;

                    // If palette NOT pinned, we might need to merge new colors
                    const colorMap = new Map();
                    if (!this.project.palettePinned && resultPalette) {
                        const existingHexes = new Set(this.project.palette.map(c => c.hex.toLowerCase()));
                        resultPalette.forEach((c, i) => {
                            const existingIdx = this.project.palette.findIndex(p => p.hex.toLowerCase() === c.hex.toLowerCase());
                            if (existingIdx !== -1) {
                                colorMap.set(i, existingIdx);
                            } else if (this.project.palette.length < 24) {
                                const nextNum = this.project.palette.length;
                                const newColor = {
                                    id: `color_${Date.now()}_${i}`,
                                    name: c.name,
                                    hex: c.hex,
                                    number: nextNum,
                                    letter: nextNum <= 9 ? nextNum.toString() : String.fromCharCode(65 + (nextNum - 10)),
                                    isVisible: true
                                };
                                this.project.palette.push(newColor);
                                colorMap.set(i, this.project.palette.length - 1);
                            } else {
                                colorMap.set(i, 0); // Fallback to white if full
                            }
                        });
                    } else {
                        // Palette is pinned, map matched colors from result palette to project palette
                        if (resultPalette) {
                            resultPalette.forEach((c, i) => {
                                const matchIdx = this.project.palette.findIndex(p => p.hex.toLowerCase() === c.hex.toLowerCase());
                                colorMap.set(i, matchIdx !== -1 ? matchIdx : 0);
                            });
                        } else {
                            // Fallback 1:1 if no result palette (shouldn't happen)
                            // But wait, if result.palette is missing, newGrid has indices that assume... what?
                            // Assuming 1:1 is risky if we don't know what they correspond to.
                            // But standard simple generators strictly use 0, 1.
                        }
                    }

                    for (let y = 0; y < height; y++) {
                        for (let x = 0; x < width; x++) {
                            const newVal = newGrid[y][x];
                            const oldVal = oldGrid[y][x];
                            let shouldOverwrite = false;

                            if (genMode === 'fill' && (oldVal == 0 || oldVal == null)) {
                                shouldOverwrite = true;
                            } else if (genMode === 'target') {
                                // Allow targeting 0 to also match null/undefined (empty cells)
                                // Use loose equality (==) to handle string/number mismatches (e.g. "0" vs 0)
                                if (targetColorIndex == 0) {
                                    if (oldVal == 0 || oldVal == null) shouldOverwrite = true;
                                } else if (oldVal == targetColorIndex) {
                                    shouldOverwrite = true;
                                }
                            }

                            if (shouldOverwrite) {
                                const mappedVal = colorMap.has(newVal) ? colorMap.get(newVal) : newVal;
                                this.project.gridData[y][x] = mappedVal ?? 0;
                            }
                        }
                    }
                }

                this.renderColorPalette();
                this.pixelGrid.render();
                this.updateCurrentColor();
                this.save(true);
            }
        } catch (e) {
            console.error('Pattern Generation Error:', e);
            alert(`Error generating pattern: ${e.message} `);
        }
    }

    async handleImageUpload(fileOrSource, isPreview = false) {
        if (this.isProcessingImage) {
            console.warn('[Editor] Image processing already in progress, skipping...');
            return;
        }

        try {
            this.isProcessingImage = true;
            console.log(`[Editor] ${isPreview ? 'Previewing' : 'Starting'} image import flow...`);

            let file = fileOrSource;

            // NEW: Extract filename if it's a File object (from drop or input)
            if (fileOrSource instanceof File) {
                const fileName = fileOrSource.name;
                let designName = '';

                // Try guillemets « »
                const guillemetMatch = fileName.match(/«(.*?)»/);
                // Try chevrons << >>
                const chevronMatch = fileName.match(/<<(.*?)>>/);

                if (guillemetMatch) {
                    designName = guillemetMatch[1];
                } else if (chevronMatch) {
                    designName = chevronMatch[1];
                } else {
                    // Fallback: name without extension
                    const dotIndex = fileName.lastIndexOf('.');
                    designName = dotIndex !== -1 ? fileName.substring(0, dotIndex) : fileName;
                }

                if (this.project && designName) {
                    this.project.name = designName;
                    const puzzleTitleInput = document.getElementById('puzzleTitleInput');
                    if (puzzleTitleInput) puzzleTitleInput.value = designName;
                    console.log(`[Editor] Extracted design name: "${designName}"`);
                }
            }

            // Check if source is a stored Base64 string from a backup
            if (typeof fileOrSource === 'string' && fileOrSource.startsWith('data:image')) {
                const res = await fetch(fileOrSource);
                file = await res.blob();
            }

            const { width, height } = this.project.getGridDimensions();

            if (!isPreview) {
                // FRESH IMPORT: Save state to Undo stack and local cache
                if (this.gridInteraction) {
                    this.gridInteraction.saveState();
                }
                this.baseStateBeforeImport = {
                    grid: this.project.gridData.map(row => [...row]),
                    palette: JSON.parse(JSON.stringify(this.project.palette))
                };
                this.lastImportedFile = file;

                // Optimization: Downscale and persist source image to проект (max 1024px)
                const img = await this.imageProcessor.loadImage(file);
                const maxDim = 1024;
                let finalWidth = img.width;
                let finalHeight = img.height;

                if (img.width > maxDim || img.height > maxDim) {
                    const ratio = Math.min(maxDim / img.width, maxDim / img.height);
                    finalWidth = Math.round(img.width * ratio);
                    finalHeight = Math.round(img.height * ratio);
                }

                const offCanvas = document.createElement('canvas');
                offCanvas.width = finalWidth;
                offCanvas.height = finalHeight;
                const ctx = offCanvas.getContext('2d');
                ctx.drawImage(img, 0, 0, finalWidth, finalHeight);

                // Save as optimized WebP blob
                offCanvas.toBlob(async (blob) => {
                    this.project.sourceImage = blob;
                    console.log(`[Editor] Persisted source image (${Math.round(blob.size / 1024)}KB)`);
                    this.save(true);
                }, 'image/webp', 0.85);

                // --- NONOGRAM PUZZLE PROACTIVE CHECK ---
                // If it looks like a Nonogram puzzle (has the gray corner), offer to import specialized
                const detectionCanvas = document.createElement('canvas');
                detectionCanvas.width = img.width;
                detectionCanvas.height = img.height;
                const dtx = detectionCanvas.getContext('2d');
                dtx.drawImage(img, 0, 0);
                const detectionPixels = dtx.getImageData(0, 0, img.width, img.height).data;

                const puzzleArea = this._detectNonogramGrid(detectionPixels, img.width, img.height);
                if (puzzleArea) {
                    // SEAMLESS IMPORT: No more confirmation pop-up
                    this.isProcessingImage = false; // Release lock so specialized can run
                    this.handleNonogramImageImport(file);
                    return; // Exit standard flow
                }
                // ----------------------------------------

            } else if (this.baseStateBeforeImport) {
                // PREVIEW: Restore to base state before re-processing
                this.project.gridData = this.baseStateBeforeImport.grid.map(row => [...row]);
                this.project.palette = JSON.parse(JSON.stringify(this.baseStateBeforeImport.palette));
            }

            // Read UI options
            const quantize = true;
            const ditherMode = document.getElementById('ditherMode')?.value || 'none';
            const clarity = parseInt(document.getElementById('clarityThreshold').value);
            const importStrategy = document.getElementById('importStrategy')?.value || 'overwrite';
            const ignoreWhite = !!document.getElementById('ignoreWhiteKey')?.checked;
            const ignoreBlack = !!document.getElementById('ignoreBlackKey')?.checked;
            const maxColors = 16;

            // Update project settings to match UI
            this.project.clarity = clarity;
            this.project.ditherMode = ditherMode;

            // Show loading state
            document.body.style.cursor = 'wait';

            // Allow UI to update before processing
            await new Promise(resolve => requestAnimationFrame(resolve));

            const result = await this.imageProcessor.processImage(file, {
                width,
                height,
                palette: this.project.palette,
                quantize,
                ditherMode,
                clarity,
                maxColors
            });

            if (result && result.grid) {
                console.log('[Editor] Image processed successfully, updating grid...');

                // Ensure layout is synced with project dimensions
                this.pixelGrid.setupCanvas();

                if (importStrategy === 'overwrite') {
                    // Start with the imported grid and palette
                    const newGrid = result.grid;
                    const newPalette = result.palette;

                    // If transparency is enabled, we need to selectively overwrite
                    if (ignoreWhite || ignoreBlack) {
                        // Keep existing grid as base
                        const baseGrid = this.project.gridData;

                        // Update palette (since we're "overwriting" the palette too)
                        if (newPalette && quantize) {
                            this.project.palette = newPalette;
                            this.project.currentColorIndex = 1;
                            if (this.gridInteraction) {
                                this.gridInteraction.setColor(1);
                            }
                        }

                        // Selectively apply pixels based on transparency flags
                        for (let y = 0; y < height; y++) {
                            for (let x = 0; x < width; x++) {
                                const newVal = newGrid[y][x];
                                const newHex = this.project.palette[newVal].hex.toLowerCase();

                                // Check transparency flags
                                const isWhite = newHex === '#ffffff';
                                const isBlack = newHex === MASTER_PALETTE[1].hex.toLowerCase();

                                // Skip if white/black and respective flag is checked
                                if ((ignoreWhite && isWhite) || (ignoreBlack && isBlack)) {
                                    continue; // Keep existing pixel
                                }

                                // Apply the new pixel
                                this.project.gridData[y][x] = newVal;
                            }
                        }
                    } else {
                        // Standard overwrite - replace everything
                        this.project.gridData = result.grid;
                        if (result.palette && quantize) {
                            this.project.palette = result.palette;
                            this.project.currentColorIndex = 1;
                            if (this.gridInteraction) {
                                this.gridInteraction.setColor(1);
                            }
                        }
                    }
                } else {
                    // OVERLAY LOGIC
                    const oldGrid = this.project.gridData;
                    const newGrid = result.grid;
                    const resultPalette = result.palette;

                    // 1. Merge Palettes - ENFORCE: Black always at index 1
                    const colorMap = new Map();
                    resultPalette.forEach((c, i) => {
                        const existingIdx = this.project.palette.findIndex(p => p.hex.toLowerCase() === c.hex.toLowerCase());
                        if (existingIdx !== -1) {
                            colorMap.set(i, existingIdx);
                        } else {
                            // Check if this is black and palette has room at index 1
                            const isBlack = c.hex.toLowerCase() === MASTER_PALETTE[1].hex.toLowerCase();
                            const hasBlackAtIndex1 = this.project.palette.length > 1 &&
                                this.project.palette[1].hex.toLowerCase() === MASTER_PALETTE[1].hex.toLowerCase();

                            if (isBlack && !hasBlackAtIndex1 && this.project.palette.length >= 1) {
                                // Insert black at index 1, shifting other colors
                                const newColor = {
                                    id: `color_${Date.now()}_${i} `,
                                    name: c.name,
                                    hex: c.hex,
                                    number: 1,
                                    letter: '1',
                                    isVisible: true
                                };

                                // Shift existing colors and update their numbers/letters
                                this.project.palette.splice(1, 0, newColor);
                                for (let idx = 2; idx < this.project.palette.length; idx++) {
                                    this.project.palette[idx].number = idx;
                                    this.project.palette[idx].letter = idx === 1 ? '1' : String.fromCharCode(65 + (idx - 2));
                                }

                                // Update gridData to shift indices
                                for (let y = 0; y < this.project.gridData.length; y++) {
                                    for (let x = 0; x < this.project.gridData[y].length; x++) {
                                        if (this.project.gridData[y][x] >= 1) {
                                            this.project.gridData[y][x]++;
                                        }
                                    }
                                }

                                colorMap.set(i, 1);
                            } else {
                                // Standard append for non-black colors
                                const nextNumber = this.project.palette.length + 1;
                                const nextLabel = nextNumber <= 9 ? nextNumber.toString() : String.fromCharCode(65 + (nextNumber - 10));
                                const newColor = {
                                    id: `color_${Date.now()}_${i} `,
                                    name: c.name,
                                    hex: c.hex,
                                    number: nextNumber,
                                    letter: nextLabel,
                                    isVisible: true
                                };
                                this.project.palette.push(newColor);
                                colorMap.set(i, this.project.palette.length - 1);
                            }
                        }
                    });

                    // 2. Selective Merge Data
                    for (let y = 0; y < height; y++) {
                        for (let x = 0; x < width; x++) {
                            const newVal = newGrid[y][x];
                            const mappedIdx = colorMap.get(newVal) ?? 0;
                            const newHex = this.project.palette[mappedIdx].hex.toLowerCase();

                            // Check transparency flags
                            const isWhite = newHex === '#ffffff';
                            const isBlack = newHex === MASTER_PALETTE[1].hex.toLowerCase();

                            // Skip if White and ignoreWhite is checked
                            if (ignoreWhite && isWhite) {
                                continue;
                            }

                            // Skip if Black and ignoreBlack is checked
                            if (ignoreBlack && isBlack) {
                                continue;
                            }

                            // Apply the pixel
                            this.project.gridData[y][x] = mappedIdx;
                        }
                    }
                }

                // 5. Final Normalization (Ensure no nulls/undefined/strings)
                this.normalizeGridData();

                this.renderColorPalette();
                this.pixelGrid.render();
                this.updateCurrentColor();

                // Re-enable UI
                document.body.style.cursor = 'default';
                this.isProcessingImage = false;
                console.log('[Editor] Image import complete.');

            } else {
                console.warn('[Editor] Image processing returned no result.');
                this.isProcessingImage = false;
                document.body.style.cursor = 'default';
            }
        } catch (error) {
            console.error('Image Import Error:', error);
            alert('Failed to process image. Please try again.');
            this.isProcessingImage = false;
            document.body.style.cursor = 'default';
        }
    }

    /**
     * Detect the design grid bounding box in a full nonogram puzzle image.
     * Looks for the gray corner block (top-left) to find where the design starts.
     * Returns { gridX, gridY, gridW, gridH } or null.
     */
    _detectNonogramGrid(pixels, imgW, imgH) {
        // Step 1: Check if top-left area is a gray block.
        // Sample a few pixels in (e.g., 3% or max 5px) to avoid border/white space
        const sampleX = Math.min(5, Math.floor(imgW * 0.03));
        const sampleY = Math.min(5, Math.floor(imgH * 0.03));
        const sIdx = (sampleY * imgW + sampleX) * 4;
        const sR = pixels[sIdx], sG = pixels[sIdx + 1], sB = pixels[sIdx + 2];

        // Gray means R≈G≈B and in the mid-range (not white, not black)
        const isGray = Math.abs(sR - sG) < 30 && Math.abs(sG - sB) < 30 &&
            sR > 100 && sR < 240;

        if (!isGray) {
            console.log('[GridDetect] No gray corner block found.');
            return null;
        }

        console.log(`[GridDetect] Gray block detected at (${sampleX},${sampleY}): rgb(${sR},${sG},${sB})`);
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

        console.log(`[GridDetect] Gray block bounds: right=${grayRight}, bottom=${grayBottom}`);

        if (grayRight < 10 || grayBottom < 10) {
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

        const area = {
            gridX: grayRight,
            gridY: grayBottom,
            gridW: gridRight - grayRight,
            gridH: gridBottom - grayBottom
        };

        console.log(`[GridDetect] Design grid area: ${area.gridW}x${area.gridH} at (${area.gridX},${area.gridY})`);
        return area;
    }

    async handleNonogramImageImport(file) {
        try {
            const img = await this.imageProcessor.loadImage(file);
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            const pixels = ctx.getImageData(0, 0, img.width, img.height).data;

            const area = this._detectNonogramGrid(pixels, img.width, img.height);
            if (!area) {
                alert('No Nonogram puzzle detected in this image. Please ensure the top-left gray square is visible.');
                return;
            }

            // SEAMLESS: Use current sidebar input values instead of prompting
            const widthInput = document.getElementById('gridWidthInput');
            const heightInput = document.getElementById('gridHeightInput');

            const cols = widthInput ? parseInt(widthInput.value) : parseInt(this.project.gridSize.split('x')[0]);
            const rows = heightInput ? parseInt(heightInput.value) : parseInt(this.project.gridSize.split('x')[1]);

            if (isNaN(cols) || isNaN(rows)) {
                alert('Invalid grid size in sidebar. Please check Width and Height.');
                return;
            }

            console.log(`[Editor] Seamless Nonogram Import: Using ${cols}x${rows} from sidebar/project.`);

            // Final check: if project size actually differs from what we're about to import
            const currentSize = `${cols}x${rows}`;
            if (currentSize !== this.project.gridSize) {
                this.changeGridSize(currentSize);
            }

            // Extract the grid using ImageProcessor
            const result = this.imageProcessor.extractGridFromArea(pixels, img.width, img.height, area, cols, rows);

            if (this.gridInteraction) this.gridInteraction.saveState();

            this.project.gridData = result.grid;
            this.project.palette = result.palette;

            this.renderColorPalette();
            this.pixelGrid.render();
            this.save(true);

            console.log(`[Editor] Successfully imported ${cols}x${rows} Nonogram from image.`);
        } catch (e) {
            console.error('[Editor] Nonogram Image Import Error:', e);
            alert('Failed to import Nonogram image: ' + e.message);
        }
    }

    async showNonogramImportModal() {
        const overlay = document.getElementById('importNonogramOverlay');
        const listContainer = document.getElementById('nonogramProjectList');

        if (!overlay || !listContainer) return;

        overlay.classList.remove('hidden');
        listContainer.innerHTML = '<p class="text-muted">Loading nonogram projects...</p>';

        try {
            // Ensure storage is initialized
            if (!storage.db) await storage.init();

            // 1. Fetch ALL folders and ALL collections/projects across all workspaces
            const [folders, collections, legacyProjects] = await Promise.all([
                storage._getAllFromStore('folders'),
                storage._getAllFromStore('collections'),
                storage._getAllFromStore('projects')
            ]);

            // 2. Combine and Filter for nonogram projects
            const nonogramProjects = [
                ...collections.filter(item => (item.type === 'nonogram' || item.workspaceType === 'nonogram')),
                ...legacyProjects.filter(item => item.type === 'nonogram')
            ];

            // 3. Organization Map: folderId -> projects[]
            const folderMap = new Map();
            const unsortedProjects = [];

            // Initialize map with all folders
            folders.forEach(f => folderMap.set(f.id, { name: f.name, projects: [] }));

            // Sort projects into folders
            nonogramProjects.forEach(proj => {
                if (proj.folderId && folderMap.has(proj.folderId)) {
                    folderMap.get(proj.folderId).projects.push(proj);
                } else {
                    unsortedProjects.push(proj);
                }
            });

            listContainer.innerHTML = '';

            if (nonogramProjects.length === 0) {
                listContainer.innerHTML = '<p class="text-muted" style="text-align: center; padding: 2rem;">No nonogram projects found.</p>';
                return;
            }

            // 4. Render Folders with Projects
            for (const [folderId, data] of folderMap.entries()) {
                if (data.projects.length === 0) continue;

                const folderGroup = document.createElement('div');
                folderGroup.className = 'import-folder-group';

                folderGroup.innerHTML = `
                    <div class="import-folder-title">
                        <svg class="import-folder-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                            <polyline points="6 9 12 15 18 9"></polyline>
                        </svg>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                        </svg>
                        <span>${data.name}</span>
                    </div>
                    <div class="import-folder-contents"></div>
                `;

                const titleEl = folderGroup.querySelector('.import-folder-title');
                titleEl.onclick = () => folderGroup.classList.toggle('collapsed');

                const contents = folderGroup.querySelector('.import-folder-contents');
                data.projects.forEach(proj => {
                    const item = this.createImportProjectItem(proj);
                    contents.appendChild(item);
                });

                listContainer.appendChild(folderGroup);
            }

            // 5. Render Unsorted Projects
            if (unsortedProjects.length > 0) {
                const unsortedGroup = document.createElement('div');
                unsortedGroup.className = 'import-folder-group unsorted';

                unsortedGroup.innerHTML = `
                    <div class="import-folder-title">
                        <svg class="import-folder-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                            <polyline points="6 9 12 15 18 9"></polyline>
                        </svg>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                            <line x1="9" y1="3" x2="9" y2="21"></line>
                        </svg>
                        <span>Unsorted / Legacy</span>
                    </div>
                    <div class="import-folder-contents"></div>
                `;

                const titleEl = unsortedGroup.querySelector('.import-folder-title');
                titleEl.onclick = () => unsortedGroup.classList.toggle('collapsed');

                const contents = unsortedGroup.querySelector('.import-folder-contents');
                unsortedProjects.forEach(proj => {
                    const item = this.createImportProjectItem(proj);
                    contents.appendChild(item);
                });

                listContainer.appendChild(unsortedGroup);
            }

        } catch (error) {
            console.error('[Editor] Failed to load nonogram projects:', error);
            listContainer.innerHTML = '<p class="text-danger">Failed to load projects. Check console.</p>';
        }
    }

    createImportProjectItem(proj) {
        const item = document.createElement('div');
        item.className = 'import-project-item';

        const thumb = proj.thumbnail || '';
        const name = proj.name || proj.workspaceName || 'Untitled Project';
        const size = proj.gridSize || 'Unknown size';
        const date = proj.lastModified ? new Date(proj.lastModified).toLocaleDateString() : 'Unknown date';

        item.innerHTML = `
            <div class="import-project-thumb">
                ${thumb ? `<img src="${thumb}" alt="${name}">` : `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity: 0.3"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect></svg>`}
            </div>
            <div class="import-project-info">
                <div class="import-project-name">${name}</div>
                <div class="import-project-meta">${size} • ${date}</div>
            </div>
        `;

        item.onclick = (e) => {
            e.stopPropagation();
            if (confirm(`Import design from "${name}"?\nThis will resize your current grid to ${size}.`)) {
                this.importNonogramProject(proj);
                document.getElementById('importNonogramOverlay')?.classList.add('hidden');
            }
        };

        return item;
    }

    async importNonogramProject(proj) {
        if (!proj.gridData) {
            alert('Selected project has no grid data.');
            return;
        }

        // Apply grid size
        if (proj.gridSize && proj.gridSize !== this.project.gridSize) {
            this.changeGridSize(proj.gridSize);
        }

        const { width, height } = this.project.getGridDimensions();

        // ── Detect colour nonogram ───────────────────────────────────
        // A nonogram is "colour" if it has isColorMode set, OR its palette has
        // more than 2 entries (background + at least two distinct fill colours).
        const nonoPalette = proj.palette || [];
        const isColorNonogram = proj.isColorMode === true || nonoPalette.length > 2;

        if (isColorNonogram && nonoPalette.length > 1) {
            // ── Colour import path ──────────────────────────────────
            console.log(`[Editor] Colour nonogram detected with ${nonoPalette.length} palette entries. Importing with full colour fidelity.`);

            // 1. Build the pixel-editor palette from the nonogram palette,
            //    normalising to the expected { id, name, hex, number, letter, isVisible } shape.
            const ts = Date.now();
            this.project.palette = nonoPalette.map((entry, i) => ({
                id:        entry.id        || `color_${ts}_${i}`,
                name:      entry.name      || `Color ${i + 1}`,
                hex:       entry.hex       || '#FFFFFF',
                number:    entry.number    !== undefined ? entry.number : i,
                letter:    entry.letter    || (i === 0 ? 'X' : (i === 1 ? '1' : String.fromCharCode(63 + i))),
                isVisible: entry.isVisible !== undefined ? entry.isVisible : true,
            }));

            // Ensure palette is unpinned so colours show correctly
            this.project.palettePinned = false;

            // 2. Transfer the grid data, preserving colour indices verbatim.
            //    Nonogram index 0 = background (maps to pixel index 0).
            //    Any index > 0 maps directly to the same pixel palette index.
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    const row = proj.gridData[y];
                    const val = row ? (parseInt(row[x], 10) || 0) : 0;
                    this.project.setPixel(x, y, val);
                }
            }

            // 3. Set active colour to the first fill colour (index 1) after import
            this.project.currentColorIndex = 1;

        } else {
            // ── Black-and-white import path (original behaviour) ────
            let colorIdx = this.project.currentColorIndex;
            if (colorIdx === 0) colorIdx = 1;

            console.log(`[Editor] B&W nonogram import: using color index ${colorIdx}.`);

            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    const row = proj.gridData[y];
                    if (!row) {
                        this.project.setPixel(x, y, 0);
                        continue;
                    }
                    const val = row[x];
                    const isFilled = val == 1 || val === true || (typeof val === 'number' && val > 0);
                    this.project.setPixel(x, y, isFilled ? colorIdx : 0);
                }
            }
        }

        this.project.updatedAt = new Date().toISOString();

        // 4. Re-render palette UI, grid, and save
        this.renderColorPalette();
        this.selectColor(this.project.currentColorIndex);
        this.pixelGrid?.render();
        this.save(true);

        // Close modal
        document.getElementById('importNonogramOverlay')?.classList.add('hidden');

        console.log(`[Editor] Imported nonogram "${proj.name}" (${proj.gridSize})`);
    }

    async resampleSelection() {
        if (!this.lastImportedFile) {
            alert('No reference image found. Please import an image first.');
            return;
        }

        if (!this.gridInteraction?.selectionManager?.hasSelection()) {
            alert('Please select an area on the grid first.');
            return;
        }

        console.log('[Editor] Resampling selected area...');
        const btn = document.getElementById('resampleSelectionBtn');
        const originalHtml = btn.innerHTML;

        try {
            btn.disabled = true;
            btn.innerHTML = '⌛ Processing...';

            const { width, height } = this.project.getGridDimensions();
            const ditherMode = document.getElementById('ditherMode')?.value || 'none';
            const clarity = parseInt(document.getElementById('clarityThreshold').value);
            const quantize = true;
            const maxColors = 16;

            // 1. Process the whole image with CURRENT UI settings
            const result = await this.imageProcessor.processImage(this.lastImportedFile, {
                width,
                height,
                palette: this.project.palette,
                quantize,
                ditherMode,
                clarity,
                maxColors
            });

            if (result && result.grid) {
                // 2. Save state for Undo
                this.gridInteraction.saveState();

                // 3. Apply ONLY to selected pixels
                const selectedPixels = this.gridInteraction.selectionManager.selectedPixels;
                let updateCount = 0;

                selectedPixels.forEach(key => {
                    const [x, y] = key.split(',').map(Number);
                    if (y < result.grid.length && x < result.grid[y].length) {
                        this.project.setPixel(x, y, result.grid[y][x]);
                        updateCount++;
                    }
                });

                console.log(`[Editor] Resampled ${updateCount} pixels in selection.`);

                // 4. Final Normalization & Render
                this.normalizeGridData();
                this.renderColorPalette();
                this.pixelGrid.render();
                this.save(true);

                // Success Feedback
                btn.innerHTML = '✅ Done!';
                setTimeout(() => {
                    btn.innerHTML = originalHtml;
                    btn.disabled = false;
                }, 1500);
            }
        } catch (error) {
            console.error('Resample Error:', error);
            alert('Failed to resample selection.');
            btn.innerHTML = originalHtml;
            btn.disabled = false;
        }
    }

    /**
     * Ensures all grid cells are valid numbers (0-255).
     * Converts null/undefined/"0" to 0.
     */
    normalizeGridData() {
        if (!this.project) return;

        // Reconstruct if somehow still missing
        if (!this.project.gridData) {
            console.warn('[Editor] Grid data missing in normalization! Reconstructing...');
            this.project.gridData = this.project.createEmptyGrid();
        }

        const { width, height } = this.project.getGridDimensions();

        for (let y = 0; y < height; y++) {
            // Row safety
            if (!this.project.gridData[y]) {
                this.project.gridData[y] = new Array(width).fill(0);
                continue;
            }

            for (let x = 0; x < width; x++) {
                const val = this.project.gridData[y][x];
                if (val === null || val === undefined || val === "") {
                    this.project.gridData[y][x] = 0;
                } else if (typeof val === 'string') {
                    this.project.gridData[y][x] = parseInt(val, 10) || 0;
                }
            }
        }
    }
}

// Initialize editor
const editorInstance = new Editor();

// Final Fail-Safe: Global listener for the Nonogram Import button
document.addEventListener('click', (e) => {
    const btn = e.target.closest('#importNonogramBtn');
    if (btn) {
        e.preventDefault();
        e.stopPropagation();
        console.log('[Global] Nonogram Import button intercepted');
        editorInstance.showNonogramImportModal();
    }
});
