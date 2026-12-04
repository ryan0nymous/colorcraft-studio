import { MASTER_PALETTE } from '../constants/Colors.js';

// Project data model
export class Project {
    constructor(options = {}) {
        this.id = options.id || this.generateId();
        this.name = options.name || 'Untitled Project';
        this.type = options.type || 'pixel'; // 'pixel' | 'vector' | 'nonogram'
        this.workspaceName = options.workspaceName || options.name || 'Untitled Workspace';
        this.workspaceType = options.workspaceType || this.type || 'pixel';
        this.createdAt = options.createdAt || new Date().toISOString();
        this.updatedAt = options.updatedAt || new Date().toISOString();
        this.collectionId = options.collectionId || null;
        this.workspaceId = options.workspaceId || null;
        this.folderId = options.folderId || null;

        // Grid settings
        this.gridSize = options.gridSize || '31x41';
        this.bookSize = options.bookSize || '8.5x11';
        this.shape = options.shape || 'square';

        // Ensure strokeWidth is numeric (default 0.02)
        const rawStrokeWidth = options.strokeWidth !== undefined ? parseFloat(options.strokeWidth) : 0.02;
        this.strokeWidth = rawStrokeWidth;

        // Color settings
        this.colorCount = options.colorCount || 2;
        this.showNumbers = options.showNumbers !== undefined ? options.showNumbers : true;
        this.showColors = options.showColors !== undefined ? options.showColors : true;
        this.useLetters = options.useLetters !== undefined ? options.useLetters : false;
        this.binderGutter = options.binderGutter !== undefined ? options.binderGutter : true;
        this.whitePageBackground = options.whitePageBackground !== undefined ? options.whitePageBackground : false;

        // Palette and grid data
        this.palette = options.palette || this.generateDefaultPalette();
        this.gridData = options.gridData || this.createEmptyGrid();

        // Live Source support
        this.sourceImage = options.sourceImage || null;
        this.clarity = options.clarity !== undefined ? options.clarity : 5;
        this.ditherMode = options.ditherMode || 'none';

        // Current state
        this.currentColorIndex = options.currentColorIndex !== undefined ? options.currentColorIndex : 1;
        this.palettePinned = options.palettePinned || false;
    }

    generateId() {
        return `project_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    generateDefaultPalette() {
        return [
            { id: 'color_0', name: 'White', hex: '#FFFFFF', number: 0, letter: '0', isVisible: false },
            { id: 'color_1', name: 'Midnight Black', hex: MASTER_PALETTE[1].hex, number: 1, letter: '1', isVisible: true }
        ];
    }

    createEmptyGrid() {
        const [width, height] = this.gridSize.split('x').map(Number);
        return Array(height).fill(null).map(() => Array(width).fill(null));
    }

    getGridDimensions() {
        const [width, height] = this.gridSize.split('x').map(Number);
        return { width, height };
    }

    getKDPSettings() {
        const bleed = 0.125;
        const marginTop = 0.5;
        const marginBottom = 0.5;
        const marginLeft = 0.875;
        const marginRight = 0.5;
        const [bookWidth, bookHeight] = this.bookSize.split('x').map(Number);
        return {
            bleed,
            margin: 0.375, // Legacy fallback
            marginTop,
            marginBottom,
            marginLeft,
            marginRight,
            trimWidth: bookWidth,
            trimHeight: bookHeight,
            bleedWidth: bookWidth + (2 * bleed),
            bleedHeight: bookHeight + (2 * bleed),
            safeWidth: bookWidth - marginLeft - marginRight,
            safeHeight: bookHeight - marginTop - marginBottom
        };
    }

    getCellsPerInch() {
        const { width, height } = this.getGridDimensions();
        const kdp = this.getKDPSettings();
        return {
            horizontal: width / kdp.safeWidth,
            vertical: height / kdp.safeHeight,
            average: ((width / kdp.safeWidth) + (height / kdp.safeHeight)) / 2
        };
    }

    static getMaxGridDimensions(bookSize) {
        // Safe dimensions calculation based on KDP margins
        const marginLeft = 0.875;
        const marginRight = 0.5;
        const marginTop = 0.5;
        const marginBottom = 0.5;
        const [bookWidth, bookHeight] = bookSize.split('x').map(Number);
        const safeWidth = bookWidth - marginLeft - marginRight;
        const safeHeight = bookHeight - marginTop - marginBottom;

        // 3mm minimum cell size
        const minCellInches = 3 / 25.4;
        
        return {
            width: Math.floor(safeWidth / minCellInches),
            height: Math.floor(safeHeight / minCellInches)
        };
    }

    static getRecommendedGridSizes(bookSize) {
        const maxDims = Project.getMaxGridDimensions(bookSize);
        const maxStr = `${maxDims.width}x${maxDims.height}`;
        
        if (bookSize === '8.5x11') {
            return [
                { value: '31x41', label: 'Large (31×41) — 6mm cells' },
                { value: '37x53', label: 'Medium (37×53) — 5mm cells' },
                { value: maxStr, label: `Max (${maxDims.width}×${maxDims.height}) — 3mm cells` }
            ];
        } else if (bookSize === '8.27x11.69') {
            return [
                { value: '31x46', label: 'Large (31×46) — 6mm cells' },
                { value: '38x55', label: 'Medium (38×55) — 5mm cells' },
                { value: maxStr, label: `Max (${maxDims.width}×${maxDims.height}) — 3mm cells` }
            ];
        } else if (bookSize === '8x10') {
            return [
                { value: '29x37', label: 'Large (29×37) — 6mm cells' },
                { value: '35x45', label: 'Medium (35×45) — 5mm cells' },
                { value: maxStr, label: `Max (${maxDims.width}×${maxDims.height}) — 3mm cells` }
            ];
        } else if (bookSize === '8.5x8.5') {
            return [
                { value: '31x31', label: 'Large (31×31) — 6mm cells' },
                { value: '37x37', label: 'Medium (37×37) — 5mm cells' },
                { value: maxStr, label: `Max (${maxDims.width}×${maxDims.height}) — 3mm cells` }
            ];
        }

        // Fallback
        return [
            { value: '31x41', label: 'Standard (31×41)' },
            { value: maxStr, label: `Max (${maxDims.width}×${maxDims.height}) — 3mm cells` }
        ];
    }

    setPixel(x, y, colorIndex) {
        if (this.gridData[y] && this.gridData[y][x] !== undefined) {
            // Store the provided color index (default to 0 for null/erased)
            this.gridData[y][x] = colorIndex !== null && colorIndex !== undefined ? colorIndex : 0;
            this.updatedAt = new Date().toISOString();
        }
    }

    getPixel(x, y) {
        return this.gridData[y]?.[x] ?? 0;
    }

    // --- Aliases for compatibility with Nonogram tools ---
    setCell(x, y, value) {
        this.setPixel(x, y, value);
    }

    getCell(x, y) {
        return this.getPixel(x, y);
    }

    // Toggle visibility of a color
    toggleColorVisibility(index) {
        if (this.palette[index]) {
            this.palette[index].isVisible = !this.palette[index].isVisible;
            return this.palette[index].isVisible;
        }
        return true;
    }

    // Delete a color and re-index grid
    deleteColor(index) {
        if (index < 0 || index >= this.palette.length) return false;

        // Prevent deleting the last color (optional, but safer)
        if (this.palette.length <= 1) {
            alert("Cannot delete the last color.");
            return false;
        }

        // 1. Remove from palette
        this.palette.splice(index, 1);

        // 2. Update Grid Data
        // - Cells with this index -> 0 (White Ink / Reset)
        // - Cells with index > this index -> index - 1
        for (let y = 0; y < this.gridData.length; y++) {
            for (let x = 0; x < this.gridData[y].length; x++) {
                const cellValue = this.gridData[y][x];
                if (cellValue === index) {
                    this.gridData[y][x] = 0;
                } else if (cellValue > index) {
                    this.gridData[y][x] = cellValue - 1;
                }
            }
        }

        // 3. Update current index to avoid out of bounds
        if (this.currentColorIndex >= this.palette.length) {
            this.currentColorIndex = Math.max(0, this.palette.length - 1);
        }

        this.updatedAt = new Date().toISOString();
        return true;
    }

    /**
     * Replaces all occurrences of fromIndex in the grid with toIndex.
     * Does NOT modify the palette.
     */
    replaceColorUsage(fromIndex, toIndex) {
        if (!this.gridData) return;
        const height = this.gridData.length;
        const width = this.gridData[0]?.length || 0;

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (this.gridData[y][x] === fromIndex) {
                    this.gridData[y][x] = toIndex;
                }
            }
        }
        this.updatedAt = new Date().toISOString();
    }

    /**
     * Auto-fixes large clues by removing the minimum number of pixels to satisfy maxRatio.
     * @param {number} maxRatio - e.g., 0.8 for Easy, 0.6 for Medium.
     * @returns {number} - Number of pixels removed
     */
    autoBreakLargeClues(maxRatio) {
        if (!this.gridData || this.gridData.length === 0) return 0;
        
        const rows = this.gridData.length;
        const cols = this.gridData[0].length;
        // Limit max run to ratio * dimension (min 1 to prevent impossible goals)
        const maxRowRun = Math.max(1, Math.floor(maxRatio * cols));
        const maxColRun = Math.max(1, Math.floor(maxRatio * rows));

        let pixelsRemoved = 0;
        let requiresAnotherPass = true;
        let safety = 0;

        // Iterate until all runs pass or safety trip
        while (requiresAnotherPass && safety < 50) {
            requiresAnotherPass = false;
            safety++;

            // 1. Check Rows
            for (let r = 0; r < rows; r++) {
                let runStart = -1;
                let runLen = 0;

                for (let c = 0; c <= cols; c++) {
                    // Count 1s (any color > 0 is considered filled in nonograms)
                    if (c < cols && this.gridData[r][c] > 0) {
                        if (runLen === 0) runStart = c;
                        runLen++;
                    } else {
                        // End of run
                        if (runLen > maxRowRun) {
                            // Find minimum number of cuts needed
                            // Example: Run of 13, max 6.
                            // Needs: Math.ceil(13 / 6) - 1 = 3 - 1 = 2 cuts.
                            // Cut roughly at maxRowRun intervals.
                            const snipIndex = runStart + maxRowRun;
                            if (snipIndex < cols) {
                                this.gridData[r][snipIndex] = 0; // Turn to white/empty
                                pixelsRemoved++;
                                requiresAnotherPass = true; // We changed the board, re-evaluate globally
                            }
                        }
                        runLen = 0;
                    }
                }
            }

            // 2. Check Columns
            for (let c = 0; c < cols; c++) {
                let runStart = -1;
                let runLen = 0;

                for (let r = 0; r <= rows; r++) {
                    if (r < rows && this.gridData[r][c] > 0) {
                        if (runLen === 0) runStart = r;
                        runLen++;
                    } else {
                        if (runLen > maxColRun) {
                            const snipIndex = runStart + maxColRun;
                            if (snipIndex < rows) {
                                this.gridData[snipIndex][c] = 0;
                                pixelsRemoved++;
                                requiresAnotherPass = true;
                            }
                        }
                        runLen = 0;
                    }
                }
            }
        }

        if (pixelsRemoved > 0) {
            this.updatedAt = new Date().toISOString();
        }
        
        return pixelsRemoved;
    }

    addColor(selectedColor = null) {
        // ... (preserving method body)
        const nextId = this.palette.length;
        const lastColor = this.palette[this.palette.length - 1];
        const nextNumber = lastColor ? lastColor.number + 1 : 1;

        const getLabel = (n) => {
            if (n <= 9) return n.toString();
            return String.fromCharCode(65 + (n - 10));
        };
        const nextLabel = getLabel(nextNumber);

        let newColor;
        if (selectedColor) {
            newColor = {
                id: `color_${Date.now()}`,
                name: selectedColor.name,
                hex: selectedColor.hex,
                number: nextNumber,
                letter: nextLabel,
                isVisible: true
            };
        } else {
            const defaultHex = '#CCCCCC';
            newColor = {
                id: `color_${Date.now()}`,
                name: `Color ${nextNumber}`,
                hex: defaultHex,
                number: nextNumber,
                letter: nextLabel,
                isVisible: true
            };
        }

        this.palette.push(newColor);
        return this.palette.length - 1;
    }

    // Convert any legacy nulls to index 0 (White Ink)
    healData() {
        if (!this.gridData) {
            console.warn('[Project] Grid data missing! Reconstructing from gridSize:', this.gridSize);
            this.gridData = this.createEmptyGrid();
        }

        const height = this.gridData.length;
        const width = this.gridData[0]?.length || 0;

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (this.gridData[y][x] === null || this.gridData[y][x] === undefined) {
                    this.gridData[y][x] = 0;
                }
            }
        }

        // 1. Force Index 0 to be White
        if (this.palette[0]) {
            this.palette[0].hex = '#FFFFFF';
            this.palette[0].name = 'Ink (White)';
            this.palette[0].number = 0;
            this.palette[0].letter = '0';
        }

        // 2. Force Index 1 to be Midnight Black
        if (this.palette[1]) {
            if (this.palette[1].hex.toLowerCase() === '#000000' || this.palette[1].name === 'Ink (Black)') {
                this.palette[1].name = 'Midnight Black';
                this.palette[1].hex = MASTER_PALETTE[1].hex;
                this.palette[1].number = 1;
                this.palette[1].letter = '1';
            }
        } else if (this.palette.length === 1) {
            // Add Midnight Black if only White exists
            this.palette.push({ id: 'color_1', name: 'Midnight Black', hex: MASTER_PALETTE[1].hex, number: 1, letter: '1', isVisible: true });
        }

        // 3. Heal Stroke Width (reset to 0.02 if out of range from legacy scale)
        if (this.strokeWidth > 0.3 || this.strokeWidth < 0.001) {
            this.strokeWidth = 0.02;
        }

        this.updatedAt = new Date().toISOString();
    }

    toJSON() {
        return {
            id: this.id,
            name: this.name,
            type: this.type,
            workspaceName: this.workspaceName,
            workspaceType: this.workspaceType,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
            gridSize: this.gridSize,
            bookSize: this.bookSize,
            shape: this.shape,
            strokeWidth: this.strokeWidth,
            colorCount: this.colorCount,
            palette: this.palette,
            gridData: this.gridData,
            currentColorIndex: this.currentColorIndex,
            palettePinned: this.palettePinned,
            binderGutter: this.binderGutter,
            showNumbers: this.showNumbers,
            showColors: this.showColors,
            useLetters: this.useLetters,
            sourceImage: this.sourceImage,
            clarity: this.clarity,
            ditherMode: this.ditherMode,
            collectionId: this.collectionId,
            workspaceId: this.workspaceId,
            folderId: this.folderId
        };
    }

    static renderToCanvas(gridData, palette, canvas, cellSize = 4, zoomOut = false) {
        if (!gridData || !gridData[0]) return;
        const height = gridData.length;
        const width = gridData[0].length;

        let renderW = width * cellSize;
        let renderH = height * cellSize;
        let offsetX = 0;
        let offsetY = 0;

        // "Zoom Out" effect: Add padding if the grid is relatively small
        if (zoomOut && Math.max(width, height) < 60) {
            const paddingScale = 1.4; // 40% padding
            canvas.width = renderW * paddingScale;
            canvas.height = renderH * paddingScale;
            offsetX = (canvas.width - renderW) / 2;
            offsetY = (canvas.height - renderH) / 2;
        } else {
            canvas.width = renderW;
            canvas.height = renderH;
        }

        const ctx = canvas.getContext('2d');

        // Background
        ctx.fillStyle = '#0a0a1a'; // Darker theme-consistent background
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const colorIndex = gridData[y][x];
                if (colorIndex !== null && palette[colorIndex]) {
                    ctx.fillStyle = palette[colorIndex].hex;
                    ctx.fillRect(offsetX + x * cellSize, offsetY + y * cellSize, cellSize, cellSize);
                }
            }
        }

        // Distinct border for the grid if zoomed out
        if (zoomOut && (offsetX > 0 || offsetY > 0)) {
            ctx.strokeStyle = 'rgba(255,255,255,0.1)';
            ctx.lineWidth = 1;
            ctx.strokeRect(offsetX, offsetY, renderW, renderH);
        }
    }

    static fromJSON(json) {
        return new Project(json);
    }
}
