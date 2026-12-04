import { PixelRevealRenderer } from './PixelRevealRenderer.js';

/**
 * PixelRevealExporter — composes print-ready pages (puzzle with symbols +
 * legend, and shaded solution) on canvas at print DPI, then exports PNG / PDF.
 */
export class PixelRevealExporter {
    /**
     * Render one full page to a canvas.
     * kind: 'puzzle' | 'solution'
     * opts: { dpi, showTitle, showLegend, titleText }
     */
    static renderPage(project, kind = 'puzzle', opts = {}) {
        const dpi = opts.dpi || 300;
        const kdp = project.getKDPSettings();
        const pageW = Math.round(kdp.trimWidth * dpi);
        const pageH = Math.round(kdp.trimHeight * dpi);

        const canvas = document.createElement('canvas');
        canvas.width = pageW;
        canvas.height = pageH;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, pageW, pageH);

        const safeX = Math.round(kdp.marginLeft * dpi);
        const safeY = Math.round(kdp.marginTop * dpi);
        const safeW = Math.round(kdp.safeWidth * dpi);
        const safeH = Math.round(kdp.safeHeight * dpi);

        let cursorY = safeY;

        // Title — never shown on puzzle page, optional on solution page
        const showTitle = kind !== 'puzzle' && opts.showTitle !== false;
        const titleText = opts.titleText !== undefined ? opts.titleText
            : (project.title || project.name || '');
        if (showTitle && titleText) {
            const fs = Math.round(0.26 * dpi);
            ctx.fillStyle = '#000000';
            ctx.font = `700 ${fs}px Inter, Arial, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            const label = kind === 'solution' ? `${titleText} — Solution` : titleText;
            ctx.fillText(label, safeX + safeW / 2, cursorY);
            cursorY += fs * 1.6;
        } else if (kind === 'solution') {
            const fs = Math.round(0.22 * dpi);
            ctx.fillStyle = '#000000';
            ctx.font = `700 ${fs}px Inter, Arial, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillText('Solution', safeX + safeW / 2, cursorY);
            cursorY += fs * 1.6;
        }

        // Legend space (puzzle pages only, drawn after grid so we reserve room)
        const showLegend = opts.showLegend !== false && kind === 'puzzle';
        const legendH = showLegend ? Math.round(0.55 * dpi) : 0;

        // Grid area
        const { cols, rows } = project.getGridDimensions();
        const availW = safeW;
        const availH = (safeY + safeH) - cursorY - legendH - Math.round(0.1 * dpi);
        const cell = Math.floor(Math.min(availW / cols, availH / rows));
        const gridW = cell * cols;
        const gridH = cell * rows;
        const gx = safeX + Math.round((safeW - gridW) / 2);
        const gy = cursorY + Math.round((availH - gridH) / 2);

        PixelRevealRenderer.drawGrid(ctx, project, gx, gy, cell, {
            mode: kind === 'solution' ? 'solution' : 'puzzle',
            boldEvery: 5,
            dotGrid: true
        });

        // Legend
        if (showLegend) {
            PixelRevealRenderer.drawLegend(ctx, project, safeX, gy + gridH + Math.round(0.18 * dpi), safeW, dpi, kind);
        }

        return canvas;
    }

    static downloadCanvasPNG(canvas, filename) {
        canvas.toBlob((blob) => {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
        }, 'image/png');
    }

    static exportPNG(project, kind, opts = {}) {
        const canvas = this.renderPage(project, kind, opts);
        const safeName = (project.name || 'pixel-reveal').replace(/[^a-z0-9_\-]+/gi, '_');
        this.downloadCanvasPNG(canvas, `${safeName}_${kind}.png`);
    }

    /**
     * Export PDF: puzzle page + optional solution page, sized to book trim.
     */
    static async exportPDF(project, opts = {}) {
        const { jsPDF } = await import('jspdf');
        const kdp = project.getKDPSettings();
        const orientation = kdp.trimWidth > kdp.trimHeight ? 'landscape' : 'portrait';

        const pdf = new jsPDF({
            orientation,
            unit: 'in',
            format: [kdp.trimWidth, kdp.trimHeight]
        });

        const dpi = opts.dpi || 300;
        const puzzleCanvas = this.renderPage(project, 'puzzle', { ...opts, dpi });
        pdf.addImage(puzzleCanvas.toDataURL('image/png'), 'PNG', 0, 0, kdp.trimWidth, kdp.trimHeight);

        if (opts.includeSolution !== false) {
            pdf.addPage([kdp.trimWidth, kdp.trimHeight], orientation);
            const solCanvas = this.renderPage(project, 'solution', { ...opts, dpi });
            pdf.addImage(solCanvas.toDataURL('image/png'), 'PNG', 0, 0, kdp.trimWidth, kdp.trimHeight);
        }

        const safeName = (project.name || 'pixel-reveal').replace(/[^a-z0-9_\-]+/gi, '_');
        pdf.save(`${safeName}_PixelReveal.pdf`);
    }
}
