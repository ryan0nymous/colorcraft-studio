export class SelectionManager {
    constructor(project, pixelGrid) {
        this.project = project;
        this.pixelGrid = pixelGrid;
        this.selectedPixels = new Set(); // Stores "x,y" strings
        this.clipboard = null;
        this.floatingBuffer = null;
        this.floatingOrigin = null; // {x, y}
        this.floatingOffset = null; // {x, y}
    }

    // --- Selection Management ---

    isSelected(x, y) {
        return this.selectedPixels.has(`${x},${y}`);
    }

    add(x, y) {
        // console.log('SelectionManager: Adding', x, y);
        this.selectedPixels.add(`${x},${y}`);
        this.pixelGrid.render();
    }

    remove(x, y) {
        // console.log('SelectionManager: Removing', x, y);
        this.selectedPixels.delete(`${x},${y}`);
        this.pixelGrid.render();
    }

    toggle(x, y) {
        if (this.isSelected(x, y)) {
            this.remove(x, y);
        } else {
            this.add(x, y);
        }
    }

    clear() {
        console.log('SelectionManager: Clearing');
        if (this.hasFloating()) {
            this.finishMovingSelection(); // Determine if we should stamp or just clear?
            // "Clear" usually means "Deselect". 
            // If I have floating pixels and I deselect, I expect them to land where they are.
        }
        this.selectedPixels.clear();
        this.pixelGrid.render();
    }

    reset() {
        console.log('SelectionManager: Resetting (Hard Clear)');
        this.selectedPixels.clear();
        this.floatingBuffer = null;
        this.floatingOrigin = null;
        this.floatingOffset = null;
        this.pixelGrid.setFloatingBuffer(null);
        // data checks?
    }

    hasSelection() {
        return this.selectedPixels.size > 0;
    }

    hasFloating() {
        return !!this.floatingBuffer;
    }

    isPointInFloating(x, y) {
        if (!this.floatingBuffer || !this.floatingOrigin) return false;

        // Check if x,y matches any pixel in the floating buffer (adjusted for current offset)
        const originX = this.floatingOrigin.x + (this.floatingOffset ? this.floatingOffset.x : 0);
        const originY = this.floatingOrigin.y + (this.floatingOffset ? this.floatingOffset.y : 0);

        return this.floatingBuffer.some(p => {
            const px = originX + p.relX;
            const py = originY + p.relY;
            return px === x && py === y;
        });
    }

    // --- Clipboard Operations ---

    copy() {
        console.log('SelectionManager: Copy requested');
        if (!this.hasSelection()) {
            console.warn('SelectionManager: Copy failed - No selection');
            return;
        }

        // 1. Calculate Bounding Box
        let minX = Infinity, minY = Infinity;
        this.selectedPixels.forEach(key => {
            const [x, y] = key.split(',').map(Number);
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
        });

        // 2. Store Selection Data
        this.clipboard = {
            width: 0,
            height: 0,
            pixels: []
        };

        this.selectedPixels.forEach(key => {
            const [x, y] = key.split(',').map(Number);
            const colorIndex = this.project.getPixel(x, y);

            if (colorIndex !== null) {
                this.clipboard.pixels.push({
                    relX: x - minX,
                    relY: y - minY,
                    colorIndex
                });
            }
        });

        console.log('SelectionManager: Copied', this.clipboard.pixels.length, 'pixels');
    }

    paste() {
        console.log('SelectionManager: Paste requested');
        if (!this.clipboard || this.clipboard.pixels.length === 0) {
            console.warn('SelectionManager: Paste failed - Empty clipboard');
            return;
        }

        // 1. Paste Position (Default to slight offset from top-left visible, or just 2,2 for now)
        // Ideally we'd paste at the center of the viewport, but we lack that context here.
        let startX = 2;
        let startY = 2;

        // If a selection exists, maybe paste near it?
        if (this.hasSelection()) {
            let minX = Infinity, minY = Infinity;
            this.selectedPixels.forEach(key => {
                const [x, y] = key.split(',').map(Number);
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
            });
            if (minX !== Infinity) {
                startX = minX + 2;
                startY = minY + 2;
            }
        }

        console.log('SelectionManager: Pasting at', startX, startY);

        // 2. Create Floating Buffer
        this.floatingBuffer = this.clipboard.pixels.map(p => ({
            relX: p.relX,
            relY: p.relY,
            colorIndex: p.colorIndex
        }));

        this.floatingOrigin = { x: startX, y: startY };
        this.floatingOffset = { x: 0, y: 0 };

        // 3. Clear current selection (we are entering floating state)
        this.selectedPixels.clear();

        // 4. Render Preview
        this.pixelGrid.setFloatingBuffer(this.floatingBuffer, startX, startY);
        this.pixelGrid.render();
    }

    // --- Floating Selection (Lift & Stamp) ---

    // 1. Lift: Start dragging, remove from grid (unless duplicating), put in buffer
    startMovingSelection(startX, startY, keepOriginal = false) {
        if (!this.hasSelection()) return;

        console.log(`SelectionManager: ${keepOriginal ? 'Duplicating' : 'Lifting'} pixels...`);
        this.floatingBuffer = [];
        this.floatingOrigin = { x: startX, y: startY }; // Original click position
        this.floatingOffset = { x: 0, y: 0 }; // Current drag delta

        // Lift pixels
        this.selectedPixels.forEach(key => {
            const [x, y] = key.split(',').map(Number);
            const colorIndex = this.project.getPixel(x, y);

            // Store relative to the start position (pivot)
            this.floatingBuffer.push({
                relX: x - startX,
                relY: y - startY,
                colorIndex
            });

            // Remove from grid immediately (LIFT) UNLESS we are duplicating
            if (!keepOriginal) {
                this.project.setPixel(x, y, 0); // Erase with White (index 0)
            }
        });

        // Clear grid selection (they are now floating)
        this.selectedPixels.clear();

        // Send to Grid for Rendering
        this.pixelGrid.setFloatingBuffer(this.floatingBuffer, startX, startY);
        this.pixelGrid.render();
    }

    // 2. Float: Update visual position without touching grid data
    updateMovingSelection(dx, dy) {
        if (!this.floatingBuffer) return;

        this.floatingOffset = { x: dx, y: dy };

        // Update Grid Renderer
        const currentX = this.floatingOrigin.x + dx;
        const currentY = this.floatingOrigin.y + dy;

        this.pixelGrid.setFloatingBuffer(this.floatingBuffer, currentX, currentY);
        this.pixelGrid.render();
    }

    // 3. Stamp: Commit buffer back to grid at final position
    finishMovingSelection() {
        if (!this.floatingBuffer) return;

        console.log('SelectionManager: Stamping pixels...');
        const newSelection = new Set();
        const originX = this.floatingOrigin.x + (this.floatingOffset ? this.floatingOffset.x : 0);
        const originY = this.floatingOrigin.y + (this.floatingOffset ? this.floatingOffset.y : 0);

        this.floatingBuffer.forEach(p => {
            const destX = originX + p.relX;
            const destY = originY + p.relY;

            // Only stamp if valid
            if (this.pixelGrid.isValidCoord(destX, destY)) {
                if (p.colorIndex !== null) {
                    this.project.setPixel(destX, destY, p.colorIndex);
                    newSelection.add(`${destX},${destY}`);
                }
            }
        });

        // Finalize
        this.selectedPixels = newSelection;
        this.floatingBuffer = null;
        this.floatingOrigin = null;
        this.floatingOffset = null;

        this.pixelGrid.setFloatingBuffer(null); // Clear preview
        this.pixelGrid.render();
    }

    // --- Legacy / Helper Operations ---

    deleteSelected() {
        if (!this.hasSelection()) return;
        this.selectedPixels.forEach(key => {
            const [x, y] = key.split(',').map(Number);
            this.project.setPixel(x, y, 0); // Erase (White)
        });
        this.clear();
    }

    moveSelection(dx, dy) {
        if (!this.hasSelection()) return;
        let minX = Infinity, minY = Infinity;
        this.selectedPixels.forEach(key => {
            const [x, y] = key.split(',').map(Number);
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
        });
        this.startMovingSelection(minX, minY);
        this.updateMovingSelection(dx, dy);
        this.finishMovingSelection();
    }

    // --- Transformations ---

    flipHorizontal() {
        if (!this.hasSelection() && !this.hasFloating()) return;

        // If not floating, lift first
        if (!this.hasFloating()) {
            this.moveSelection(0, 0); // Hack to lift and stamp? No, we need to stay floating or just flip in place.
            // Let's lift to floating, flip, then stamp?
            // Or just calculate in place.
            // Better: Lift to floating, flip floating buffer, keep floating.

            // Calculate bounds to determine pivot
            let minX = Infinity, minY = Infinity;
            this.selectedPixels.forEach(key => {
                const [x, y] = key.split(',').map(Number);
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
            });
            this.startMovingSelection(minX, minY);
        }

        if (!this.floatingBuffer) return;

        // Find bounds of floating buffer to determine "center" or width
        let minRelX = Infinity, maxRelX = -Infinity;
        this.floatingBuffer.forEach(p => {
            minRelX = Math.min(minRelX, p.relX);
            maxRelX = Math.max(maxRelX, p.relX);
        });

        const width = maxRelX - minRelX;

        // Flip: newRelX = width - (relX - minRelX) + minRelX
        //       = width - relX + 2*minRelX
        // Actually simplest: newRelX = minRelX + (maxRelX - relX)

        this.floatingBuffer.forEach(p => {
            p.relX = minRelX + (maxRelX - p.relX);
        });

        // Update Render
        // Re-use current origin/offset
        const currentX = this.floatingOrigin.x + (this.floatingOffset ? this.floatingOffset.x : 0);
        const currentY = this.floatingOrigin.y + (this.floatingOffset ? this.floatingOffset.y : 0);
        this.pixelGrid.setFloatingBuffer(this.floatingBuffer, currentX, currentY);
        this.pixelGrid.render();
    }

    flipVertical() {
        if (!this.hasSelection() && !this.hasFloating()) return;

        // If not floating, lift first
        if (!this.hasFloating()) {
            let minX = Infinity, minY = Infinity;
            this.selectedPixels.forEach(key => {
                const [x, y] = key.split(',').map(Number);
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
            });
            this.startMovingSelection(minX, minY);
        }

        if (!this.floatingBuffer) return;

        // Find bounds
        let minRelY = Infinity, maxRelY = -Infinity;
        this.floatingBuffer.forEach(p => {
            minRelY = Math.min(minRelY, p.relY);
            maxRelY = Math.max(maxRelY, p.relY);
        });

        // Flip
        this.floatingBuffer.forEach(p => {
            p.relY = minRelY + (maxRelY - p.relY);
        });

        // Update Render
        const currentX = this.floatingOrigin.x + (this.floatingOffset ? this.floatingOffset.x : 0);
        const currentY = this.floatingOrigin.y + (this.floatingOffset ? this.floatingOffset.y : 0);
        this.pixelGrid.setFloatingBuffer(this.floatingBuffer, currentX, currentY);
        this.pixelGrid.render();
    }

    duplicateSelection(offsetX = 1, offsetY = 1) {
        if (!this.hasSelection()) return;
        const newSelection = new Set();
        const duplicates = [];
        this.selectedPixels.forEach(key => {
            const [x, y] = key.split(',').map(Number);
            const colorIndex = this.project.getPixel(x, y);
            if (colorIndex !== null && colorIndex !== -1) {
                duplicates.push({ x: x + offsetX, y: y + offsetY, colorIndex });
            }
        });
        duplicates.forEach(d => {
            if (this.pixelGrid.isValidCoord(d.x, d.y)) {
                this.project.setPixel(d.x, d.y, d.colorIndex);
                newSelection.add(`${d.x},${d.y}`);
            }
        });
        this.selectedPixels = newSelection;
        this.pixelGrid.render();
    }
    rotate90() {
        if (!this.hasSelection() && !this.hasFloating()) return;

        // If not floating, lift first
        if (!this.hasFloating()) {
            let minX = Infinity, minY = Infinity;
            this.selectedPixels.forEach(key => {
                const [x, y] = key.split(',').map(Number);
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
            });
            this.startMovingSelection(minX, minY);
        }

        if (!this.floatingBuffer) return;

        // 1. Calculate Bounds
        let minRelX = Infinity, maxRelX = -Infinity;
        let minRelY = Infinity, maxRelY = -Infinity;

        this.floatingBuffer.forEach(p => {
            minRelX = Math.min(minRelX, p.relX);
            maxRelX = Math.max(maxRelX, p.relX);
            minRelY = Math.min(minRelY, p.relY);
            maxRelY = Math.max(maxRelY, p.relY);
        });

        const width = maxRelX - minRelX + 1;
        const height = maxRelY - minRelY + 1;

        // 2. Rotate Pixels (Clockwise)
        // New X = Height - 1 - Old Y (relative to bounding box)
        // New Y = Old X
        // We need to re-normalize to 0,0 first by subtracting minRelX/Y

        const newBuffer = this.floatingBuffer.map(p => {
            const normalizedX = p.relX - minRelX;
            const normalizedY = p.relY - minRelY;

            const rotatedX = (height - 1) - normalizedY;
            const rotatedY = normalizedX;

            return {
                relX: rotatedX, // New structure relative to 0,0
                relY: rotatedY,
                colorIndex: p.colorIndex
            };
        });

        this.floatingBuffer = newBuffer;

        // 3. Adjust Floating Origin to Center
        // Current Center:
        // CX = OriginX + OffsetX + minRelX + width/2
        // CY = OriginY + OffsetY + minRelY + height/2

        // We want New Center approx Old Center
        // New Center = NewOriginX + OffsetX + NewWidth/2

        const currentCenterX = (this.floatingOrigin.x + (this.floatingOffset ? this.floatingOffset.x : 0)) + minRelX + (width / 2);
        const currentCenterY = (this.floatingOrigin.y + (this.floatingOffset ? this.floatingOffset.y : 0)) + minRelY + (height / 2);

        // New Dimensions
        const newWidth = height;
        const newHeight = width;

        const newOriginX = currentCenterX - (newWidth / 2);
        const newOriginY = currentCenterY - (newHeight / 2);

        // Update Origin integers (floor)
        this.floatingOrigin = {
            x: Math.floor(newOriginX),
            y: Math.floor(newOriginY)
        };
        // Reset offset since we baked it into origin
        this.floatingOffset = { x: 0, y: 0 };


        // Update Render
        const currentX = this.floatingOrigin.x;
        const currentY = this.floatingOrigin.y;
        this.pixelGrid.setFloatingBuffer(this.floatingBuffer, currentX, currentY);
        this.pixelGrid.render();
    }
}
