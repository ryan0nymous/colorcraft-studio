/**
 * NonogramExporter — KDP export pipeline for nonogram puzzles.
 * Generates puzzle pages (blank grid + clues) and solution pages (filled grid).
 */
export class NonogramExporter {
    constructor(project, renderer) {
        this.project = project;
        this.renderer = renderer;
    }

    /**
     * Export puzzle page as PNG (blank grid + clues)
     */
    async exportPuzzlePNG() {
        const kdp = this.project.getKDPSettings();
        const canvas = await this.renderProfessionalPageToCanvas('puzzle', kdp);
        const dataUrl = canvas.toDataURL('image/png');
        this._downloadFile(dataUrl, `${this._sanitizeName()}_puzzle.png`);
    }

    /**
     * Export solution page as PNG (filled grid + clues)
     */
    async exportSolutionPNG() {
        const kdp = this.project.getKDPSettings();
        const canvas = await this.renderProfessionalPageToCanvas('solution', kdp);
        const dataUrl = canvas.toDataURL('image/png');
        this._downloadFile(dataUrl, `${this._sanitizeName()}_solution.png`);
    }

    /**
     * Export as PDF with puzzle + solution pages
     */
    async exportPDF() {
        // Dynamically import jsPDF
        const { jsPDF } = await import('jspdf');

        const kdp = this.project.getKDPSettings();
        const pageW = kdp.trimWidth; // 8.5
        const pageH = kdp.trimHeight; // 11
        const mL = kdp.marginLeft;
        const mR = kdp.marginRight;
        const mT = kdp.marginTop;
        const mB = kdp.marginBottom;

        const pdf = new jsPDF({
            orientation: pageH > pageW ? 'portrait' : 'landscape',
            unit: 'in',
            format: [pageW, pageH],
            compress: true
        });

        const dpi = 300;
        const hInset = 0.0;
        const vInset = 0.0;
        const labelRoom = 0.4;
        const footerSpace = 0.6;

        const isColor = this.project.isColorMode && this.project.palette && Object.keys(this.project.palette).length > 2;
        const legendRows = 3;
        const legendLineHeight = 0.18;
        const legendHeight = isColor ? (legendRows * legendLineHeight) : 0;
        const legendGap = isColor ? 0.15 : 0;
        const footerGap = isColor ? 0.15 : 0.05;

        const effectiveUsableWidth = pageW - mL - mR - (hInset * 2);
        const localLimitY = pageH - mB - footerSpace - footerGap - legendHeight - legendGap;

        // Page 1: Puzzle
        NonogramExporter.drawPageDecorations(pdf, pageW, pageH, mL, mR, mT, mB, this.project);

        const puzzleCanvas = this.renderer.renderCroppedExport('puzzle', dpi, effectiveUsableWidth);
        let pW = effectiveUsableWidth;
        let pH = pW * (puzzleCanvas.height / puzzleCanvas.width);

        const maxPH = (localLimitY - vInset - (mT + vInset) - labelRoom);
        if (pH > maxPH) {
            pH = maxPH;
            pW = pH * (puzzleCanvas.width / puzzleCanvas.height);
        }

        const pX = mL + hInset + (effectiveUsableWidth - pW) / 2;
        const pY = (mT + vInset) + Math.max(0, (localLimitY - vInset - (mT + vInset) - (pH + labelRoom)) / 2);

        // Labels
        pdf.setFontSize(14);
        pdf.setTextColor(40);
        let puzzleNum = this.project.name ? this.project.name.replace(/[^0-9]/g, '') : '';
        if (!puzzleNum) puzzleNum = '1';
        pdf.text(`PUZZLE #${puzzleNum}`, pX + pW / 2, pY + 0.1, { align: 'center' });

        const puzzleImg = puzzleCanvas.toDataURL('image/png');
        pdf.addImage(puzzleImg, 'PNG', pX, pY + labelRoom, pW, pH);

        if (isColor) {
            NonogramExporter.drawColorLegend(pdf, this.project.palette, pX, pY + labelRoom + pH + legendGap, pW);
        }

        // Page 2: Solution
        pdf.addPage([pageW, pageH]);
        // (Page border intentionally omitted)
        
        pdf.setFontSize(14);
        pdf.text("SOLUTION", pageW / 2, mT + 0.5, { align: 'center' });

        const solutionCanvas = this.renderer.renderCroppedExport('solution', dpi, effectiveUsableWidth * 0.8);
        let sW = effectiveUsableWidth * 0.8;
        let sH = sW * (solutionCanvas.height / solutionCanvas.width);
        
        const sX = mL + (pageW - mL - mR - sW) / 2;
        const sY = mT + 1.0;

        const solutionImg = solutionCanvas.toDataURL('image/png');
        pdf.addImage(solutionImg, 'PNG', sX, sY, sW, sH);

        pdf.save(`${this._sanitizeName()}.pdf`);
    }

    /**
     * Renders a full 8.5x11 "Professional" page to a canvas (mirrors PDF layout)
     */
    async renderProfessionalPageToCanvas(mode = 'puzzle', kdp) {
        const pageW = kdp.trimWidth;
        const pageH = kdp.trimHeight;
        const mL = kdp.marginLeft;
        const mR = kdp.marginRight;
        const mT = kdp.marginTop;
        const mB = kdp.marginBottom;
        const dpi = 300;

        const canvas = document.createElement('canvas');
        canvas.width = pageW * dpi;
        canvas.height = pageH * dpi;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const hInset = 0.15;
        const vInset = 0.15;
        const labelRoom = 0.4;
        const footerSpace = 0.6;

        const smL = mL * dpi;
        const smR = mR * dpi;
        const smT = mT * dpi;
        const smB = mB * dpi;
        const sSafeW = (pageW - mL - mR) * dpi;
        const sSafeH = (pageH - mT - mB) * dpi;

        // (Page border and corner accents intentionally omitted)

        // 2. Footer: "Solution Description" + "Notes" side-by-side (Puzzle pages only)
        if (mode === 'puzzle') {
            const footerY = (pageH - mB - 0.6) * dpi;
            const descW = sSafeW * 0.60; // 60% for Solution Description
            const notesX = smL + 0.3 * dpi + descW + 0.25 * dpi;
            const rightEdge = smL + sSafeW - 0.3 * dpi;

            ctx.fillStyle = '#1a1a1a';
            ctx.textAlign = 'left';
            ctx.font = `bold ${8 * 3}px 'Inter', sans-serif`;

            // Left zone: Solution
            ctx.fillText('Solution:', smL + 0.3 * dpi, footerY);
            ctx.strokeStyle = '#282828';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            // Single line under Solution
            ctx.moveTo(smL + 0.3 * dpi, footerY + 0.36 * dpi);
            ctx.lineTo(smL + 0.3 * dpi + descW, footerY + 0.36 * dpi);
            ctx.stroke();

            // Right zone: Notes
            ctx.fillStyle = '#1a1a1a';
            ctx.fillText('Notes:', notesX, footerY);
            ctx.beginPath();
            ctx.moveTo(notesX, footerY + 0.16 * dpi);
            ctx.lineTo(rightEdge, footerY + 0.16 * dpi);
            ctx.moveTo(notesX, footerY + 0.36 * dpi);
            ctx.lineTo(rightEdge, footerY + 0.36 * dpi);
            ctx.stroke();
        }

        // 3. Puzzle
        const isColor = this.project.isColorMode && this.project.palette && Object.keys(this.project.palette).length > 2;
        const legendRows = 3;
        const legendLineHeight = 0.18;
        const legendHeight = isColor ? (legendRows * legendLineHeight) : 0;
        const legendGap = isColor ? 0.15 : 0;
        const footerGap = isColor ? 0.15 : 0.05;

        const effectiveUsableWidthInches = pageW - mL - mR - (hInset * 2);
        const localLimitYInches = pageH - mB - footerSpace - footerGap - legendHeight - legendGap;

        const puzzleCanvas = this.renderer.renderCroppedExport(mode, dpi, effectiveUsableWidthInches);
        let pW = effectiveUsableWidthInches * dpi;
        let pH = pW * (puzzleCanvas.height / puzzleCanvas.width);

        const maxPH = (localLimitYInches - vInset - (mT + vInset) - labelRoom) * dpi;
        if (pH > maxPH) {
            pH = maxPH;
            pW = pH * (puzzleCanvas.width / puzzleCanvas.height);
        }

        const pX = (mL + hInset) * dpi + (effectiveUsableWidthInches * dpi - pW) / 2;
        const pY = (mT + vInset) * dpi + Math.max(0, (localLimitYInches - vInset - (mT + vInset) - labelRoom - (pH / dpi)) * dpi / 2);

        // Label
        ctx.textAlign = 'center';
        ctx.fillStyle = '#000000';
        ctx.font = `bold ${14 * 3}px 'Inter', sans-serif`;
        const labelText = mode === 'puzzle' ? "Puzzle" : "Solution";
        ctx.fillText(labelText, pX + pW / 2, pY + 0.1 * dpi);

        ctx.drawImage(puzzleCanvas, pX, pY + labelRoom * dpi, pW, pH);

        if (mode === 'puzzle' && isColor) {
            NonogramExporter.drawColorLegendToCanvas(ctx, this.project.palette, pX, pY + (labelRoom + pH / dpi + legendGap) * dpi, pW, dpi);
        }

        // Add Design Name only for solutions
        if (mode === 'solution') {
            ctx.font = `${8 * 3}px 'Inter', sans-serif`;
            ctx.fillText(this.project.name || 'Untitled', pX + pW / 2, pY + labelRoom * dpi + pH + 0.2 * dpi);
        }

        // Side-aligned metadata if requested (not currently used in single export but helper exists)
        return canvas;
    }

    static drawPageDecorations(pdf, bookWidth, bookHeight, mL, mR, mT, mB, showFooter = true) {
        const safeW = bookWidth - mL - mR;
        const safeH = bookHeight - mT - mB;
        const charcoal = 40;

        // (Page border and corner accents intentionally omitted)

        // 3. Footer: two labeled zones — Solution Description + Notes (single-puzzle pages only)
        if (showFooter) {
            const footerY = bookHeight - mB - 0.6;
            const innerW = safeW - 0.6; // total line span (inset 0.3" each side)
            const descW = innerW * 0.60; // 60% for Solution Description
            const descStartX = mL + 0.3;
            const notesStartX = descStartX + descW + 0.25;
            const lineEndX = mL + 0.3 + innerW;

            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(9);
            pdf.setTextColor(20);

            // Left zone label
            pdf.text('Solution:', descStartX, footerY);
            // Right zone label
            pdf.text('Notes:', notesStartX, footerY);
            
            pdf.setDrawColor(charcoal);
            pdf.setLineWidth(0.005);
            // Solution ruling line (single line)
            pdf.line(descStartX, footerY + 0.35, descStartX + descW, footerY + 0.35);
            // Notes ruling lines (two lines)
            pdf.line(notesStartX, footerY + 0.15, lineEndX, footerY + 0.15);
            pdf.line(notesStartX, footerY + 0.35, lineEndX, footerY + 0.35);
        }
    }

    /**
     * Draws Solving Time and Notes beside a puzzle for multi-puzzle layouts
     */
    static drawPuzzleMetadataBeside(pdf, pX, pY, pW, pH, isRightOfPuzzle, bookWidth, marginR, palette = null) {
        const charcoal = 40;
        const padding = 0.4; // Safety padding from puzzle
        
        // Block sizing
        let areaW = 1.9; // Narrower for border safety
        const blockHeight = 0.95; // Estimated total height of the metadata block
        
        // 1. Vertical Centering relative to puzzle
        const metadataY = pY + (pH / 2) - (blockHeight / 2) + 0.15; // +0.15 for text baseline

        // 2. Horizontal Placement with border safety
        let startX;
        if (isRightOfPuzzle) {
            startX = pX + pW + padding;
        } else {
            // Left of puzzle
            startX = pX - padding - areaW;
        }

        // 3. Draw Content
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(charcoal);

        pdf.text('Solution:', startX, metadataY);
        pdf.setFontSize(7);
        pdf.text('Notes:', startX, metadataY + 0.48);
        
        pdf.setDrawColor(charcoal);
        pdf.setLineWidth(0.005);
        
        // Ruling line for Solution zone (single line)
        const linePadding = 0.05;
        pdf.setLineWidth(0.004);
        pdf.line(startX + linePadding, metadataY + 0.28, startX + areaW - linePadding, metadataY + 0.28);
        // Ruling line for Notes zone (two lines)
        pdf.line(startX + linePadding, metadataY + 0.62, startX + areaW - linePadding, metadataY + 0.62);
        pdf.line(startX + linePadding, metadataY + 0.76, startX + areaW - linePadding, metadataY + 0.76);

        // 4. Decorative vertex marker (Inside border safety)
        pdf.setFillColor(charcoal);
        pdf.rect(startX - 0.08, metadataY - 0.08, 0.04, 0.04, 'F');

        // 5. Vertical legend stacked in columns
        if (palette && Object.keys(palette).length > 2) {
            const legendY = metadataY + 0.98;
            const maxHeight = (pY + pH) - legendY;
            NonogramExporter.drawVerticalColorLegend(pdf, palette, startX, legendY, areaW, maxHeight);
        }
    }

    static getKDPColorLabelsMap(palette) {
        if (!palette) return {};
        
        // Exact label map for the 26 MASTER_PALETTE colors by hex code (case-insensitive)
        const masterLabels = {
            '#FFFFFF': 'WHITE',
            '#0A0A0A': 'BLACK',
            '#36454F': 'DARK GREY',
            '#A9A9A9': 'LIGHT GREY',
            '#3F0113': 'BROWN',
            '#D2B48C': 'TAN',
            '#DC143C': 'CRIMSON',
            '#CE2029': 'RED',
            '#FF7518': 'ORANGE',
            '#EAA221': 'GOLD',
            '#FFF44F': 'YELLOW',
            '#80FF00': 'LIME GREEN',
            '#4CBB17': 'GREEN',
            '#228B22': 'FOREST GREEN',
            '#008080': 'TEAL',
            '#87CEEB': 'SKY BLUE',
            '#4169E1': 'ROYAL BLUE',
            '#800080': 'PURPLE',
            '#8080FF': 'MEDIUM BLUE',
            '#000080': 'NAVY',
            '#FF00FF': 'MAGENTA',
            '#FFA6C9': 'PINK',
            '#FA8072': 'SALMON',
            '#E5E4D2': 'CREAM',
            '#808000': 'OLIVE',
            '#8B4513': 'LIGHT BROWN'
        };

        const labelsMap = {};
        const colors = Object.values(palette).filter(col => col.name && col.name.toLowerCase() !== 'background');
        
        colors.forEach(col => {
            const hexUpper = col.hex ? col.hex.toUpperCase() : '';
            if (masterLabels[hexUpper]) {
                labelsMap[col.hex] = masterLabels[hexUpper];
            } else {
                // Fallback to name or category if it's a custom hex
                labelsMap[col.hex] = col.name ? col.name.toUpperCase() : 'COLOR';
            }
        });

        return labelsMap;
    }

    /**
     * Draws a vertical color legend stacked in columns.
     */
    static drawVerticalColorLegend(pdf, palette, x, y, maxWidth, maxHeight) {
        if (!palette) return;
        const colors = Object.values(palette).filter(col => col.name && col.name.toLowerCase() !== 'background');
        if (colors.length <= 1) return;

        const labelsMap = NonogramExporter.getKDPColorLabelsMap(palette);

        pdf.setFont("helvetica", "normal");

        // Base layout variables
        let fontSize = 8;
        let swatchSize = 0.15;
        let gap = 0.05;
        let lineHeight = 0.22;

        const allowedHeight = Math.max(1, maxHeight);
        
        // Calculate columns: if colors fit in 1 column, use 1 to give maximum width for labels.
        // Otherwise, split into 2 columns and optimize spacing to maximize text area.
        let linesPerCol = Math.floor(allowedHeight / lineHeight);
        let numCols = colors.length <= linesPerCol ? 1 : 2;

        if (numCols === 2) {
            fontSize = 7;
            swatchSize = 0.12;
            gap = 0.03;
            lineHeight = 0.18;
            linesPerCol = Math.floor(allowedHeight / lineHeight);
        }

        pdf.setFontSize(fontSize);
        const colWidth = maxWidth / numCols;

        let currentX = x;
        let currentY = y;

        colors.forEach(col => {
            if (currentY + lineHeight > y + allowedHeight) {
                currentX += colWidth;
                currentY = y;
            }

            pdf.setFillColor(col.hex);
            pdf.rect(currentX, currentY, swatchSize, swatchSize, 'F');
            pdf.setDrawColor(200);
            pdf.setLineWidth(0.005);
            pdf.rect(currentX, currentY, swatchSize, swatchSize, 'S');
            
            pdf.setTextColor(40);
            let name = labelsMap[col.hex] || col.name || 'COLOR';
            const maxTextWidth = colWidth - swatchSize - gap - 0.02;
            if (pdf.getTextWidth(name) > maxTextWidth) {
                while (name.length > 0 && pdf.getTextWidth(name + '..') > maxTextWidth) {
                    name = name.substring(0, name.length - 1);
                }
                name += '..';
            }

            pdf.text(name, currentX + swatchSize + gap, currentY + swatchSize - (fontSize === 8 ? 0.04 : 0.03));
            
            currentY += lineHeight;
        });
    }

    /**
     * Draws a tidy, grid-aligned color legend below a puzzle.
     * Uses a 3-column layout to ensure alignment and prevent clipping.
     */
    static drawColorLegend(pdf, palette, x, y, maxWidth) {
        if (!palette) return;
        const colors = Object.values(palette).filter(col => col.name && col.name.toLowerCase() !== 'background');
        if (colors.length <= 1) return;

        const labelsMap = NonogramExporter.getKDPColorLabelsMap(palette);

        pdf.setFont("helvetica", "normal");
        
        const maxItems = 12;
        const activeColors = colors.slice(0, maxItems);

        // Dynamically search for the maximum number of columns (up to 4) that allows all labels to fit without truncation
        let numCols = Math.min(4, activeColors.length);
        let selectedLayout = null;

        while (numCols >= 1) {
            let fontSize, swatchSize, gap, lineHeight;
            if (numCols === 4) {
                fontSize = 6.0; swatchSize = 0.10; gap = 0.03; lineHeight = 0.15;
            } else if (numCols === 3) {
                fontSize = 6.5; swatchSize = 0.11; gap = 0.03; lineHeight = 0.17;
            } else if (numCols === 2) {
                fontSize = 7.5; swatchSize = 0.13; gap = 0.04; lineHeight = 0.20;
            } else {
                fontSize = 8.0; swatchSize = 0.14; gap = 0.05; lineHeight = 0.22;
            }

            pdf.setFontSize(fontSize);
            
            // Measure the max text width in each column for this layout (in inches)
            const maxLabelWidths = Array(numCols).fill(0);
            activeColors.forEach((col, idx) => {
                const c = idx % numCols;
                const name = labelsMap[col.hex] || col.name || 'COLOR';
                const textWidth = pdf.getTextWidth(name);
                if (textWidth > maxLabelWidths[c]) {
                    maxLabelWidths[c] = textWidth;
                }
            });

            // Compute total width needed with a small column gap
            const columnGap = 0.18; // gap between columns in inches
            let totalWidthNeeded = 0;
            for (let c = 0; c < numCols; c++) {
                totalWidthNeeded += swatchSize + gap + maxLabelWidths[c] + 0.02;
                if (c < numCols - 1) {
                    totalWidthNeeded += columnGap;
                }
            }

            if (totalWidthNeeded <= maxWidth || numCols === 1) {
                selectedLayout = { numCols, fontSize, swatchSize, gap, lineHeight, maxLabelWidths, totalWidthNeeded, columnGap };
                break;
            }
            numCols--;
        }

        const { numCols: finalNumCols, fontSize: finalFontSize, swatchSize, gap, lineHeight, maxLabelWidths, totalWidthNeeded, columnGap } = selectedLayout;
        pdf.setFontSize(finalFontSize);

        // Center the packed legend horizontally if it's narrower than the grid width
        const startX = x + Math.max(0, (maxWidth - totalWidthNeeded) / 2);

        // Calculate starting X coordinates for each column
        const colX = [];
        let runningX = startX;
        for (let c = 0; c < finalNumCols; c++) {
            colX.push(runningX);
            const colW = swatchSize + gap + maxLabelWidths[c] + 0.02;
            runningX += colW + columnGap;
        }

        console.log(`[drawColorLegend] maxWidth: ${maxWidth.toFixed(3)}", selected numCols: ${finalNumCols}, fontSize: ${finalFontSize}pt, totalWidthNeeded: ${totalWidthNeeded.toFixed(3)}"`);

        activeColors.forEach((col, i) => {
            const r = Math.floor(i / finalNumCols);
            const c = i % finalNumCols;
            
            const currentX = colX[c];
            const currentY = y + (r * lineHeight);

            // Swatch
            pdf.setFillColor(col.hex);
            pdf.rect(currentX, currentY, swatchSize, swatchSize, 'F');
            pdf.setDrawColor(200);
            pdf.setLineWidth(0.003);
            pdf.rect(currentX, currentY, swatchSize, swatchSize, 'S');
            
            // Text Label
            pdf.setTextColor(60);
            let name = labelsMap[col.hex] || col.name || 'COLOR';
            const textWidth = pdf.getTextWidth(name);
            const maxTextWidth = (finalNumCols === 1) ? (maxWidth - swatchSize - gap - 0.02) : maxLabelWidths[c];
            let isTruncated = false;
            
            if (textWidth > maxTextWidth) {
                isTruncated = true;
                while (name.length > 0 && pdf.getTextWidth(name + '..') > maxTextWidth) {
                    name = name.substring(0, name.length - 1);
                }
                name += '..';
            }

            console.log(`  - Label #${i}: "${labelsMap[col.hex] || col.name}" (width: ${textWidth.toFixed(3)}"), truncated? ${isTruncated} => "${name}"`);

            pdf.text(name, currentX + swatchSize + gap, currentY + swatchSize - 0.03);
        });
    }

    /**
     * Draws a tidy, grid-aligned color legend below a puzzle on a canvas.
     * Keeps canvas exports identical to PDF rendering.
     */
    static drawColorLegendToCanvas(ctx, palette, x, y, maxWidth, dpi) {
        if (!palette) return;
        const colors = Object.values(palette).filter(col => col.name && col.name.toLowerCase() !== 'background');
        if (colors.length <= 1) return;

        const labelsMap = NonogramExporter.getKDPColorLabelsMap(palette);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        
        const maxItems = 12;
        const activeColors = colors.slice(0, maxItems);

        // Dynamically search for the maximum number of columns (up to 4) that allows all labels to fit without truncation
        let numCols = Math.min(4, activeColors.length);
        let selectedLayout = null;

        while (numCols >= 1) {
            let fontSizePt, swatchSize, gap, lineHeight;
            if (numCols === 4) {
                fontSizePt = 6.0; swatchSize = 0.10 * dpi; gap = 0.03 * dpi; lineHeight = 0.15 * dpi;
            } else if (numCols === 3) {
                fontSizePt = 6.5; swatchSize = 0.11 * dpi; gap = 0.03 * dpi; lineHeight = 0.17 * dpi;
            } else if (numCols === 2) {
                fontSizePt = 7.5; swatchSize = 0.13 * dpi; gap = 0.04 * dpi; lineHeight = 0.20 * dpi;
            } else {
                fontSizePt = 8.0; swatchSize = 0.14 * dpi; gap = 0.05 * dpi; lineHeight = 0.22 * dpi;
            }

            ctx.font = `${fontSizePt * 3}px 'Inter', sans-serif`;
            
            // Measure the max text width in each column for this layout (in pixels)
            const maxLabelWidths = Array(numCols).fill(0);
            activeColors.forEach((col, idx) => {
                const c = idx % numCols;
                const name = labelsMap[col.hex] || col.name || 'COLOR';
                const textWidth = ctx.measureText(name).width;
                if (textWidth > maxLabelWidths[c]) {
                    maxLabelWidths[c] = textWidth;
                }
            });

            // Compute total width needed with a small column gap
            const columnGap = 0.18 * dpi; // gap between columns in pixels
            let totalWidthNeeded = 0;
            for (let c = 0; c < numCols; c++) {
                totalWidthNeeded += swatchSize + gap + maxLabelWidths[c] + 0.02 * dpi;
                if (c < numCols - 1) {
                    totalWidthNeeded += columnGap;
                }
            }

            if (totalWidthNeeded <= maxWidth || numCols === 1) {
                selectedLayout = { numCols, fontSizePt, swatchSize, gap, lineHeight, maxLabelWidths, totalWidthNeeded, columnGap };
                break;
            }
            numCols--;
        }

        const { numCols: finalNumCols, fontSizePt, swatchSize, gap, lineHeight, maxLabelWidths, totalWidthNeeded, columnGap } = selectedLayout;
        ctx.font = `${fontSizePt * 3}px 'Inter', sans-serif`;

        // Center the packed legend horizontally if it's narrower than the grid width
        const startX = x + Math.max(0, (maxWidth - totalWidthNeeded) / 2);

        // Calculate starting X coordinates for each column
        const colX = [];
        let runningX = startX;
        for (let c = 0; c < finalNumCols; c++) {
            colX.push(runningX);
            const colW = swatchSize + gap + maxLabelWidths[c] + 0.02 * dpi;
            runningX += colW + columnGap;
        }

        console.log(`[drawColorLegendToCanvas] maxWidth: ${maxWidth.toFixed(1)}px, selected numCols: ${finalNumCols}, fontSize: ${fontSizePt}pt, totalWidthNeeded: ${totalWidthNeeded.toFixed(1)}px`);

        activeColors.forEach((col, i) => {
            const r = Math.floor(i / finalNumCols);
            const c = i % finalNumCols;
            
            const currentX = colX[c];
            const currentY = y + (r * lineHeight);

            // Swatch
            ctx.fillStyle = col.hex;
            ctx.fillRect(currentX, currentY, swatchSize, swatchSize);
            ctx.strokeStyle = '#c8c8c8';
            ctx.lineWidth = 0.003 * dpi;
            ctx.strokeRect(currentX, currentY, swatchSize, swatchSize);
            
            // Text Label
            ctx.fillStyle = '#3c3c3c';
            let name = labelsMap[col.hex] || col.name || 'COLOR';
            const textWidth = ctx.measureText(name).width;
            const maxTextWidth = (finalNumCols === 1) ? (maxWidth - swatchSize - gap - 0.02 * dpi) : maxLabelWidths[c];
            let isTruncated = false;
            
            if (textWidth > maxTextWidth) {
                isTruncated = true;
                while (name.length > 0 && ctx.measureText(name + '..').width > maxTextWidth) {
                    name = name.substring(0, name.length - 1);
                }
                name += '..';
            }

            console.log(`  - Label #${i}: "${labelsMap[col.hex] || col.name}" (width: ${textWidth.toFixed(1)}px), truncated? ${isTruncated} => "${name}"`);

            ctx.fillText(name, currentX + swatchSize + gap, currentY + swatchSize - 0.03 * dpi);
        });
    }

    /**
     * Get puzzle canvas blob (for dashboard thumbnail or other usage)
     */
    getPuzzleBlob() {
        return new Promise((resolve) => {
            const canvas = this.renderer.renderForExport('puzzle', 72);
            canvas.toBlob(resolve, 'image/png');
        });
    }

    _sanitizeName() {
        const name = this.project.name || this.project.title || 'nonogram';
        return name
            .replace(/[^a-zA-Z0-9_\- ]/g, '')
            .replace(/\s+/g, '_')
            .toLowerCase();
    }

    _downloadFile(dataUrl, filename) {
        const link = document.createElement('a');
        link.download = filename;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }
}
