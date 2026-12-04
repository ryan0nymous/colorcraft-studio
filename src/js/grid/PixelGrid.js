// Pixel Grid Renderer - Canvas-based pixel grid with zoom and pan
export class PixelGrid {
    constructor(canvas, project) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.project = project;

        // Grid dimensions
        const { width, height } = project.getGridDimensions();
        this.gridWidth = width;
        this.gridHeight = height;

        // Rendering settings
        this.pixelSize = 20; // Base pixel size
        this.zoom = 1;
        this.minZoom = 0.1;
        this.maxZoom = 5;
        this.showGrid = true;
        this.showColors = project.showColors !== undefined ? project.showColors : true;
        this.showNumbers = project.showNumbers !== undefined ? project.showNumbers : true;
        this.grayscaleMode = project.grayscaleMode !== undefined ? project.grayscaleMode : false;

        // Pan offset
        this.offsetX = 0;
        this.offsetY = 0;
        this.setupCanvas();
        this.setupEventListeners();
        this.syncGrayscaleFilter();
    }

    syncGrayscaleFilter() {
        if (this.canvas) {
            this.canvas.style.filter = this.grayscaleMode ? 'grayscale(100%)' : 'none';
        }
    }

    setupEventListeners() {
        // Panning state
        this.isPanning = false;
        this.panStartX = 0;
        this.panStartY = 0;
        this.panOffsetX = 0;
        this.panOffsetY = 0;

        // Mouse wheel zoom
        this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();

            // Zoom in/out based on wheel direction
            if (e.deltaY < 0) {
                // Scroll up = zoom in
                this.zoomIn();
            } else {
                // Scroll down = zoom out
                this.zoomOut();
            }

            // Notify editor of zoom change
            if (this.onZoomChange) {
                this.onZoomChange(this.zoom);
            }
        });

        // Middle mouse button panning
        this.canvas.addEventListener('mousedown', (e) => {
            if (e.button === 1) { // Middle mouse button
                e.preventDefault();
                this.isPanning = true;
                this.panStartX = e.clientX;
                this.panStartY = e.clientY;
                this.canvas.style.cursor = 'grabbing';
            }
        });

        this.canvas.addEventListener('mousemove', (e) => {
            // Handle panning
            if (this.isPanning) {
                const deltaX = e.clientX - this.panStartX;
                const deltaY = e.clientY - this.panStartY;

                this.panOffsetX += deltaX;
                this.panOffsetY += deltaY;

                this.panStartX = e.clientX;
                this.panStartY = e.clientY;

                this.updateTransform();
            } else {
                // Update cursor based on position
                this.updateCursor(e);
            }
        });

        this.canvas.addEventListener('mouseup', (e) => {
            if (e.button === 1) {
                this.isPanning = false;
                this.updateCursor(e);
            }
        });

        this.canvas.addEventListener('mouseleave', () => {
            this.isPanning = false;
            this.canvas.style.cursor = 'default';
        });
    }

    updateCursor(e) {
        // Check if cursor is over the grid
        const rect = this.canvas.getBoundingClientRect();
        const mouseX = (e.clientX - rect.left) / this.zoom;
        const mouseY = (e.clientY - rect.top) / this.zoom;

        // Check if within grid bounds
        const isOverGrid = mouseX >= this.layout.gridX &&
            mouseX <= this.layout.gridX + this.layout.gridWidth &&
            mouseY >= this.layout.gridY &&
            mouseY <= this.layout.gridY + this.layout.gridHeight;

        this.canvas.style.cursor = isOverGrid ? 'crosshair' : 'default';
    }

    setupCanvas() {
        const kdp = this.project.getKDPSettings();
        const dpi = 96; // Base logical DPI
        this.dpr = window.devicePixelRatio || 1;

        const baseWidth = kdp.bleedWidth * dpi;
        const baseHeight = kdp.bleedHeight * dpi;

        // Set physical dimensions
        this.canvas.width = baseWidth * this.dpr;
        this.canvas.height = baseHeight * this.dpr;

        // Set CSS dimensions
        this.canvas.style.width = `${baseWidth}px`;
        this.canvas.style.height = `${baseHeight}px`;

        // Store layout dimensions for rendering
        // Store layout dimensions for rendering
        this.layout = {
            safeX: (kdp.bleed + kdp.marginLeft) * dpi,
            safeY: (kdp.bleed + kdp.marginTop) * dpi,
            safeWidth: kdp.safeWidth * dpi,
            safeHeight: kdp.safeHeight * dpi,
            titleHeight: 0,
            footerHeight: 0,
            legendWidth: 0,
            spacing: 0
        };

        // Calculate grid dimensions - use all available space
        const availableWidth = this.layout.safeWidth;
        const availableHeight = this.layout.safeHeight;

        // Calculate grid dimensions - apply staggering overhead for circles
        const shape = this.project.shape || 'square';
        const horizontalCells = shape === 'circle' ? this.gridWidth + 0.5 : this.gridWidth;

        this.pixelSize = Math.min(availableWidth / horizontalCells, availableHeight / this.gridHeight);

        const gridWidth = horizontalCells * this.pixelSize;
        const gridHeight = this.gridHeight * this.pixelSize;

        // Position grid
        const gutterEnabled = this.project.binderGutter;
        const minimumGutter = 0.25 * dpi; // Force at least 0.25" for binder rings if enabled

        if (gutterEnabled) {
            // Flush grid to the right margin to maximize left gutter for binding
            const maxOffset = this.layout.safeWidth - gridWidth;
            this.layout.gridX = this.layout.safeX + Math.max(minimumGutter, maxOffset);
        } else {
            // Center grid on page width normally
            this.layout.gridX = this.layout.safeX + (this.layout.safeWidth - gridWidth) / 2;
        }

        this.layout.legendX = 0; // No legend
        this.layout.legendWidth = 0;

        this.layout.gridY = this.layout.safeY;
        this.layout.gridWidth = gridWidth;
        this.layout.gridHeight = gridHeight;

        // Apply zoom transform
        this.updateTransform();
    }

    updateTransform() {
        // Use CSS transform for zoom and pan
        // This allows the canvas to be properly centered by flexbox
        this.canvas.style.transform = `translate(${this.panOffsetX}px, ${this.panOffsetY}px) scale(${this.zoom})`;
    }

    render() {
        // Reset transform and account for DPR
        this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

        const logicalWidth = this.canvas.width / this.dpr;
        const logicalHeight = this.canvas.height / this.dpr;

        // 1. Fill entire canvas with DARK GREY (this is the print area/page itself)
        this.ctx.fillStyle = '#222222'; // Dark grey for contrast against black pixels
        this.ctx.fillRect(0, 0, logicalWidth, logicalHeight);

        // 2. Draw pixels in grid area
        if (this.project && this.project.gridData) {
            for (let y = 0; y < this.gridHeight; y++) {
                for (let x = 0; x < this.gridWidth; x++) {
                    this.drawPixel(x, y);
                }
            }
        }

        // Draw grid lines (White)
        if (this.showGrid) {
            this.drawGridLines();
        }

        // Draw Floating Selection (Lift & Stamp)
        this.drawFloatingPixels();

        // Draw Selection Overlay
        this.drawSelection(this.project.selectionManager);

        // Draw Drag Selection Box
        if (this.dragSelectionBox) {
            this.drawDragSelectionBox();
        }

        // Draw Preview Pixels (for Shape Tool, etc.)
        if (this.previewPixels && this.previewPixels.length > 0) {
            this.drawPreviewPixels();
        }
    }

    toggleGrayscale() {
        this.grayscaleMode = !this.grayscaleMode;
        this.syncGrayscaleFilter();
        this.render();
        return this.grayscaleMode;
    }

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
        this.floatingOriginX = x; // Grid coordinates
        this.floatingOriginY = y;
    }

    drawFloatingPixels() {
        if (!this.floatingBuffer || !this.project || !this.project.palette) return;

        // Draw floating pixels
        this.floatingBuffer.forEach(p => {
            // Calculate absolute position
            // Origin (Grid Coord) + Relative (Offset)
            const gridX = this.floatingOriginX + p.relX;
            const gridY = this.floatingOriginY + p.relY;

            const { x: posX, y: posY } = this.getPixelPosition(gridX, gridY);

            // Get Color
            const color = this.project.palette[p.colorIndex];
            if (color && color.isVisible !== false) {
                this.ctx.fillStyle = color.hex;

                // Handle shapes for floating buffer too!
                const shape = this.project.shape || 'square';
                if (shape === 'square') {
                    this.ctx.fillRect(posX, posY, this.pixelSize, this.pixelSize);
                } else if (shape === 'circle') {
                    const cx = posX + this.pixelSize / 2;
                    const cy = posY + this.pixelSize / 2;
                    const r = (this.pixelSize / 2) * 0.9;
                    this.ctx.beginPath();
                    this.ctx.arc(cx, cy, r, 0, Math.PI * 2);
                    this.ctx.fill();
                }
            }
        });
    }

    drawPreviewPixels() {
        if (!this.project || !this.project.palette) return;

        const colorIndex = this.project.currentColorIndex;
        const color = this.project.palette[colorIndex];
        if (!color) return;

        this.ctx.fillStyle = color.hex;
        const shape = this.project.shape || 'square';

        this.previewPixels.forEach(p => {
            const { x: posX, y: posY } = this.getPixelPosition(p.x, p.y);

            if (shape === 'square') {
                this.ctx.fillRect(posX, posY, this.pixelSize, this.pixelSize);
            } else if (shape === 'circle') {
                const cx = posX + this.pixelSize / 2;
                const cy = posY + this.pixelSize / 2;
                this.ctx.beginPath();
                this.ctx.arc(cx, cy, (this.pixelSize / 2) * 0.9, 0, Math.PI * 2);
                this.ctx.fill();
            }
        });
    }

    setSelectionBox(start, end) {
        this.dragSelectionBox = { start, end };
        this.render();
    }

    clearSelectionBox() {
        this.dragSelectionBox = null;
        this.render();
    }

    drawDragSelectionBox() {
        if (!this.dragSelectionBox || !this.dragSelectionBox.start || !this.dragSelectionBox.end) return;

        const { start, end } = this.dragSelectionBox;

        // Calculate grid bounds
        const x1 = Math.min(start.x, end.x);
        const y1 = Math.min(start.y, end.y);
        const x2 = Math.max(start.x, end.x);
        const y2 = Math.max(start.y, end.y);

        // Convert to canvas coordinates
        const startX = this.layout.gridX + (x1 * this.pixelSize);
        const startY = this.layout.gridY + (y1 * this.pixelSize);
        const width = ((x2 - x1) + 1) * this.pixelSize; // +1 to include the last pixel
        const height = ((y2 - y1) + 1) * this.pixelSize;

        this.ctx.save();
        this.ctx.strokeStyle = '#00FFFF'; // Cyan for drag box
        this.ctx.lineWidth = 1;
        this.ctx.setLineDash([2, 2]);
        this.ctx.strokeRect(startX, startY, width, height);

        // Optional: semi-transparent fill
        this.ctx.fillStyle = 'rgba(0, 255, 255, 0.1)';
        this.ctx.fillRect(startX, startY, width, height);

        this.ctx.restore();
    }

    drawSelection(selectionManager) {
        if (!selectionManager || !selectionManager.hasSelection()) return;

        this.ctx.save();
        this.ctx.strokeStyle = '#00FF00'; // Bright Green for visibility
        this.ctx.lineWidth = 2;
        this.ctx.setLineDash([4, 4]); // Dashed line

        selectionManager.selectedPixels.forEach(key => {
            const [x, y] = key.split(',').map(Number);

            const { x: posX, y: posY } = this.getPixelPosition(x, y);

            this.ctx.strokeRect(posX, posY, this.pixelSize, this.pixelSize);
        });

        this.ctx.restore();
    }

    // Draw a single pixel
    drawPixel(x, y) {
        if (!this.project || !this.project.gridData) return;

        let colorIndex = this.project.gridData[y]?.[x];

        // Defensive: default to index 0 (White Ink) if null or undefined
        if (colorIndex === null || colorIndex === undefined) {
            colorIndex = 0;
        }

        const { x: posX, y: posY } = this.getPixelPosition(x, y);

        const color = this.project.palette[colorIndex];
        if (!color) return;

        // 1. Draw Ink Fill
        let fillStyle = '#FFFFFF'; // Default to White Ink for empty cells (index 0)

        if (this.showColors && colorIndex >= 0 && color.isVisible !== false) {
            fillStyle = color.hex;
        }

        this.ctx.fillStyle = fillStyle;
        const shape = this.project.shape || 'square';

        if (shape === 'square') {
            // Add slight 0.5px overlap to prevent subpixel gaps
            this.ctx.fillRect(posX, posY, this.pixelSize + 0.5, this.pixelSize + 0.5);
        } else if (shape === 'circle') {
            const cx = posX + this.pixelSize / 2;
            const cy = posY + this.pixelSize / 2;
            const r = (this.pixelSize / 2) * 0.95;
            this.ctx.beginPath();
            this.ctx.arc(cx, cy, r, 0, Math.PI * 2);
            this.ctx.fill();
        }

        // 2. Draw Text (Number Overlay)
        if (this.showNumbers) {
            let label = color.number.toString();
            if (this.project.useLetters && color.number >= 10 && color.letter) {
                label = color.letter;
            }

            let textColor = '#666666';

            if (this.showColors && colorIndex > 0) {
                textColor = this.getContrastColor(color.hex);
            }

            this.ctx.fillStyle = textColor;
            this.ctx.font = `bold ${Math.floor(this.pixelSize * 0.55)}px sans-serif`;
            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';
            this.ctx.fillText(label, posX + this.pixelSize / 2, posY + this.pixelSize / 2);
        }
    }

    getContrastColor(hexColor) {
        const r = parseInt(hexColor.slice(1, 3), 16);
        const g = parseInt(hexColor.slice(3, 5), 16);
        const b = parseInt(hexColor.slice(5, 7), 16);
        const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        return luminance > 0.5 ? '#000000' : '#ffffff';
    }

    drawCircle(px, py, strokeWidth) {
        const centerX = px + (this.pixelSize / 2);
        const centerY = py + (this.pixelSize / 2);
        const radius = (this.pixelSize / 2) - strokeWidth;

        this.ctx.beginPath();
        this.ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
        this.ctx.fill();
    }


    drawGridLines() {

        const gridX = this.layout.gridX;
        const gridY = this.layout.gridY;
        const gridWidth = this.layout.gridWidth;
        const gridHeight = this.layout.gridHeight;

        this.ctx.lineWidth = (this.project.strokeWidth * 25) || 0.5;
        this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
        this.ctx.beginPath();

        for (let x = 1; x < this.gridWidth; x++) {
            if (x % 10 === 0) continue;
            const xPos = Math.round(gridX + (x * this.pixelSize)) + 0.5;
            this.ctx.moveTo(xPos, gridY);
            this.ctx.lineTo(xPos, gridY + gridHeight);
        }
        for (let y = 1; y < this.gridHeight; y++) {
            if (y % 10 === 0) continue;
            const yPos = Math.round(gridY + (y * this.pixelSize)) + 0.5;
            this.ctx.moveTo(gridX, yPos);
            this.ctx.lineTo(gridX + gridWidth, yPos);
        }
        this.ctx.stroke();

        this.ctx.lineWidth = 1.5;
        this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
        this.ctx.beginPath();

        for (let x = 10; x < this.gridWidth; x += 10) {
            const xPos = Math.round(gridX + (x * this.pixelSize)) + 0.5;
            this.ctx.moveTo(xPos, gridY);
            this.ctx.lineTo(xPos, gridY + gridHeight);
        }
        for (let y = 10; y < this.gridHeight; y += 10) {
            const yPos = Math.round(gridY + (y * this.pixelSize)) + 0.5;
            this.ctx.moveTo(gridX, yPos);
            this.ctx.lineTo(gridX + gridWidth, yPos);
        }
        this.ctx.stroke();
    }


    setZoom(newZoom) {
        this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, newZoom));
        this.updateTransform();
        this.render();
        return this.zoom;
    }

    zoomIn(factor = 1.2) {
        return this.setZoom(this.zoom * factor);
    }

    zoomOut(factor = 1.2) {
        return this.setZoom(this.zoom / factor);
    }

    toggleGrid() {
        this.showGrid = !this.showGrid;
        this.render();
        return this.showGrid;
    }

    getPixelPosition(x, y) {
        const shape = this.project.shape || 'square';
        let posX = this.layout.gridX + (x * this.pixelSize);
        let posY = this.layout.gridY + (y * this.pixelSize);

        // Apply staggered offset for circles
        if (shape === 'circle' && y % 2 !== 0) {
            posX += this.pixelSize / 2;
        }

        return { x: posX, y: posY };
    }

    screenToGrid(screenX, screenY) {
        const rect = this.canvas.getBoundingClientRect();
        const x = (screenX - rect.left) / this.zoom;
        const y = (screenY - rect.top) / this.zoom;

        const gridY = Math.floor((y - this.layout.gridY) / this.pixelSize);
        let localX = x - this.layout.gridX;

        // Account for staggered offset in hit detection
        const shape = this.project.shape || 'square';
        if (shape === 'circle' && gridY % 2 !== 0) {
            localX -= this.pixelSize / 2;
        }

        const gridX = Math.floor(localX / this.pixelSize);
        return { x: gridX, y: gridY };
    }

    isValidCoord(x, y) {
        return x >= 0 && x < this.gridWidth && y >= 0 && y < this.gridHeight;
    }

    updateGridSize(gridSize) {
        const [width, height] = gridSize.split('x').map(Number);
        this.gridWidth = width;
        this.gridHeight = height;
        this.setupCanvas();
        this.render();
    }
}

