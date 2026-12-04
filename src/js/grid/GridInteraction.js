import { SelectionManager } from '../interaction/SelectionManager.js';

// Grid Interaction Handler - Mouse/touch events, drawing tools, undo/redo
export class GridInteraction {
    constructor(canvas, pixelGrid, project) {
        this.canvas = canvas;
        this.pixelGrid = pixelGrid;
        this.project = project;

        // Selection Manager
        this.selectionManager = new SelectionManager(project, pixelGrid);
        this.project.selectionManager = this.selectionManager;

        // Current tool
        this.currentTool = 'paint';
        this.currentColorIndex = project.currentColorIndex !== undefined ? project.currentColorIndex : 1;

        this.currentShapeType = 'square'; // Default shape

        // Drawing state
        this.isDrawing = false;
        this.isDrawingShape = false; // New state for shape tool
        this.isSelecting = false; // New state for selection dragging
        this.isMovingSelection = false; // New state for moving selection
        this.lastX = null;
        this.lastY = null;
        this.lastDragX = null;
        this.lastDragY = null;

        // Undo/redo stacks
        this.undoStack = [];
        this.redoStack = [];
        this.maxHistorySize = 50;

        // Store bound handlers so they can be removed by destroy()
        this._onMouseDown  = (e) => this.handleMouseDown(e);
        this._onMouseMove  = (e) => this.handleMouseMove(e);
        this._onMouseUp    = () => this.handleMouseUp();
        this._onTouchStart = (e) => this.handleTouchStart(e);
        this._onTouchMove  = (e) => this.handleTouchMove(e);
        this._onContextMenu = (e) => e.preventDefault();

        this.setupEventListeners();
        this.setupKeyboardListeners();
    }

    /** Remove all event listeners — call before discarding this instance. */
    destroy() {
        this.canvas.removeEventListener('mousedown',   this._onMouseDown);
        this.canvas.removeEventListener('mousemove',   this._onMouseMove);
        this.canvas.removeEventListener('mouseup',     this._onMouseUp);
        this.canvas.removeEventListener('mouseleave',  this._onMouseUp);
        this.canvas.removeEventListener('touchstart',  this._onTouchStart);
        this.canvas.removeEventListener('touchmove',   this._onTouchMove);
        this.canvas.removeEventListener('touchend',    this._onMouseUp);
        this.canvas.removeEventListener('contextmenu', this._onContextMenu);
        if (this._onKeyDown) {
            document.removeEventListener('keydown', this._onKeyDown);
            this._onKeyDown = null;
        }
        this._destroyed = true;
    }

    setupEventListeners() {
        this.canvas.addEventListener('mousedown',   this._onMouseDown);
        this.canvas.addEventListener('mousemove',   this._onMouseMove);
        this.canvas.addEventListener('mouseup',     this._onMouseUp);
        this.canvas.addEventListener('mouseleave',  this._onMouseUp);
        this.canvas.addEventListener('touchstart',  this._onTouchStart);
        this.canvas.addEventListener('touchmove',   this._onTouchMove);
        this.canvas.addEventListener('touchend',    this._onMouseUp);
        this.canvas.addEventListener('contextmenu', this._onContextMenu);
    }

    setupKeyboardListeners() {
        this._onKeyDown = (e) => {
            if (this._destroyed) return;
            // Only fire when a selection or floating region exists
            if (!this.selectionManager.hasSelection() && !this.selectionManager.hasFloating()) return;

            // Prevent default scrolling for arrow keys
            if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                e.preventDefault();
            }

            switch (e.key) {
                case 'ArrowUp':    this.moveSelection(0, -1);  break;
                case 'ArrowDown':  this.moveSelection(0, 1);   break;
                case 'ArrowLeft':  this.moveSelection(-1, 0);  break;
                case 'ArrowRight': this.moveSelection(1, 0);   break;
                case 'Delete':
                case 'Backspace':  this.deleteSelection();     break;
                case 'd':
                case 'D':
                    if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.duplicateSelection(); }
                    break;
                case 'c':
                case 'C':
                    if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.selectionManager.copy(); }
                    break;
                case 'Escape':
                    this.selectionManager.clear();
                    this.cancelShape();
                    break;
            }
        };
        document.addEventListener('keydown', this._onKeyDown);
    }

    setShapeType(type) {
        this.currentShapeType = type;
    }

    calculateShapePixels(start, end, type) {
        const pixels = [];
        const x1 = Math.min(start.x, end.x);
        const y1 = Math.min(start.y, end.y);
        const x2 = Math.max(start.x, end.x);
        const y2 = Math.max(start.y, end.y);

        const width = x2 - x1 + 1;
        const height = y2 - y1 + 1;

        const cx = x1 + width / 2 - 0.5; // Center X
        const cy = y1 + height / 2 - 0.5; // Center Y

        // Helper to check bounds
        const addPixel = (x, y) => {
            if (this.pixelGrid.isValidCoord(x, y)) {
                pixels.push({ x, y });
            }
        };

        switch (type) {
            case 'square':
                for (let y = y1; y <= y2; y++) {
                    for (let x = x1; x <= x2; x++) {
                        addPixel(x, y);
                    }
                }
                break;

            case 'circle':
                // Ellipse equation: ((x-cx)/(w/2))^2 + ((y-cy)/(h/2))^2 <= 1
                for (let y = y1; y <= y2; y++) {
                    for (let x = x1; x <= x2; x++) {
                        const dx = (x - cx) / (width / 2);
                        const dy = (y - cy) / (height / 2);
                        if (dx * dx + dy * dy <= 1) {
                            addPixel(x, y);
                        }
                    }
                }
                break;


            case 'cross':
                // Vertical and Horizontal bars
                const wThird = width / 3;
                const hThird = height / 3;

                for (let y = y1; y <= y2; y++) {
                    for (let x = x1; x <= x2; x++) {
                        const distX = Math.abs(x - cx);
                        const distY = Math.abs(y - cy);

                        if (distX < width / 6 || distY < height / 6) {
                            addPixel(x, y);
                        }
                    }
                }
                break;

            case 'pyramid':
                // Triangle pointing up
                for (let y = y1; y <= y2; y++) {
                    for (let x = x1; x <= x2; x++) {
                        // Normalized Y from top (0) to bottom (1)
                        const ny = (y - y1) / (height - 1 || 1);
                        // At top (ny=0), width is 0. At bottom (ny=1), width is full.
                        const spread = ny * (width / 2);
                        if (Math.abs(x - cx) <= spread) {
                            addPixel(x, y);
                        }
                    }
                }
                break;
        }

        return pixels;
    }

    handleMouseDown(e) {
        if (this._destroyed) return;
        // IGNORE middle mouse button for tool interactions (reserved for panning)
        if (e.button === 1) return;

        const gridPos = this.pixelGrid.screenToGrid(e.clientX, e.clientY);
        if (!gridPos) return;
        const { x, y } = gridPos;

        // HANDLE PENDING SHAPE FIRST
        if (this.isShapePending) {
            // Click to Commit
            this.finalizeShape();
            this.isShapePending = false;
            this.shapeStart = null;
            this.shapeEnd = null;
            this.pixelGrid.clearPreviewPixels();
            return; // Consume the click
        }

        // Check if clicking inside an existing selection OR floating selection
        const isClickingSelection = this.selectionManager.isSelected(x, y);
        const isClickingFloating = this.selectionManager.isPointInFloating(x, y);

        if (this.currentTool === 'select' && !e.shiftKey && (isClickingSelection || isClickingFloating)) {
            // START DRAG MOVE (Lift/Move)
            console.log('GridInteraction: Drag Move Started');
            this.isMovingSelection = true;
            this.lastDragX = x;
            this.lastDragY = y;

            // Start Tracking Drag Start Position
            this.dragStartX = x;
            this.dragStartY = y;

            this.saveState(); // Save state before lifting

            if (isClickingSelection && !isClickingFloating) {
                // If it's a normal selection (not floating yet), LIFT IT
                // If Ctrl/Meta is pressed, DUPLICATE it (keep original)
                const shouldDuplicate = e.ctrlKey || e.metaKey;
                this.selectionManager.startMovingSelection(x, y, shouldDuplicate);
            }
            // If checking floating, we don't need to lift, just continue moving (handled in mousemove)

        } else if (this.pixelGrid.isValidCoord(x, y)) {
            if (e.shiftKey || this.currentTool === 'select') {
                // START SELECTION BOX
                this.isSelecting = true;
                this.selectionStart = { x, y };
                this.selectionEnd = { x, y };

                if (!e.shiftKey) {
                    // STAMP existing floating selection if any (handled by clear())
                    this.selectionManager.clear();
                }

                this.pixelGrid.setSelectionBox(this.selectionStart, this.selectionEnd);

            } else if (this.currentTool === 'shape') {
                // Shape Tool Logic - Start Dragging Preview
                this.isDrawingShape = true;
                this.shapeStart = { x, y };
                this.shapeEnd = { x, y };
                // No saveState yet - only on commit

                // Initial Preview
                const pixels = this.calculateShapePixels(this.shapeStart, this.shapeEnd, this.currentShapeType);
                this.pixelGrid.setPreviewPixels(pixels);

            } else {
                // DRAWING
                if (this.selectionManager.hasSelection()) {
                    this.selectionManager.clear();
                }

                this.isDrawing = true;
                this.saveState();

                // Smart Paint Logic
                if (this.currentTool === 'paint') {
                    const existingColor = this.project.getPixel(x, y);
                    // If clicking on a pixel of the SAME color, switch to verify/erase mode for this stroke
                    if (existingColor === this.currentColorIndex) {
                        this.smartPaintMode = 'erase';
                    } else {
                        this.smartPaintMode = 'paint';
                    }
                } else if (this.currentTool === 'x') {
                    const existing = this.project.getCell(x, y);
                    this.smartPaintMode = existing === 2 ? 'erase' : 'paint';
                }

                this.applyTool(x, y);
            }

            this.lastX = x;
            this.lastY = y;
        }
    }

    handleMouseMove(e) {
        if (this._destroyed) return;
        const gridPos = this.pixelGrid.screenToGrid(e.clientX, e.clientY);
        if (!gridPos) return;
        const { x, y } = gridPos;

        if (this.isMovingSelection) {
            // Calculate delta from START of drag
            const dx = x - this.dragStartX;
            const dy = y - this.dragStartY;

            // Allow moving even if "x,y" is invalid (off-screen dragging)
            this.selectionManager.updateMovingSelection(dx, dy);

        } else if (this.pixelGrid.isValidCoord(x, y)) {
            if (this.isSelecting) {
                if (x !== this.lastX || y !== this.lastY) {
                    this.selectionEnd = { x, y };
                    this.pixelGrid.setSelectionBox(this.selectionStart, this.selectionEnd);
                }
            } else if (this.isDrawingShape) {
                if (x !== this.lastX || y !== this.lastY) {
                    this.shapeEnd = { x, y };
                    const pixels = this.calculateShapePixels(this.shapeStart, this.shapeEnd, this.currentShapeType);
                    this.pixelGrid.setPreviewPixels(pixels);
                }
            } else if (this.isDrawing && (x !== this.lastX || y !== this.lastY)) {
                this.applyTool(x, y);
            }
            this.lastX = x;
            this.lastY = y;
        }
    }

    handleMouseUp() {
        this.isDrawing = false;
        this.isSelecting = false;

        if (this.isMovingSelection) {
            // STAMP
            this.selectionManager.finishMovingSelection();
            this.isMovingSelection = false;
        }

        this.lastDragX = null;
        this.lastDragY = null;

        if (this.isDrawingShape) {
            // STOP DRAWING (Resizing), ENTER PENDING STATE
            this.isDrawingShape = false;
            this.isShapePending = true;
            // Preview remains visible
        }

        // Finalize Selection Box
        if (this.selectionStart && this.selectionEnd && this.currentTool === 'select') {
            this.finalizeSelection();
            this.selectionStart = null;
            this.selectionEnd = null;
            this.pixelGrid.clearSelectionBox();
        }
    }

    finalizeSelection() {
        if (!this.selectionStart || !this.selectionEnd) return;

        const startX = Math.min(this.selectionStart.x, this.selectionEnd.x);
        const endX = Math.max(this.selectionStart.x, this.selectionEnd.x);
        const startY = Math.min(this.selectionStart.y, this.selectionEnd.y);
        const endY = Math.max(this.selectionStart.y, this.selectionEnd.y);

        let addedCount = 0;
        for (let y = startY; y <= endY; y++) {
            for (let x = startX; x <= endX; x++) {
                // Only select NON-EMPTY pixels
                const pixel = this.project.getPixel(x, y);
                if (pixel !== null && pixel !== undefined) {
                    this.selectionManager.add(x, y);
                    addedCount++;
                }
            }
        }
        console.log(`GridInteraction: Selected ${addedCount} pixels in box.`);
    }

    finalizeShape() {
        if (!this.shapeStart || !this.shapeEnd) return;

        this.saveState(); // Save before committing pixels

        const pixels = this.calculateShapePixels(this.shapeStart, this.shapeEnd, this.currentShapeType);

        pixels.forEach(p => {
            this.project.setPixel(p.x, p.y, this.currentColorIndex);
        });

        this.pixelGrid.render();
    }

    cancelShape() {
        if (this.isShapePending || this.isDrawingShape) {
            this.isShapePending = false;
            this.isDrawingShape = false;
            this.shapeStart = null;
            this.shapeEnd = null;
            this.pixelGrid.clearPreviewPixels();
        }
    }

    handleTouchStart(e) {
        e.preventDefault();
        const touch = e.touches[0];
        this.handleMouseDown({
            clientX: touch.clientX,
            clientY: touch.clientY,
            shiftKey: e.shiftKey
        });
    }

    handleTouchMove(e) {
        e.preventDefault();
        const touch = e.touches[0];
        this.handleMouseMove({
            clientX: touch.clientX,
            clientY: touch.clientY,
            shiftKey: e.shiftKey
        });
    }

    applyTool(x, y) {
        switch (this.currentTool) {
            case 'paint':
                this.paint(x, y);
                break;
            case 'erase':
                this.erase(x, y);
                break;
            case 'x':
                this.markX(x, y);
                break;
            case 'fill':
                this.fill(x, y);
                break;
            case 'eyedropper':
                this.eyedropper(x, y);
                break;
        }
    }

    paint(x, y) {
        if (this.smartPaintMode === 'erase') {
            this.project.setPixel(x, y, 0); // Use index 0 for erase
        } else {
            this.project.setPixel(x, y, this.currentColorIndex);
        }
        this.pixelGrid.render();
    }

    erase(x, y) {
        this.project.setCell(x, y, 0);
        this.pixelGrid.render();
    }

    markX(x, y) {
        // In pixel mode, we usually don't need 'X' marks, but let's keep it functional
        // as a toggle or secondary color if index 2 exists.
        const value = this.smartPaintMode === 'erase' ? 0 : 2;
        this.project.setPixel(x, y, value);
        this.pixelGrid.render();
    }

    fill(x, y) {
        const targetColorIndex = this.project.getPixel(x, y);
        const fillColorIndex = this.currentTool === 'x' ? 2 : this.currentColorIndex;

        if (targetColorIndex === fillColorIndex) return;

        // Flood fill algorithm
        const stack = [[x, y]];
        const visited = new Set();

        while (stack.length > 0) {
            const [cx, cy] = stack.pop();
            const key = `${cx},${cy}`;
            if (visited.has(key)) continue;
            if (!this.pixelGrid.isValidCoord(cx, cy)) continue;
            if (this.project.getPixel(cx, cy) !== targetColorIndex) continue;

            visited.add(key);
            this.project.setPixel(cx, cy, fillColorIndex);
            stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
        }
        this.pixelGrid.render();
    }

    eyedropper(x, y) {
        if (this.pixelGrid.viewMode === 'solve') return; // Eyedropper doesn't make sense in solve mode (b/w)
        const colorIndex = this.project.getPixel(x, y);
        if (colorIndex !== null && colorIndex !== undefined) {
            this.currentColorIndex = colorIndex;
            this.project.currentColorIndex = colorIndex;
            // Dispatch event to update UI
            window.dispatchEvent(new CustomEvent('colorChanged', { detail: { colorIndex } }));
        }
    }

    setTool(tool) {
        this.currentTool = tool;
        this.cancelShape(); // Cancel any pending shapes when switching tools
    }

    setColor(colorIndex) {
        this.currentColorIndex = colorIndex;
        this.project.currentColorIndex = colorIndex;
    }

    // --- Selection Operations Wrappers with Undo ---

    moveSelection(dx, dy) {
        this.saveState();
        this.selectionManager.moveSelection(dx, dy);
    }

    deleteSelection() {
        this.saveState();
        this.selectionManager.deleteSelected();
    }

    duplicateSelection() {
        this.saveState();
        this.selectionManager.duplicateSelection();
    }

    flipHorizontal() {
        this.saveState();
        this.selectionManager.flipHorizontal();
    }

    flipVertical() {
        this.saveState();
        this.selectionManager.flipVertical();
    }

    rotate90() {
        this.saveState();
        this.selectionManager.rotate90();
    }

    // Undo/Redo functionality
    saveState() {
        // Deep copy of grid data and palette
        const state = {
            grid: this.project.gridData.map(row => [...row]),
            palette: JSON.parse(JSON.stringify(this.project.palette))
        };
        this.undoStack.push(state);

        // Limit stack size
        if (this.undoStack.length > this.maxHistorySize) {
            this.undoStack.shift();
        }

        // Clear redo stack when new action is performed
        this.redoStack = [];
    }

    undo() {
        this.cancelShape(); // Cancel pending shape
        if (this.undoStack.length === 0) return false;

        // Save current state to redo stack
        const currentState = {
            grid: this.project.gridData.map(row => [...row]),
            palette: JSON.parse(JSON.stringify(this.project.palette))
        };
        this.redoStack.push(currentState);

        // Restore previous state
        const previousState = this.undoStack.pop();
        this.project.gridData = previousState.grid;
        // Restore palette if present (backward compatibility for old items in stack if any, though irrelevant on reload)
        if (previousState.palette) {
            this.project.palette = previousState.palette;
        }

        this.pixelGrid.render();
        return true;
    }

    redo() {
        this.cancelShape(); // Cancel pending shape
        if (this.redoStack.length === 0) return false;

        // Save current state to undo stack
        const currentState = {
            grid: this.project.gridData.map(row => [...row]),
            palette: JSON.parse(JSON.stringify(this.project.palette))
        };
        this.undoStack.push(currentState);

        // Restore next state
        const nextState = this.redoStack.pop();
        this.project.gridData = nextState.grid;
        if (nextState.palette) {
            this.project.palette = nextState.palette;
        }

        this.pixelGrid.render();
        return true;
    }

    canUndo() {
        return this.undoStack.length > 0;
    }

    canRedo() {
        return this.redoStack.length > 0;
    }
}
