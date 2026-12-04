/**
 * ChessExporter — KDP-ready PDF export for chess tactics workbooks.
 *
 * Produces a multi-chapter PDF with:
 *   • Chapter title pages
 *   • 2-puzzle-per-page puzzle pages (board + hint + QR placeholder)
 *   • Solutions section (6-up small boards per page)
 *
 * Uses jsPDF (already installed) + BoardRenderer canvas rendering.
 * Board images are rendered at 300-DPI equivalent then embedded as JPEG.
 */

import { BoardRenderer } from './BoardRenderer.js';
import { FenParser } from './FenParser.js';
import { Chess } from 'chess.js';

// ─── KDP page constants ────────────────────────────────────────────────────────
// Standard KDP 6.69×9.61"
const PAGE = {
    W: 6.69,    // trim width  (inches)
    H: 9.61,    // trim height (inches)
    ML: 0.85,   // inner margin (accommodate border)
    MR: 0.85,   // outer margin
    MT: 0.85,   // top margin
    MB: 0.85,   // bottom margin
};

// Derived safe area
const SAFE_W = PAGE.W - PAGE.ML - PAGE.MR;   // 4.91"
const SAFE_H = PAGE.H - PAGE.MT - PAGE.MB;   // 7.91"

// Rendering resolution for board images (pixels per inch)
const DPI = 300; // Increased to 300 DPI for sharper print output on larger boards

// Chess board: rendered as a square that fills ~45% of the safe width
const BOARD_IN = 3.25; // board size in inches on the page (scaled up for 8.5x11)

// ─── ChessExporter ────────────────────────────────────────────────────────────

export class ChessExporter {
    constructor(project) {
        this.project = project;
        this.renderer = new BoardRenderer();
        this._pdf = null;
    }

    // ── Public entry point ────────────────────────────────────────────────────

    _parsePuzzleFilter(filterStr) {
        if (!filterStr || !filterStr.trim()) return null;

        const terms = filterStr.split(',').map(s => s.trim()).filter(Boolean);

        return (puzzle) => {
            if (!puzzle.id) return false;
            const targetId = puzzle.id.trim().toLowerCase();

            const getNum = s => {
                const match = s.match(/-(\d+)$/) || s.match(/(\d+)$/);
                return match ? parseInt(match[1]) : 0;
            };
            const pNum = getNum(targetId);

            for (const term of terms) {
                let isRange = false;
                let startStr = '', endStr = '';

                if (term.includes(' - ')) {
                    const chunks = term.split(' - ');
                    startStr = chunks[0].trim();
                    endStr = chunks[1].trim();
                    isRange = true;
                } else if (term.toLowerCase().includes(' to ')) {
                    const chunks = term.toLowerCase().split(' to ');
                    startStr = chunks[0].trim();
                    endStr = chunks[1].trim();
                    isRange = true;
                } else if (term.match(/^[a-z0-9]+-\d+-[a-z0-9]+-\d+$/i)) {
                    const chunks = term.split('-');
                    startStr = chunks[0] + '-' + chunks[1];
                    endStr = chunks[2] + '-' + chunks[3];
                    isRange = true;
                } else if (term.match(/^\d+-\d+$/)) {
                    const chunks = term.split('-');
                    startStr = chunks[0];
                    endStr = chunks[1];
                    isRange = true;
                }

                if (isRange) {
                    const sNum = getNum(startStr);
                    const eNum = getNum(endStr);

                    if (pNum >= sNum && pNum <= eNum) {
                        return true;
                    }
                } else {
                    const termNum = getNum(term);
                    if (targetId === term.toLowerCase() || targetId.includes(term.toLowerCase()) || (termNum > 0 && pNum === termNum)) {
                        return true;
                    }
                }
            }
            return false;
        };
    }

    _ensurePage() {
        if (!this._pdf) return;
        if (this._isFirstPage) {
            this._isFirstPage = false;
        } else {
            this._pdf.addPage();
        }
    }



    /**
     * Build the full book PDF and trigger a download.
     * @param {Object} options - Export settings { includePuzzles, includeSolutions, pageRange }
     * @param {function} onProgress - optional (stepLabel, pct) callback
     */
    async exportBook(options = {}, onProgress = null) {
        if (typeof options === 'function') {
            onProgress = options;
            options = {};
        }
        const { includePuzzles = true, includeSolutions = true, puzzleFilter = null } = options;
        const filterFn = this._parsePuzzleFilter(puzzleFilter);

        await this.renderer.loadPieces();

        const { jsPDF } = await import('jspdf');

        this._pdf = new jsPDF({
            orientation: 'portrait',
            unit: 'in',
            format: [PAGE.W, PAGE.H],
            compress: true,
        });

        this._isFirstPage = true;

        const chapters = this.project.chapters;
        const totalSteps = chapters.length * 2 + 2;
        let step = 0;

        const tick = (label) => {
            step++;
            onProgress?.(label, Math.round((step / totalSteps) * 100));
        };

        // ── Chapter pages ─────────────────────────────────────────────────────
        let bookPuzzleNum = 1; // global counter across all chapters
        if (includePuzzles) {
            for (const chapter of chapters) {
                let puzzles = this._getPuzzlesForChapter(chapter);
                if (filterFn) puzzles = puzzles.filter(filterFn);
                if (puzzles.length === 0) continue;

                tick(`Chapter: ${chapter.title}`);

                const drills = puzzles.filter(p => p.role !== 'example');
                const examples = puzzles.filter(p => p.role === 'example');

                // Track running puzzle number within this chapter page batch
                // Global number is maintained by the outer bookPuzzleNum variable

                // Examples first: 2 per page (more teaching room)
                for (let i = 0; i < examples.length; i += 2) {
                    this._ensurePage();
                    this._drawPuzzlePage(examples.slice(i, i + 2), chapter, true, bookPuzzleNum);
                    bookPuzzleNum += examples.slice(i, i + 2).length;
                }

                // Drills: 6 per page (2x3 grid) — always, regardless of hints
                for (let i = 0; i < drills.length; i += 6) {
                    this._ensurePage();
                    this._drawPuzzlePage(drills.slice(i, i + 6), chapter, false, bookPuzzleNum);
                    bookPuzzleNum += drills.slice(i, i + 6).length;
                }

                tick(`Puzzles: ${chapter.title}`);
            }
        }

        // ── Solutions section ─────────────────────────────────────────────────
        if (includeSolutions) {
            let isFirstSection = true;
            let solPuzzleNum = 1;
            for (const chapter of chapters) {
                let chapterPuzzles = this._getPuzzlesForChapter(chapter);
                if (filterFn) chapterPuzzles = chapterPuzzles.filter(filterFn);
                if (chapterPuzzles.length === 0) continue;

                // Always use the standard solutions section for book exports
                this._drawSolutionsSection(chapterPuzzles, isFirstSection, solPuzzleNum);
                solPuzzleNum += chapterPuzzles.length;
                isFirstSection = false;
                tick('Solutions: ' + chapter.title);
            }
        }

        // ── Save ──────────────────────────────────────────────────────────────
        const fileName = this._sanitize(this.project.name) + '_KDP.pdf';
        this._pdf.save(fileName);
        tick('Done');
    }

    /**
     * Special 3-up export specifically for Chapter 1 (or any individual chapter).
     * Includes hints alongside board and explanations on solutions page.
     */
    async exportSpecialChapter(chapterId, options = {}, onProgress = null) {
        if (typeof options === 'function') {
            onProgress = options;
            options = {};
        }
        const { includePuzzles = true, includeSolutions = true, puzzleFilter = null, startNum = 1 } = options;
        const filterFn = this._parsePuzzleFilter(puzzleFilter);

        await this.renderer.loadPieces();
        const { jsPDF } = await import('jspdf');

        this._pdf = new jsPDF({
            orientation: 'portrait',
            unit: 'in',
            format: [PAGE.W, PAGE.H],
            compress: true,
        });

        this._isFirstPage = true;

        const chapters = this.project.chapters;
        const chapter = chapters.find(c => c.id === chapterId);
        if (!chapter) throw new Error("Chapter not found");

        let puzzles = this._getPuzzlesForChapter(chapter);
        if (filterFn) puzzles = puzzles.filter(filterFn);
        if (puzzles.length === 0) throw new Error("No puzzles matched the filter in this chapter");

        const totalSteps = Math.ceil(puzzles.length / 3) + 2;
        let step = 0;
        const tick = (label) => { step++; onProgress?.(label, Math.round((step / totalSteps) * 100)); };

        tick(`Chapter: ${chapter.title}`);

        if (includePuzzles) {
            const drills = puzzles.filter(p => p.role !== 'example');
            const examples = puzzles.filter(p => p.role === 'example');

            let puzzleNum = startNum;
            for (let i = 0; i < examples.length; i += 2) {
                this._ensurePage();
                this._drawPuzzlePage(examples.slice(i, i + 2), chapter, true, puzzleNum);
                puzzleNum += examples.slice(i, i + 2).length;
                tick('Rendering page...');
            }

            // 2x3 grid layout — 6 drills per page
            for (let i = 0; i < drills.length; i += 6) {
                this._ensurePage();
                this._drawPuzzlePage(drills.slice(i, i + 6), chapter, false, puzzleNum);
                puzzleNum += drills.slice(i, i + 6).length;
                tick('Rendering page...');
            }
        }

        if (includeSolutions) {
            this._drawSolutionsSection(puzzles, true, startNum);
            tick('Solutions');
        }

        // Save
        const fileName = this._sanitize(chapter.title) + '_Special.pdf';
        this._pdf.save(fileName);
        tick('Done');
    }

    /**
     * Export a single puzzle in the special layout format (1 page puzzle, 1 page solution).
     */
    async exportSinglePuzzle(puzzle, chapter, onProgress = null) {
        await this.renderer.loadPieces();
        const { jsPDF } = await import('jspdf');

        this._pdf = new jsPDF({
            orientation: 'portrait',
            unit: 'in',
            format: [PAGE.W, PAGE.H],
            compress: true,
        });
        this._isFirstPage = true;

        // Render the puzzle page
        onProgress?.('Rendering Puzzle...', 30);
        this._ensurePage();
        this._drawSpecialPuzzlePage([puzzle], chapter, 1); // Pass puzzleNum 1

        // Render the solution page
        onProgress?.('Rendering Solution...', 60);
        this._ensurePage();
        this._drawSpecialSolutionsSection([puzzle], true, 1);

        // Save
        onProgress?.('Saving...', 90);
        const fileName = this._sanitize(puzzle.id || 'single_puzzle') + '.pdf';
        this._pdf.save(fileName);
        onProgress?.('Done', 100);
    }

    // ── Page renderers ────────────────────────────────────────────────────────

    _drawHalfTitle() {
        const pdf = this._pdf;
        const cx = PAGE.W / 2;

        // Background rule at top
        this._drawTopRule();

        // Series label
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.setTextColor(120);
        const band = this._bandLabel();
        pdf.text(band.toUpperCase(), cx, PAGE.MT + 0.6, { align: 'center' });

        // Main title
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(28);
        pdf.setTextColor(20);
        const titleLines = pdf.splitTextToSize(this.project.name, SAFE_W - 0.5);
        pdf.text(titleLines, cx, PAGE.MT + 1.1, { align: 'center' });

        // Subtitle / motif list
        const motifs = [...new Set(this.project.puzzles.map(p => p.motif).filter(Boolean))].slice(0, 5);
        if (motifs.length) {
            pdf.setFont('helvetica', 'italic');
            pdf.setFontSize(11);
            pdf.setTextColor(90);
            const motifStr = motifs.map(m => this._formatMotif(m)).join('  ·  ');
            pdf.text(motifStr, cx, PAGE.MT + 1.9, { align: 'center' });
        }

        // Chess board decoration (mini board pattern, no pieces)
        this._drawDecorativeMiniBoard(cx - 0.85, PAGE.MT + 2.3, 1.7);

        // Puzzle count block
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(60);
        const count = this.project.puzzles.length;
        pdf.text(`${count} carefully curated puzzle${count !== 1 ? 's' : ''}`, cx, PAGE.MT + 4.5, { align: 'center' });

        // Bottom rule + companion URL
        this._drawBottomRule();
        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(8);
        pdf.setTextColor(140);
        if (this.project.companionBaseUrl) {
            pdf.text(`Animated solutions: ${this.project.companionBaseUrl}`, cx, PAGE.H - PAGE.MB - 0.25, { align: 'center' });
        }
    }

    _drawChapterOpener(chapter, chapterNum) {
        const pdf = this._pdf;
        const cx = PAGE.W / 2;

        this._drawTopRule();

        // Chapter number
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(140);
        pdf.text(`CHAPTER ${chapterNum}`, cx, PAGE.MT + 0.55, { align: 'center' });

        // Chapter title
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(22);
        pdf.setTextColor(20);
        const lines = pdf.splitTextToSize(chapter.title, SAFE_W - 0.4);
        pdf.text(lines, cx, PAGE.MT + 1.0, { align: 'center' });

        // Motif badge line
        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(10);
        pdf.setTextColor(100);
        pdf.text(this._formatMotif(chapter.motif), cx, PAGE.MT + 1.5, { align: 'center' });

        // Thin rule below heading
        pdf.setDrawColor(200);
        pdf.setLineWidth(0.005);
        pdf.line(PAGE.ML + 0.5, PAGE.MT + 1.7, PAGE.W - PAGE.MR - 0.5, PAGE.MT + 1.7);

        // Instruction text (if present)
        if (chapter.instruction && chapter.instruction.trim()) {
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(10);
            pdf.setTextColor(50);
            const instrLines = pdf.splitTextToSize(chapter.instruction.trim(), SAFE_W);
            pdf.text(instrLines, PAGE.ML, PAGE.MT + 2.1);
        } else {
            // Generic intro if no instruction written yet
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(10);
            pdf.setTextColor(100);
            const intro = `In this chapter you will practise the ${this._formatMotif(chapter.motif)} motif. ` +
                `Study each position carefully before moving the pieces. ` +
                `Look for forcing sequences that exploit the key pattern.`;
            const introLines = pdf.splitTextToSize(intro, SAFE_W);
            pdf.text(introLines, PAGE.ML, PAGE.MT + 2.1);
        }

        // Stats row at bottom
        const puzzles = this._getPuzzlesForChapter(chapter);
        const ratings = puzzles.map(p => p.puzzleRating).filter(Boolean);
        const avgRating = ratings.length ? Math.round(ratings.reduce((a, b) => a + b, 0) / ratings.length) : null;

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.setTextColor(120);
        const statsY = PAGE.H - PAGE.MB - 0.6;
        pdf.text(`${puzzles.length} PUZZLES`, PAGE.ML, statsY);
        if (avgRating) pdf.text(`AVG RATING: ${avgRating}`, cx, statsY, { align: 'center' });
        pdf.text(this._bandLabel(), PAGE.W - PAGE.MR, statsY, { align: 'right' });

        this._drawBottomRule();
    }

    _drawPuzzlePage(puzzles, chapter, isExamplePage, startPuzzleNum = 1) {
        const pdf = this._pdf;

        if (isExamplePage) {
            // 2-up vertical layout for examples (teaching room)
            const halfH = SAFE_H / 2;
            puzzles.forEach((p, i) => {
                const y = PAGE.MT + i * (halfH + 0.1);
                this._drawPuzzleCell(p, PAGE.ML, y, SAFE_W, halfH - 0.2, chapter, startPuzzleNum + i);
                if (i === 0 && puzzles.length > 1) {
                    pdf.setDrawColor(230);
                    pdf.setLineWidth(0.005);
                    pdf.line(PAGE.ML + 0.5, PAGE.MT + halfH, PAGE.W - PAGE.MR - 0.5, PAGE.MT + halfH);
                }
            });
        } else {
            // 2x3 grid layout for drills with optimized margins to fit larger boards (KDP compliant 0.43in gutter, 0.3in top-bottom)
            const marginL = 0.43;
            const marginR = 0.43;
            const marginT = 0.3;
            const marginB = 0.3;
            const usableW = PAGE.W - marginL - marginR;
            const usableH = PAGE.H - marginT - marginB;

            const colGap = 0.08;
            const rowGap = 0.08;
            const cw = (usableW - colGap) / 2;
            const ch = (usableH - rowGap * 2) / 3;

            puzzles.forEach((p, i) => {
                const col = i % 2;
                const row = Math.floor(i / 2);
                const x = marginL + col * (cw + colGap);
                const y = marginT + row * (ch + rowGap);
                this._drawPuzzleCell(p, x, y, cw, ch, chapter, startPuzzleNum + i);
            });

            // Grid lines (vertical divider + two horizontal dividers)
            pdf.setDrawColor(240);
            pdf.setLineWidth(0.004);
            // Vertical divider
            pdf.line(marginL + cw + colGap / 2, marginT + 0.1, marginL + cw + colGap / 2, PAGE.H - marginB - 0.1);
            // Horizontal divider 1
            pdf.line(marginL + 0.1, marginT + ch + rowGap / 2, PAGE.W - marginR - 0.1, marginT + ch + rowGap / 2);
            // Horizontal divider 2
            pdf.line(marginL + 0.1, marginT + 2 * ch + 1.5 * rowGap, PAGE.W - marginR - 0.1, marginT + 2 * ch + 1.5 * rowGap);
        }
    }

    _drawSpecialPuzzlePage(puzzles, chapter, startPuzzleNum = 1) {
        const pdf = this._pdf;
        // 3 rows height calculation
        const rowH = SAFE_H / 3;

        puzzles.forEach((p, i) => {
            const y = PAGE.MT + i * rowH;
            this._drawSpecialPuzzleCell(p, PAGE.ML, y, SAFE_W, rowH, chapter, startPuzzleNum + i);

            // Draw a separator line if it's not the last puzzle on the page
            if (i < 2) {
                pdf.setDrawColor(230);
                pdf.setLineWidth(0.005);
                pdf.line(PAGE.ML + 0.5, y + rowH, PAGE.W - PAGE.MR - 0.5, y + rowH);
            }
        });

        // Header
        pdf.setFont('helvetica', 'italic');
        pdf.setFontSize(7.5);
        pdf.setTextColor(160);
        pdf.text(chapter.title, PAGE.ML, PAGE.MT - 0.15);
    }

    /**
     * Draw one puzzle cell within its allocated rectangle.
     */
    _drawPuzzleCell(puzzle, x, y, w, h, chapter, puzzleNum = 1) {
        const pdf = this._pdf;
        let cy = y + 0.12;

        const isManual = (!puzzle.lichessId && !puzzle.id)
            || (puzzle.lichessId || puzzle.id) === 'manual'
            || (puzzle.lichessId || puzzle.id || '').startsWith('MAN-');

        const targetFen = this._getPostBlunderFen(puzzle, isManual);

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.setTextColor(20);
        const puzzleHeader = `Puzzle ${puzzleNum}`;
        pdf.text(puzzleHeader, x, cy);

        // ── Side to move indicator (offset dynamically to prevent overlapping triple-digit numbers) ──
        const isWhite = puzzle.side !== 'black';
        const sideText = `${isWhite ? 'White' : 'Black'} to move`;

        pdf.setDrawColor(40);
        pdf.setLineWidth(0.01);
        
        let iconOffset = 0.72;
        if (puzzleNum >= 100) {
            iconOffset = 0.85;
        } else if (puzzleNum >= 10) {
            iconOffset = 0.78;
        }
        const iconX = x + iconOffset;
        
        if (isWhite) {
            pdf.circle(iconX, cy - 0.04, 0.06, 'S');
        } else {
            pdf.setFillColor(40);
            pdf.circle(iconX, cy - 0.04, 0.06, 'F');
        }

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(60);
        pdf.text(sideText, iconX + 0.12, cy);
        cy += 0.20;

        // ── Render and draw board (maximized height) ─────────────────────────
        const spaceBelow = 0.35;
        const maxBoardIn = Math.min(w, h - (cy - y) - spaceBelow);
        const boardIn = maxBoardIn * 0.98;
        const boardPx = Math.round(boardIn * DPI);

        const boardCanvas = document.createElement('canvas');
        boardCanvas.width = boardPx;
        boardCanvas.height = boardPx;

        let boardState = null;
        try {
            if (targetFen) {
                boardState = FenParser.parse(targetFen);
            }
            if (!boardState) {
                boardState = FenParser.parse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
            }

            const flipped = puzzle.side === 'black';
            this.renderer.render(boardCanvas, boardState, {
                printMode: true,
                showCoords: true,
                flipped,
            });
        } catch (e) { console.warn(e); }

        const boardImgData = boardCanvas.toDataURL('image/jpeg', 0.92);

        // Final layout coordinates
        const boardX = x + (w - boardIn) / 2;
        // Draw the Board
        pdf.addImage(boardImgData, 'JPEG', boardX, cy, boardIn, boardIn);

        // Hint text (if present) — shown below the board
        const blankY = cy + boardIn + 0.15;
        if (puzzle.hint) {
            pdf.setFont('helvetica', 'italic');
            pdf.setFontSize(7.2);
            pdf.setTextColor(90);
            const hintLines = pdf.splitTextToSize(`Hint: ${puzzle.hint}`, w - 0.1);
            pdf.text(hintLines.slice(0, 1), boardX, blankY);
        }

        // "Your move" answer blank line (ensuring a clear space in "My move:")
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.5);
        pdf.setTextColor(100);
        // Position it 0.30 in (blankY + 0.15) below the board, regardless of hint, keeping vertical alignment uniform
        pdf.text('My move: ________________', boardX, blankY + 0.15);
    }

    _drawSpecialPuzzleCell(puzzle, x, y, w, h, chapter, puzzleNum = 1) {
        const pdf = this._pdf;
        let cy = y + 0.15;

        // Header
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.setTextColor(20);
        const puzzleHeader = `Puzzle ${puzzleNum}`;
        pdf.text(puzzleHeader, x, cy);
        cy += 0.25;

        // Side to move indicator
        const isWhite = puzzle.side !== 'black';
        const sideText = `${isWhite ? 'White' : 'Black'} to move`;

        pdf.setDrawColor(40);
        pdf.setLineWidth(0.01);
        if (isWhite) {
            pdf.circle(x + 0.08, cy - 0.05, 0.07, 'S');
        } else {
            pdf.setFillColor(40);
            pdf.circle(x + 0.08, cy - 0.05, 0.07, 'F');
        }

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        pdf.setTextColor(60);
        pdf.text(sideText, x + 0.22, cy);
        cy += 0.2;

        // Board on the left
        const maxBoardIn = Math.min(w * 0.55, h - (cy - y) - 0.1);
        const boardIn = maxBoardIn * 0.95;
        const boardPx = Math.round(boardIn * DPI);

        const boardCanvas = document.createElement('canvas');
        boardCanvas.width = boardPx;
        boardCanvas.height = boardPx;

        let boardState = null;
        try {
            const isManual = (!puzzle.lichessId && !puzzle.id)
                || (puzzle.lichessId || puzzle.id) === 'manual'
                || (puzzle.lichessId || puzzle.id || '').startsWith('MAN-');
            const targetFen = this._getPostBlunderFen(puzzle, isManual);

            if (targetFen) boardState = FenParser.parse(targetFen);
            if (!boardState) boardState = FenParser.parse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');

            // Puzzle page: show the start position only — NO arrow.
            // The arrow showing the solution move belongs on the Solutions page only.
            this.renderer.render(boardCanvas, boardState, {
                printMode: true,
                showCoords: true,
                flipped: !isWhite,
                arrows: [],
            });
        } catch (e) { console.warn(e); }

        const boardImgData = boardCanvas.toDataURL('image/jpeg', 0.92);
        const boardX = x + 0.1; // push right slightly

        pdf.addImage(boardImgData, 'JPEG', boardX, cy, boardIn, boardIn);

        // Text area on the right — show only the Hint on puzzle pages.
        // The full solution notation is shown on the Solutions page only.
        const textX = boardX + boardIn + 0.3;
        const textW = w - (boardX + boardIn + 0.3) - 0.2;

        if (puzzle.hint) {
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(9);
            pdf.setTextColor(40);
            pdf.text('Hint:', textX, cy + 0.2);
            pdf.setFont('helvetica', 'normal');
            const hintLines = pdf.splitTextToSize(puzzle.hint, textW);
            pdf.text(hintLines, textX, cy + 0.4);
        }

        // Draw a "My move" answer blank line (ensuring a clear space in "My move:")
        const blankY = cy + boardIn - 0.3;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9);
        pdf.setTextColor(100);
        pdf.text('My move: ____________________', textX, blankY);
    }

    _drawSolutionsSection(puzzles, isFirstSection = true, startPuzzleNum = 1) {
        const pdf = this._pdf;
        const cx = PAGE.W / 2;

        this._ensurePage();

        // Solutions header page
        if (isFirstSection) {
            this._drawTopRule();
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(20);
            pdf.setTextColor(20);
            pdf.text('Solutions', cx, PAGE.MT + 0.7, { align: 'center' });

            pdf.setFont('helvetica', 'italic');
            pdf.setFontSize(9);
            pdf.setTextColor(110);
            pdf.text('The first move of each solution is shown with an arrow on the board.', cx, PAGE.MT + 1.1, { align: 'center' });
            this._drawBottomRule();
        } else {
            // Give a tiny bit of space if not first
            this._drawTopRule();
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(14);
            pdf.setTextColor(60);
            pdf.text('Solutions (Continued)', cx, PAGE.MT + 0.7, { align: 'center' });
            pdf.line(PAGE.ML, PAGE.MT + 0.95, PAGE.W - PAGE.MR, PAGE.MT + 0.95);
        }

        // 9-up solution grid: 3 columns × 3 rows with KDP-compliant margins
        const marginL = 0.43;
        const marginR = 0.43;
        const marginT = 0.3;
        const marginB = 0.3;
        const usableW = PAGE.W - marginL - marginR;
        const usableH = PAGE.H - marginT - marginB;

        const cols = 3;
        const rows = 3;
        const perPage = cols * rows;
        const colGap = 0.08;
        const rowGap = 0.08;
        const cellW = (usableW - colGap * (cols - 1)) / cols;
        const cellH = (usableH - rowGap * (rows - 1)) / rows;
        const solBoardIn = cellW; // maximized cellW (1.89 in) board sizes for 9-up layout

        let idx = 0;

        while (idx < puzzles.length) {
            this._ensurePage();

            for (let slot = 0; slot < perPage && idx < puzzles.length; slot++, idx++) {
                const puzzle = puzzles[idx];
                const col = slot % cols;
                const row = Math.floor(slot / cols);

                const cellX = marginL + col * (cellW + colGap);
                const cellY = marginT + row * (cellH + rowGap);

                this._drawSolutionCell(puzzle, cellX, cellY, cellW, cellH, solBoardIn, startPuzzleNum + idx);
            }
        }
    }

    _drawSolutionCell(puzzle, x, y, w, h, boardIn, puzzleNum = 1) {
        const pdf = this._pdf;

        // Render board with solution arrow
        const boardPx = Math.round(boardIn * DPI);
        const canvas = document.createElement('canvas');
        canvas.width = boardPx;
        canvas.height = boardPx;

        const isManual = (!puzzle.lichessId && !puzzle.id)
            || (puzzle.lichessId || puzzle.id) === 'manual'
            || (puzzle.lichessId || puzzle.id || '').startsWith('MAN-');
        const targetFen = this._getPostBlunderFen(puzzle, isManual);

        try {

            let boardState = null;
            if (targetFen) {
                boardState = FenParser.parse(targetFen);
            } else if (puzzle.pgn && puzzle.initialPly != null) {
                const targetPly = puzzle.initialPly + 1;
                boardState = FenParser.fenFromPgn(puzzle.pgn, targetPly).state;
            }
            if (!boardState) boardState = FenParser.parse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');

            const allMoves = puzzle.uciMoves || [];
            let arrowUci = null;
            if (puzzle.solutionMoves && puzzle.solutionMoves.length > 0) {
                arrowUci = puzzle.solutionMoves[0];
            } else {
                arrowUci = isManual ? allMoves[0] : allMoves[1];
            }
            const arrows = (arrowUci && arrowUci.length >= 4) ? [arrowUci] : [];

            this.renderer.render(canvas, boardState, {
                printMode: true,
                showCoords: true,
                flipped: puzzle.side === 'black',
                arrows,
            });
        } catch (e) { /* skip */ }

        const imgData = canvas.toDataURL('image/jpeg', 0.88);

        // ── 1. Header ABOVE the board: "Puzzle N" ──────────────────────────
        const headerH = 0.20;
        const solHeader = `Puzzle ${puzzleNum}`;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.5);
        pdf.setTextColor(20);
        pdf.text(solHeader, x + w / 2, y + 0.12, { align: 'center' }); // shifted text up slightly

        // ── 2. Board shifted down by headerH ────────────────────────────────
        const boardX = x + (w - boardIn) / 2;
        const boardY = y + headerH;
        pdf.addImage(imgData, 'JPEG', boardX, boardY, boardIn, boardIn);

        // ── 3. Solution SAN moves BELOW the board ───────────────────────────
        const belowY = boardY + boardIn + 0.12; // adjusted vertical padding
        const uciMoves = puzzle.uciMoves || [];
        const solMoves = puzzle.solutionMoves || [];

        if (solMoves.length > 0 || uciMoves.length > 0) {
            let fullSan = '';
            try {
                let fenToUse = targetFen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
                fenToUse = this._resetFenMoveCount(fenToUse);
                const game = new Chess(fenToUse);

                // solutionMoves takes priority (user-set, player moves only)
                // For Lichess fallback: skip uciMoves[0] (the blunder)
                const movesToShow = solMoves.length > 0
                    ? solMoves
                    : (isManual ? uciMoves : uciMoves.slice(1));

                let currentNum = game.moveNumber();
                let isWhiteToMove = game.turn() === 'w';
                if (!isWhiteToMove) fullSan = `${currentNum}... `;

                movesToShow.forEach((uci) => {
                    if (isWhiteToMove) fullSan += `${currentNum}. `;
                    const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
                    fullSan += (move ? move.san : uci) + ' ';
                    if (!isWhiteToMove) currentNum++;
                    isWhiteToMove = !isWhiteToMove;
                });
            } catch (e) {
                fullSan = (solMoves.length > 0 ? solMoves : uciMoves).join(' ');
            }

            if (fullSan.trim()) {
                pdf.setFont('helvetica', 'bold');
                pdf.setFontSize(7.5);
                pdf.setTextColor(40);
                const sanLines = pdf.splitTextToSize(fullSan.trim(), w - 0.1);
                // Allow up to 6 lines of solution text in 9-up layout
                pdf.text(sanLines.slice(0, 6), x + w / 2, belowY, { align: 'center' });
            }
        }
    }

    _drawSpecialSolutionsSection(puzzles, isFirstSection = true, startPuzzleNum = 1) {
        const pdf = this._pdf;
        const cx = PAGE.W / 2;

        const cols = 2;
        const rows = 3;
        const perPage = cols * rows;
        const solBoardIn = 1.7; // larger board for 2x3 grid!

        const colGap = 0.30;
        const rowGap = 0.80;      // massive row gap to fit the explanation block
        const cellW = (SAFE_W - colGap * (cols - 1)) / cols;
        const cellH = (SAFE_H - rowGap * (rows - 1)) / rows;

        let idx = 0;
        let puzzleNum = startPuzzleNum;

        while (idx < puzzles.length) {
            this._ensurePage();

            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(7);
            pdf.setTextColor(160);
            pdf.text('SOLUTIONS', PAGE.ML, PAGE.MT - 0.1);

            // For 1st page add title header
            let yOffset = 0;
            if (idx === 0) {
                this._drawTopRule();
                pdf.setFont('helvetica', 'bold');
                pdf.setTextColor(20);
                if (isFirstSection) {
                    pdf.setFontSize(20);
                    pdf.text('Solutions', cx, PAGE.MT + 0.6, { align: 'center' });
                } else {
                    pdf.setFontSize(14);
                    pdf.setTextColor(60);
                    pdf.text('Solutions (Continued)', cx, PAGE.MT + 0.6, { align: 'center' });
                }
                this._drawBottomRule();
                yOffset = 1.1; // push grid down past the header!
            }

            for (let slot = 0; slot < perPage && idx < puzzles.length; slot++) {
                const puzzle = puzzles[idx];
                const col = slot % cols;
                const row = Math.floor(slot / cols);

                // Re-calculate page fit mentally: If first page, maybe fit 3 rows instead of 4
                // A quick hack: row offsets
                if (idx === 0) {
                    // skip calculating different rows, just let it render or push it down
                }

                const cellX = PAGE.ML + col * (cellW + colGap);
                const cellY = PAGE.MT + row * (cellH + rowGap * 0.8) + yOffset;

                // But wait, if yOffset + 4 rows > allowed, we might bleed. 
                // Let's just limit slot count dynamically
                if (cellY + solBoardIn * 1.5 > PAGE.H - PAGE.MB) {
                    // skip drawing, just move to next page
                    break;
                }

                this._drawSpecialSolutionCell(puzzle, cellX, cellY, cellW, cellH, solBoardIn, puzzleNum);
                idx++;
                puzzleNum++;
            }
        }
    }

    _drawSpecialSolutionCell(puzzle, x, y, w, h, boardIn, puzzleNum = 1) {
        const pdf = this._pdf;

        const boardPx = Math.round(boardIn * DPI);
        const canvas = document.createElement('canvas');
        canvas.width = boardPx;
        canvas.height = boardPx;

        const isManual = (!puzzle.lichessId && !puzzle.id) || (puzzle.lichessId || puzzle.id) === 'manual' || (puzzle.lichessId || puzzle.id || '').startsWith('MAN-');
        const targetFen = this._getPostBlunderFen(puzzle, isManual);

        try {

            let boardState = null;
            if (targetFen) {
                boardState = FenParser.parse(targetFen);
            } else if (puzzle.pgn && puzzle.initialPly != null) {
                const targetPly = puzzle.initialPly + 1;
                const parsed = FenParser.fenFromPgn(puzzle.pgn, targetPly);
                boardState = parsed.state;
            }
            if (!boardState) boardState = FenParser.parse('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');

            const allMoves = puzzle.uciMoves || [];
            let arrowUci = null;
            if (puzzle.solutionMoves && puzzle.solutionMoves.length > 0) {
                arrowUci = puzzle.solutionMoves[0];
            } else {
                arrowUci = isManual ? allMoves[0] : allMoves[1];
            }
            const arrows = (arrowUci && arrowUci.length >= 4) ? [arrowUci] : [];

            this.renderer.render(canvas, boardState, {
                printMode: true,
                showCoords: true,
                flipped: puzzle.side === 'black',
                arrows,
            });
        } catch (e) { }

        const imgData = canvas.toDataURL('image/jpeg', 0.88);
        const boardX = x + (w - boardIn) / 2;
        pdf.addImage(imgData, 'JPEG', boardX, y, boardIn, boardIn);

        // Name
        const labelY = y + boardIn + 0.18;
        const solHeader = `Puzzle ${puzzleNum}`;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.setTextColor(40);
        pdf.text(solHeader, x + w / 2, labelY, { align: 'center' });

        // UCI lines + explanation underneath
        const uciMoves = puzzle.uciMoves || [];
        let wrapped = [];

        if (uciMoves.length > 0 || (puzzle.solutionMoves && puzzle.solutionMoves.length > 0)) {
            let fullSan = '';
            try {
                let fenToUse = targetFen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
                fenToUse = this._resetFenMoveCount(fenToUse);
                const game = new Chess(fenToUse);

                const solMoves = puzzle.solutionMoves || [];
                const movesToShow = solMoves.length > 0
                    ? solMoves
                    : (isManual ? uciMoves : uciMoves.slice(1));

                let currentNum = game.moveNumber();
                let isWhiteToMove = game.turn() === 'w';

                if (!isWhiteToMove) fullSan = `${currentNum}... `;

                movesToShow.forEach((uci) => {
                    if (isWhiteToMove) fullSan += `${currentNum}. `;
                    const move = game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
                    fullSan += (move ? move.san : uci) + ' ';

                    if (!isWhiteToMove) currentNum++;
                    isWhiteToMove = !isWhiteToMove;
                });
            } catch (e) {
                const solMoves = puzzle.solutionMoves || [];
                fullSan = (solMoves.length > 0 ? solMoves : uciMoves).join(' ');
            }

            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(8.5);
            const sanLines = pdf.splitTextToSize(fullSan.trim(), w + 0.15);
            wrapped.push(...sanLines);
        }

        if (puzzle.explanation) {
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(8);
            // If there's an explanation, we split it using the normal font
            const explLines = pdf.splitTextToSize(puzzle.explanation.trim(), w + 0.15);
            wrapped.push(...explLines);
        }

        if (wrapped.length > 0) {
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(8);
            pdf.setTextColor(60);
            // In special layout, we have plenty of room, so we show the whole wrapped array
            pdf.text(wrapped, x + w / 2, labelY + 0.18, { align: 'center' });
        }
    }

    // ── Decorative helpers ────────────────────────────────────────────────────

    _getPostBlunderFen(puzzle, isManual) {
        if (!puzzle.fen) return null;
        if (isManual || !puzzle.uciMoves || puzzle.uciMoves.length === 0) return puzzle.fen;
        try {
            return FenParser.applyMoveSequence(puzzle.fen, [puzzle.uciMoves[0]])[1].raw;
        } catch (e) {
            return puzzle.fen;
        }
    }

    _drawDecorativeMiniBoard(x, y, size) {
        const pdf = this._pdf;
        const sq = size / 8;
        for (let r = 0; r < 8; r++) {
            for (let f = 0; f < 8; f++) {
                const isLight = (r + f) % 2 === 0;
                pdf.setFillColor(isLight ? 240 : 181, isLight ? 217 : 136, isLight ? 181 : 99);
                pdf.rect(x + f * sq, y + r * sq, sq, sq, 'F');
            }
        }
        // Thin border
        pdf.setDrawColor(100);
        pdf.setLineWidth(0.008);
        pdf.rect(x, y, size, size);
    }

    _drawTopRule() {
        const pdf = this._pdf;
        pdf.setDrawColor(40);
        pdf.setLineWidth(0.012);
        pdf.line(PAGE.ML, PAGE.MT + 0.2, PAGE.W - PAGE.MR, PAGE.MT + 0.2);
        pdf.setLineWidth(0.004);
        pdf.line(PAGE.ML, PAGE.MT + 0.25, PAGE.W - PAGE.MR, PAGE.MT + 0.25);
    }

    _drawBottomRule() {
        const pdf = this._pdf;
        const ruleY = PAGE.H - PAGE.MB - 0.2;
        pdf.setDrawColor(40);
        pdf.setLineWidth(0.004);
        pdf.line(PAGE.ML, ruleY, PAGE.W - PAGE.MR, ruleY);
        pdf.setLineWidth(0.012);
        pdf.line(PAGE.ML, ruleY + 0.05, PAGE.W - PAGE.MR, ruleY + 0.05);
    }

    // ── Data helpers ──────────────────────────────────────────────────────────

    _getPuzzlesForChapter(chapter) {
        return this.project.puzzles.filter(p => p.chapterId === chapter.id);
    }

    _getDisplayNumber(puzzle, fallbackNum) {
        const id = puzzle.id || puzzle.lichessId || '';
        if (id.includes('-')) {
            const parts = id.split('-');
            const last = parts[parts.length - 1];
            const num = parseInt(last, 10);
            if (!isNaN(num)) return num;
        }
        return fallbackNum;
    }

    _resetFenMoveCount(fen) {
        if (!fen) return fen;
        const parts = fen.trim().split(/\s+/);
        // FEN format: <placement> <active color> <castling> <en passant> <halfmove> <fullmove>
        if (parts.length >= 6) {
            parts[5] = '1';
            return parts.join(' ');
        }
        return fen;
    }

    _getPuzzleGoal(puzzle, chapter) {
        const motif = puzzle.motif || chapter.motif || '';

        // Mate detection
        if (motif.startsWith('mateIn')) {
            const ply = motif.replace('mateIn', '');
            return `mate in ${ply}`;
        }
        if (motif === 'mate') return 'find the checkmate';

        // Specific motifs
        const map = {
            'fork': 'find the fork',
            'pin': 'exploit the pin',
            'skewer': 'find the skewer',
            'discoveredCheck': 'find the discovered check',
            'doubleCheck': 'find the double check',
            'hangingPiece': 'win the hanging piece',
            'trappedPiece': 'trap the piece',
            'attraction': 'use attraction',
            'deflection': 'use deflection',
            'interference': 'find the interference',
            'overloading': 'exploit the overloading',
            'underpromotion': 'find the underpromotion',
            'zugzwang': 'find the zugzwang',
            'backRankMate': 'find the back-rank mate',
        };

        if (map[motif]) return map[motif];

        // Generic fallback for general tactics/advantage
        return 'win material';
    }

    _bandLabel() {
        const map = {
            'beginner': 'Beginner',
            '800-1200': '800 – 1200',
            '1200-1600': '1200 – 1600',
            '1600+': '1600+',
        };
        return map[this.project.ratingBand] || this.project.ratingBand || 'All Levels';
    }

    _formatMotif(key) {
        if (!key) return '';
        return key
            .replace(/([A-Z])/g, ' $1')
            .replace(/_/g, ' ')
            .replace(/\b\w/g, c => c.toUpperCase())
            .trim();
    }

    _sanitize(name) {
        return (name || 'chess-book')
            .replace(/[^a-zA-Z0-9_\- ]/g, '')
            .replace(/\s+/g, '_')
            .toLowerCase();
    }
}
