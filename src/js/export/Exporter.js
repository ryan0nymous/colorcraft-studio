// Exporter - Export pixel art in various formats
import { MASTER_PALETTE } from '../constants/Colors.js';

export class Exporter {
    constructor(project, pixelGrid) {
        this.project = project;
        this.pixelGrid = pixelGrid;
    }

    // Export as PNG image (Forced Grayscale Showcase)
    exportAsPNG() {
        let canvas = this.pixelGrid.canvas;

        // Force grayscale for the KDP showcase export
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.filter = 'grayscale(100%)';
        tempCtx.drawImage(canvas, 0, 0);
        canvas = tempCanvas;

        const dataUrl = canvas.toDataURL('image/png');
        this.downloadFile(dataUrl, `${this.project.name}_preview.png`);
    }

    // Return grayscale preview as Canvas (for drawing onto sheets)
    getPreviewCanvas() {
        return this._generatePreviewCanvas();
    }

    _generatePreviewCanvas() {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const { width, height } = this.project.getGridDimensions();
        // Match the SVG export scale logic
        const pixelSize = 20;
        canvas.width = width * pixelSize;
        canvas.height = height * pixelSize;

        const shape = this.project.shape || 'square';

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const colorIndex = this.project.getPixel(x, y);
                if (colorIndex !== null && colorIndex !== undefined) {
                    const color = this.project.palette[colorIndex];
                    if (color) {
                        ctx.fillStyle = this.convertToGrayscale(color.hex);
                        let px = x * pixelSize;
                        let py = y * pixelSize;

                        if (shape === 'circle') {
                            if (y % 2 !== 0) px += pixelSize / 2;
                            const r = pixelSize / 2;
                            ctx.beginPath();
                            ctx.arc(px + r, py + r, r * 0.95, 0, Math.PI * 2);
                            ctx.fill();
                        } else {
                            ctx.fillRect(px, py, pixelSize, pixelSize);
                        }
                    }
                }
            }
        }
        return canvas;
    }

    getPreviewBlob() {
        return new Promise((resolve) => {
            const canvas = this._generatePreviewCanvas();
            canvas.toBlob((blob) => resolve(blob), 'image/png');
        });
    }

    // Export as SVG (Forced Grayscale)
    exportAsSVG() {
        const { width, height } = this.project.getGridDimensions();
        const pixelSize = 20;

        let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * pixelSize}" height="${height * pixelSize}">`;

        const shape = this.project.shape || 'square';

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const colorIndex = this.project.getPixel(x, y);
                if (colorIndex !== null && colorIndex !== undefined) {
                    const color = this.project.palette[colorIndex];
                    if (color) {
                        const fill = this.convertToGrayscale(color.hex);
                        let px = x * pixelSize;
                        let py = y * pixelSize;

                        // Apply staggering
                        if (shape === 'circle') {
                            if (y % 2 !== 0) px += pixelSize / 2;
                        }

                        if (shape === 'circle') {
                            const r = pixelSize / 2;
                            svg += `<circle cx="${px + r}" cy="${py + r}" r="${r * 0.95}" fill="${fill}"/>`;
                        } else {
                            svg += `<rect x="${px}" y="${py}" width="${pixelSize}" height="${pixelSize}" fill="${fill}"/>`;
                        }
                    }
                }
            }
        }

        svg += '</svg>';

        const blob = new Blob([svg], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        this.downloadFile(url, `${this.project.name}.svg`);
    }

    _generatePatternCanvas() {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const { width, height } = this.project.getGridDimensions();

        // Get KDP print settings
        const kdp = this.project.getKDPSettings();
        const dpi = 300;

        // Canvas dimensions at 300 DPI (with bleed)
        canvas.width = kdp.bleedWidth * dpi;
        canvas.height = kdp.bleedHeight * dpi;

        // Page background color
        ctx.fillStyle = this.project.whitePageBackground ? '#ffffff' : '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Calculate safe zone dimensions in pixels
        const safeX = (kdp.bleed + kdp.marginLeft) * dpi;
        const safeY = (kdp.bleed + kdp.marginTop) * dpi;
        const safeWidth = kdp.safeWidth * dpi;
        const safeHeight = kdp.safeHeight * dpi;

        const titleHeight = 0;
        const footerHeight = 0;

        // Calculate available space for grid
        const availableWidth = safeWidth;
        const availableHeight = safeHeight;
        const cellSize = Math.min(availableWidth / width, availableHeight / height);

        const gridWidth = width * cellSize;
        const gridHeight = height * cellSize;

        // Position grid
        const gutterEnabled = this.project.binderGutter;
        let gridX;
        if (gutterEnabled) {
            // Flush grid to the right margin to maximize left gutter for binding
            gridX = safeX + safeWidth - gridWidth;
        } else {
            // Center grid on page width normally
            gridX = safeX + (safeWidth - gridWidth) / 2;
        }

        // Vertically Center Grid
        const gridY = safeY + (safeHeight - gridHeight) / 2;

        // WHITE GRID BACKGROUND (Margins stay Black)
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(gridX, gridY, gridWidth, gridHeight);

        ctx.lineWidth = 1;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Improved font sizing for 300 DPI clarity
        const fontSize = Math.max(10, Math.min(cellSize * 0.45, 24));

        // Use BLACK for grid elements (on white grid background)
        ctx.strokeStyle = '#000000';
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold ${fontSize}px Arial, sans-serif`;

        // Enable font smoothing for crisp text
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        // 1. Draw Minor Lines (and numbers)
        ctx.lineWidth = Math.max(1, (this.project.strokeWidth * 50 || 1)); // Scaled for 300 DPI

        const shape = this.project.shape || 'square';

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                let px = gridX + x * cellSize;
                let py = gridY + y * cellSize;

                // Apply staggering
                if (shape === 'circle') {
                    if (y % 2 !== 0) px += cellSize / 2;
                }

                // Draw shape
                if (shape === 'circle') {
                    const cx = px + cellSize / 2;
                    const cy = py + cellSize / 2;
                    const r = (cellSize / 2) * 0.95;
                    ctx.beginPath();
                    ctx.arc(cx, cy, r, 0, Math.PI * 2);
                    ctx.stroke();
                } else {
                    ctx.strokeRect(px, py, cellSize, cellSize);
                }

                const colorIndex = this.project.getPixel(x, y);
                if (colorIndex !== null && colorIndex !== undefined) {
                    const color = this.project.palette[colorIndex];
                    if (color) {
                        if (this.project.hideWhite && color.hex.toLowerCase() === '#ffffff') {
                            continue;
                        }

                        const label = this.project.useLetters && color.number >= 10
                            ? color.letter
                            : color.number.toString();

                        ctx.fillStyle = '#000000';
                        ctx.fillText(label, px + cellSize / 2, py + cellSize / 2);
                    }
                }
            }
        }

        // 2. Draw Major Lines (every 10 units) - Thicker for KDP structural clarity
        ctx.lineWidth = 4; // Distinctly thicker
        for (let x = 0; x <= width; x += 10) {
            const px = gridX + x * cellSize;
            ctx.beginPath();
            ctx.moveTo(px, gridY);
            ctx.lineTo(px, gridY + gridHeight);
            ctx.stroke();
        }
        for (let y = 0; y <= height; y += 10) {
            const py = gridY + y * cellSize;
            ctx.beginPath();
            ctx.moveTo(gridX, py);
            ctx.lineTo(gridX + gridWidth, py);
            ctx.stroke();
        }

        // Draw thicker border around grid
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 3;
        ctx.strokeRect(gridX, gridY, gridWidth, gridHeight);

        return canvas;
    }

    // Export color-by-number pattern template (KDP print-ready)
    exportColorByNumber() {
        const canvas = this._generatePatternCanvas();
        const dataUrl = canvas.toDataURL('image/png');
        this.downloadFile(dataUrl, `${this.project.name}_pattern.png`);
    }

    getPatternBlob() {
        return new Promise((resolve) => {
            const canvas = this._generatePatternCanvas();
            canvas.toBlob((blob) => resolve(blob), 'image/png');
        });
    }

    getPatternCanvas() {
        return this._generatePatternCanvas();
    }

    getPaletteCanvas() {
        return this._generatePaletteCanvas();
    }

    // Helper to get contrasting text color for swatch labels
    getContrastColor(hexColor) {
        const r = parseInt(hexColor.slice(1, 3), 16);
        const g = parseInt(hexColor.slice(3, 5), 16);
        const b = parseInt(hexColor.slice(5, 7), 16);

        const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

        return luminance > 0.5 ? '#000000' : '#ffffff';
    }

    _generatePaletteCanvas() {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const dpi = 300;

        // Use project's bookSize dynamically
        const [bookWidth, bookHeight] = this.project.bookSize.split('x').map(Number);
        canvas.width = bookWidth * dpi;
        canvas.height = bookHeight * dpi;

        // Page background
        const isWhiteBg = this.project.whitePageBackground;
        ctx.fillStyle = isWhiteBg ? '#ffffff' : '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Layout configuration
        const cols = 4;
        // Include White (index 0) and the rest of the palette (up to 25 total)
        const activeColors = this.project.palette.slice(0, 25);
        const numRows = Math.ceil(activeColors.length / cols);
        const shape = this.project.shape || 'square';

        const cellSize = 0.24 * dpi; // Size of each individual "pixel" in the 3x3 grid
        const cellPadding = 0.04 * dpi;
        const swatchAreaSize = (cellSize * 3) + (cellPadding * 2);

        const colWidth = 1.8 * dpi;
        const rowHeight = 1.5 * dpi;

        const totalWidth = cols * colWidth;
        const totalHeight = numRows * rowHeight;

        // Centering logic
        const startX = (canvas.width - totalWidth) / 2;
        const startY = (canvas.height - totalHeight) / 2;

        activeColors.forEach((color, index) => {
            const colIndex = index % cols;
            const rowIndex = Math.floor(index / cols);

            // Calculate position for this swatch (centered within its column)
            const x = startX + (colIndex * colWidth) + (colWidth - swatchAreaSize) / 2;
            const y = startY + (rowIndex * rowHeight);

            // SPECIAL HANDLING FOR WHITE: No grid, just the ID '0' centered in the swatch area
            if (color.number === 0) {
                ctx.fillStyle = isWhiteBg ? '#000000' : '#ffffff';
                ctx.font = `bold ${Math.floor(swatchAreaSize * 0.55)}px Arial`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const label = this.project.useLetters ? (color.letter || '0') : '0';
                ctx.fillText(label, x + swatchAreaSize / 2, y + swatchAreaSize / 2);
            } else {
                // Draw 3x3 Example Grid
                for (let r = 0; r < 3; r++) {
                    for (let c = 0; c < 3; c++) {
                        const cx = x + c * (cellSize + cellPadding);
                        const cy = y + r * (cellSize + cellPadding);
                        // Only fill the center pixel with the actual color. Leave others white for marker testing.
                        ctx.fillStyle = (r === 1 && c === 1) ? color.hex : '#ffffff';
                        if (shape === 'circle') {
                            const radius = cellSize / 2;
                            ctx.beginPath();
                            ctx.arc(cx + radius, cy + radius, radius * 0.95, 0, Math.PI * 2);
                            ctx.fill();
                            // Optional stroke for white shapes on white bg, or black shapes on black bg
                            ctx.lineWidth = 1;
                            ctx.strokeStyle = isWhiteBg ? '#000000' : '#ffffff';
                            ctx.stroke();
                        } else {
                            // Square (with slight rounding)
                            const cornerRadius = Math.max(4, cellSize * 0.12);
                            this._drawRoundedRect(ctx, cx, cy, cellSize, cellSize, cornerRadius);
                            // Draw border around square to separate them slightly and define edge
                            ctx.lineWidth = 1;
                            ctx.strokeStyle = isWhiteBg ? '#000000' : '#ffffff';
                            ctx.stroke();
                        }

                        // Center ID (Number or Letter)
                        if (r === 1 && c === 1) {
                            const label = this.project.useLetters && color.number >= 10
                                ? color.letter
                                : color.number.toString();

                            ctx.fillStyle = this.getContrastColor(color.hex);
                            ctx.font = `bold ${Math.floor(cellSize * 0.65)}px Arial`;
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            ctx.fillText(label, cx + cellSize / 2, cy + cellSize / 2);
                        }
                    }
                }
            }

            // Draw Color Name below the 3x3 grid (or below where it would be for White)
            ctx.fillStyle = isWhiteBg ? '#000000' : '#ffffff';
            ctx.font = `bold ${Math.floor(0.18 * dpi)}px Arial`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText(color.name, x + swatchAreaSize / 2, y + swatchAreaSize + 0.18 * dpi);
        });

        return canvas;
    }

    // Export printable color palette guide
    exportPaletteList() {
        const canvas = this._generatePaletteCanvas();
        const dataUrl = canvas.toDataURL('image/png');
        this.downloadFile(dataUrl, `${this.project.name}_palette.png`);
    }

    getPaletteBlob() {
        return new Promise((resolve) => {
            const canvas = this._generatePaletteCanvas();
            canvas.toBlob((blob) => resolve(blob), 'image/png');
        });
    }

    // Modern helper for rounded rects on canvas
    _drawRoundedRect(ctx, x, y, width, height, radius) {
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + width - radius, y);
        ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
        ctx.lineTo(x + width, y + height - radius);
        ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
        ctx.lineTo(x + radius, y + height);
        ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
        ctx.fill();
    }


    // Export as JSON
    exportJSON() {
        const json = JSON.stringify(this.project.toJSON(), null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        this.downloadFile(url, `${this.project.name}.json`);
    }

    // Helper to trigger download
    downloadFile(dataUrl, filename) {
        const link = document.createElement('a');
        link.download = filename;
        link.href = dataUrl;
        link.click();
    }

    // Convert hex to grayscale hex
    convertToGrayscale(hex) {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        const grayHex = gray.toString(16).padStart(2, '0');
        return `#${grayHex}${grayHex}${grayHex}`;
    }
}
