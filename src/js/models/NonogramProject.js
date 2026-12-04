/**
 * NonogramProject data model
 * Stores nonogram puzzle data for Picross-style logic puzzles.
 * Binary grid (filled/empty), auto-computed row/column clues.
 */
export class NonogramProject {
    constructor(options = {}) {
        this.id = options.id || this.generateId();
        this.name = options.name || 'Untitled Nonogram';
        this.type = 'nonogram';
        this.createdAt = options.createdAt || new Date().toISOString();
        this.updatedAt = options.updatedAt || new Date().toISOString();
        this.workspaceName = options.workspaceName || options.name || 'Untitled Workspace';
        this.collectionId = options.collectionId || null;
        this.workspaceId = options.workspaceId || null;
        this.folderId = options.folderId || null;

        // KDP settings
        this.bookSize = options.bookSize || '8.5x11';

        // Grid settings
        this.gridSize = options.gridSize || '15x15';
        this.gridData = options.gridData || this.createEmptyGrid();

        // Clues (auto-computed from gridData)
        this.rowClues = options.rowClues || [];
        this.colClues = options.colClues || [];

        // Puzzle metadata
        this.difficulty = options.difficulty || 'medium';
        this.title = options.title || '';
        this.validationState = options.validationState || 'empty';

        // Colour mode — set to true when imported from a colour image
        this.isColorMode = options.isColorMode || false;

        // Palette: array where index 0 = background, 1+ = colours used in the grid
        this.palette = options.palette || [
            { hex: '#ffffff', name: 'Background', isVisible: false },
            { hex: '#0A0A0A', name: 'Midnight Black', isVisible: true, number: 1 }
        ];

        // Colour-aware clues (populated by computeClues when isColorMode is true)
        this.rowColorClues = options.rowColorClues || [];
        this.colColorClues = options.colColorClues || [];
        this.importWarnings = options.importWarnings || [];

        // Mock properties for Pixel Editor tools compatibility
        this.currentColorIndex = 1;
        this.shape = 'square';

        // Recompute clues if gridData was provided
        if (options.gridData) {
            this.computeClues();
        }
    }

    generateId() {
        return `nono_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    getGridDimensions() {
        const [cols, rows] = this.gridSize.split('x').map(Number);
        return { cols, rows };
    }

    createEmptyGrid() {
        const { cols, rows } = this.getGridDimensions();
        return Array.from({ length: rows }, () => Array(cols).fill(0));
    }

    createEmptyGrid() {
        const { cols, rows } = this.getGridDimensions();
        return Array.from({ length: rows }, () => Array(cols).fill(0));
    }

    getKDPSettings() {
        const bleed = 0.125;
        // KDP margins: L/R hard 0.5" for gutter; T/B 0.25" for maximum puzzle area
        const marginTop = 0.25;
        const marginBottom = 0.25;
        const marginLeft = 0.5;
        const marginRight = 0.5;

        const [bookWidth, bookHeight] = this.bookSize.split('x').map(Number);
        
        return {
            bleed,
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

    setCell(x, y, value) {
        const { cols, rows } = this.getGridDimensions();
        if (x >= 0 && x < cols && y >= 0 && y < rows) {
            // value: 0 (empty), 1 (filled), 2 (X-mark)
            this.gridData[y][x] = value;
            this.updatedAt = new Date().toISOString();
        }
    }

    getCell(x, y) {
        const { cols, rows } = this.getGridDimensions();
        if (x >= 0 && x < cols && y >= 0 && y < rows) {
            return this.gridData[y][x];
        }
        return 0;
    }

    // --- Adapters for Pixel Editor Tools ---
    getPixel(x, y) {
        // Pixel compatibility: returns non-null for "active" pixels
        const val = this.getCell(x, y);
        return val === 0 ? null : val;
    }

    setPixel(x, y, value) {
        // value can be 1 (paint) or 2 (markX) or null/0 (erase)
        this.setCell(x, y, value || 0);
    }
    // ---------------------------------------

    toggleCell(x, y) {
        const current = this.getCell(x, y);
        this.setCell(x, y, current ? 0 : 1);
    }

    getSolveCell(x, y) {
        return this.getCell(x, y);
    }

    setSolveCell(x, y, value) {
        this.setCell(x, y, value);
    }

    /**
     * Compute row and column clues from gridData.
     * In B&W mode: clue entries are plain numbers.
     * In colour mode: also computes rowColorClues/colColorClues where each entry is {count, colorIndex}.
     */
    addColor(color, prepend = false) {
        if (!this.palette) this.palette = [];
        
        let newNumber = 1;
        if (this.palette.length > 0) {
            const numbers = this.palette.map(c => c.number).filter(n => n !== undefined);
            if (numbers.length > 0) {
                newNumber = Math.max(...numbers) + 1;
            }
        }
        
        const newColor = {
            id: color.id || `color_${Date.now()}`,
            name: color.name || `Color ${newNumber}`,
            hex: color.hex,
            number: newNumber,
            letter: String.fromCharCode(65 + (newNumber - 1)),
            isVisible: true
        };

        if (prepend) {
            this.palette.unshift(newColor);
        } else {
            this.palette.push(newColor);
        }
        return newColor;
    }

    toggleColorVisibility(index) {
        if (!this.palette || !this.palette[index]) return;
        this.palette[index].isVisible = !this.palette[index].isVisible;
    }

    deleteColor(index) {
        if (index <= 0 || !this.palette || index >= this.palette.length) return;
        
        this.palette.splice(index, 1);
        
        // Remap grid data
        if (this.gridData) {
            for (let y = 0; y < this.gridData.length; y++) {
                for (let x = 0; x < this.gridData[y].length; x++) {
                    if (this.gridData[y][x] === index) {
                        this.gridData[y][x] = 0;
                    } else if (this.gridData[y][x] > index) {
                        this.gridData[y][x]--;
                    }
                }
            }
        }
    }

    replaceColorUsage(fromIndex, toIndex) {
        if (!this.gridData) return;
        for (let y = 0; y < this.gridData.length; y++) {
            for (let x = 0; x < this.gridData[y].length; x++) {
                if (this.gridData[y][x] === fromIndex) {
                    this.gridData[y][x] = toIndex;
                }
            }
        }
    }

    computeClues() {
        const { cols, rows } = this.getGridDimensions();

        // Row clues (B&W counts — any non-zero, non-X value is "filled")
        this.rowClues = [];
        for (let r = 0; r < rows; r++) {
            const clue = [];
            let count = 0;
            for (let c = 0; c < cols; c++) {
                const v = this.gridData[r][c];
                if (v !== 0 && v !== 2) {
                    count++;
                } else {
                    if (count > 0) clue.push(count);
                    count = 0;
                }
            }
            if (count > 0) clue.push(count);
            this.rowClues.push(clue.length > 0 ? clue : [0]);
        }

        // Column clues
        this.colClues = [];
        for (let c = 0; c < cols; c++) {
            const clue = [];
            let count = 0;
            for (let r = 0; r < rows; r++) {
                const v = this.gridData[r][c];
                if (v !== 0 && v !== 2) {
                    count++;
                } else {
                    if (count > 0) clue.push(count);
                    count = 0;
                }
            }
            if (count > 0) clue.push(count);
            this.colClues.push(clue.length > 0 ? clue : [0]);
        }

        // Colour clues — runs per colour, adjacent different colours treated as separate runs
        if (this.isColorMode) {
            this.rowColorClues = [];
            for (let r = 0; r < rows; r++) {
                const clue = [];
                let count = 0, currentColor = 0;
                for (let c = 0; c < cols; c++) {
                    const v = this.gridData[r][c];
                    if (v > 0) {
                        if (v === currentColor) {
                            count++;
                        } else {
                            if (count > 0) clue.push({ count, colorIndex: currentColor });
                            count = 1;
                            currentColor = v;
                        }
                    } else {
                        if (count > 0) clue.push({ count, colorIndex: currentColor });
                        count = 0;
                        currentColor = 0;
                    }
                }
                if (count > 0) clue.push({ count, colorIndex: currentColor });
                this.rowColorClues.push(clue.length > 0 ? clue : [{ count: 0, colorIndex: 0 }]);
            }

            this.colColorClues = [];
            for (let c = 0; c < cols; c++) {
                const clue = [];
                let count = 0, currentColor = 0;
                for (let r = 0; r < rows; r++) {
                    const v = this.gridData[r][c];
                    if (v > 0) {
                        if (v === currentColor) {
                            count++;
                        } else {
                            if (count > 0) clue.push({ count, colorIndex: currentColor });
                            count = 1;
                            currentColor = v;
                        }
                    } else {
                        if (count > 0) clue.push({ count, colorIndex: currentColor });
                        count = 0;
                        currentColor = 0;
                    }
                }
                if (count > 0) clue.push({ count, colorIndex: currentColor });
                this.colColorClues.push(clue.length > 0 ? clue : [{ count: 0, colorIndex: 0 }]);
            }
        }

        return { rowClues: this.rowClues, colClues: this.colClues };
    }

    /**
     * Count total filled cells
     */
    getFilledCount() {
        let count = 0;
        for (const row of this.gridData) {
            for (const cell of row) {
                if (cell === 1) count++;
            }
        }
        return count;
    }
    /**
     * Clear all cells
     */
    clearGrid() {
        this.gridData = this.createEmptyGrid();
        this.computeClues();
        this.updatedAt = new Date().toISOString();
    }

    /**
     * Resize grid, preserving existing data where possible
     */
    resizeGrid(newGridSize) {
        const [newCols, newRows] = newGridSize.split('x').map(Number);
        const { cols: oldCols, rows: oldRows } = this.getGridDimensions();

        const newData = Array.from({ length: newRows }, (_, r) =>
            Array.from({ length: newCols }, (_, c) => {
                if (r < oldRows && c < oldCols) {
                    return this.gridData[r][c];
                }
                return 0;
            })
        );

        this.gridSize = newGridSize;
        this.gridData = newData;
        this.computeClues();
        this.updatedAt = new Date().toISOString();
    }

    importFromPixelGrid(pixelGridData, pixelGridSize) {
        if (pixelGridSize) {
            this.gridSize = pixelGridSize;
        }
        const { cols, rows } = this.getGridDimensions();
        this.gridData = Array.from({ length: rows }, (_, r) =>
            Array.from({ length: cols }, (_, c) => {
                if (r < pixelGridData.length && c < pixelGridData[r].length) {
                    return pixelGridData[r][c] > 0 ? 1 : 0;
                }
                return 0;
            })
        );
        this.computeClues();
        this.updatedAt = new Date().toISOString();
    }

    /**
     * Auto-fixes large clues by removing the minimum number of pixels to satisfy maxRatio.
     * @param {number} maxRatio - e.g., 0.8 for Easy, 0.6 for Medium.
     * @returns {number} - Number of pixels removed
     */
    autoBreakLargeClues(maxRatio) {
        if (!this.gridData || this.gridData.length === 0) return 0;
        
        const { cols, rows } = this.getGridDimensions();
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
                    // Count 1s
                    if (c < cols && this.gridData[r][c] === 1) {
                        if (runLen === 0) runStart = c;
                        runLen++;
                    } else {
                        // End of run
                        if (runLen > maxRowRun) {
                            const snipIndex = runStart + maxRowRun;
                            if (snipIndex < cols) {
                                this.gridData[r][snipIndex] = 0; // Turn to empty
                                pixelsRemoved++;
                                requiresAnotherPass = true;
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
                    if (r < rows && this.gridData[r][c] === 1) {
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
            this.computeClues();
            this.updatedAt = new Date().toISOString();
        }
        
        return pixelsRemoved;
    }

    toJSON() {
        return {
            id: this.id,
            collectionId: this.collectionId,
            workspaceId: this.workspaceId,
            folderId: this.folderId,
            workspaceName: this.workspaceName,
            name: this.name,
            type: this.type,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
            bookSize: this.bookSize,
            gridSize: this.gridSize,
            gridData: this.gridData,
            rowClues: this.rowClues,
            colClues: this.colClues,
            difficulty: this.difficulty,
            title: this.title,
            validationState: this.validationState,
            isColorMode: this.isColorMode,
            palette: this.palette,
            rowColorClues: this.rowColorClues,
            colColorClues: this.colColorClues,
            importWarnings: this.importWarnings
        };
    }

    static fromJSON(json) {
        return new NonogramProject(json);
    }
}
