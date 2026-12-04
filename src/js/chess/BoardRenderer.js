/**
 * BoardRenderer — draws chess boards onto HTML Canvas elements.
 *
 * Visual style: Lichess "Brown" theme + cburnett piece set.
 * Board colors: light #F0D9B5, dark #B58863
 * Last-move highlight: #CDD16E (yellow-green, Lichess style)
 *
 * Coordinates are drawn INSIDE the board (Lichess style):
 *   - Rank numbers (1–8) in the top-left corner of each a-file square
 *   - File letters (a–h) in the bottom-right corner of each rank-1 square
 *
 * Pieces are fetched from Lichess CDN as SVGs and cached in memory.
 * Can render to any size canvas — suitable for both preview and KDP print export.
 */

import { FenParser } from './FenParser.js';

// ─── Constants ───────────────────────────────────────────────────────────────

const COLORS = {
    light:       '#F0D9B5',
    dark:        '#B58863',
    highlight:   'rgba(205, 209, 110, 0.7)',   // last move source square
    highlightTo: 'rgba(205, 209, 110, 0.9)',    // last move dest square
    selected:    'rgba(20, 85, 30, 0.5)',        // selected square
    arrow:       'rgba(255, 170, 0, 0.8)',       // move arrow (preview)
    arrowPrint:  '#000000',                      // tactical arrow (print)
    coordLight:  '#b58863',                       // label on light square (use dark tone)
    coordDark:   '#f0d9b5',                       // label on dark square (use light tone)
    border:      '#2d1b00',
};

// cburnett piece SVG URLs from Lichess CDN (stable, long-lived URLs)
const PIECE_BASE = 'https://lichess1.org/assets/piece/cburnett/';
const PIECE_CODES = ['wK','wQ','wR','wB','wN','wP','bK','bQ','bR','bB','bN','bP'];

// Map FEN piece codes → cburnett filename prefix
const FEN_TO_PIECE = {
    'K': 'wK', 'Q': 'wQ', 'R': 'wR', 'B': 'wB', 'N': 'wN', 'P': 'wP',
    'k': 'bK', 'q': 'bQ', 'r': 'bR', 'b': 'bB', 'n': 'bN', 'p': 'bP',
};

// ─── BoardRenderer ────────────────────────────────────────────────────────────

export class BoardRenderer {
    constructor() {
        this._pieceImages = new Map();   // code → HTMLImageElement
        this._loadPromise = null;
    }

    /**
     * Pre-load all 12 cburnett SVG pieces.
     * Safe to call multiple times — only loads once.
     */
    async loadPieces() {
        if (this._loadPromise) return this._loadPromise;

        this._loadPromise = Promise.all(
            PIECE_CODES.map(code => this._loadPiece(code))
        );

        await this._loadPromise;
        console.log('[BoardRenderer] All pieces loaded.');
    }

    _loadPiece(code) {
        return new Promise((resolve) => {
            if (this._pieceImages.has(code)) { resolve(); return; }
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => { this._pieceImages.set(code, img); resolve(); };
            img.onerror = () => {
                console.warn(`[BoardRenderer] Failed to load piece: ${code}`);
                resolve(); // don't fail hard — just skip this piece
            };
            img.src = `${PIECE_BASE}${code}.svg`;
        });
    }

    /**
     * Draw a full chess board onto a canvas from a board state.
     *
     * @param {HTMLCanvasElement} canvas
     * @param {object} boardState - from FenParser.parse()
     * @param {object} options
     * @param {boolean} options.flipped    - Flip board (black at bottom)
     * @param {boolean} options.showCoords - Draw a–h / 1–8 labels inside board
     * @param {string|null} options.fromSquare - Highlight source square (e.g. 'e2')
     * @param {string|null} options.toSquare   - Highlight destination square
     * @param {string|null} options.arrow      - Draw arrow from→to (e.g. 'e2e4')
     * @param {number} options.padding         - Extra padding around board in px
     * @param {boolean} options.printMode      - High contrast for print export
     */
    render(canvas, boardState, options = {}) {
        if (!boardState?.board || !canvas) return;

        // Safety check for pieces: if they haven't loaded yet, load them and retry.
        if (this._pieceImages.size === 0) {
            this.loadPieces().then(() => this.render(canvas, boardState, options));
            return;
        }

        const {
            flipped    = false,
            showCoords = true,
            fromSquare = null,
            toSquare   = null,
            arrow      = null,
            arrows     = [],
            padding    = 0,
            printMode  = false,
        } = options;

        const ctx = canvas.getContext('2d');

        // Board fills the full canvas minus padding.
        // Coordinates live INSIDE the squares — no external gutter needed.
        const totalSize  = Math.min(canvas.width, canvas.height);
        const boardSize  = totalSize - padding * 2;
        const squareSize = Math.floor(boardSize / 8);
        
        // Symmetrically center the board inside the canvas to ensure even borders
        const boardX     = padding + Math.floor((boardSize - squareSize * 8) / 2);
        const boardY     = padding + Math.floor((boardSize - squareSize * 8) / 2);

        // ── Clear & Fill Background (prevents transparent JPEG encoding artifacts) ──
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // ── Draw squares ───────────────────────────────────────────────────────
        for (let r = 0; r < 8; r++) {
            for (let f = 0; f < 8; f++) {
                const displayR = flipped ? 7 - r : r;
                const displayF = flipped ? 7 - f : f;
                const isLight  = (r + f) % 2 === 0;

                const x = boardX + f * squareSize;
                const y = boardY + r * squareSize;

                // Base square color
                ctx.fillStyle = printMode
                    ? (isLight ? '#ffffff' : '#c8c8c8')
                    : (isLight ? COLORS.light : COLORS.dark);
                ctx.fillRect(x, y, squareSize, squareSize);

                // Last-move highlights
                const sq = FenParser.indexToSquare(displayR, displayF);
                if (!printMode) {
                    if (fromSquare && sq === fromSquare) {
                        ctx.fillStyle = COLORS.highlight;
                        ctx.fillRect(x, y, squareSize, squareSize);
                    }
                    if (toSquare && sq === toSquare) {
                        ctx.fillStyle = COLORS.highlightTo;
                        ctx.fillRect(x, y, squareSize, squareSize);
                    }
                } else {
                    if (toSquare && sq === toSquare) {
                        ctx.fillStyle = 'rgba(0,0,0,0.25)';
                        ctx.beginPath();
                        ctx.arc(x + squareSize / 2, y + squareSize / 2, squareSize * 0.38, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }
        }

        // ── Draw pieces ────────────────────────────────────────────────────────
        for (let r = 0; r < 8; r++) {
            for (let f = 0; f < 8; f++) {
                const displayR = flipped ? 7 - r : r;
                const displayF = flipped ? 7 - f : f;
                const piece = boardState.board[displayR][displayF];
                if (!piece) continue;

                const x = boardX + f * squareSize;
                const y = boardY + r * squareSize;
                this._drawPiece(ctx, piece, x, y, squareSize, printMode);
            }
        }

        // ── Draw coordinates inside board ──────────────────────────────────────
        if (showCoords) {
            this._drawCoordinates(ctx, boardX, boardY, squareSize, flipped, printMode);
        }

        // ── Arrows ───────────────────────────────────────────────────────────
        const allArrows = [...arrows];
        if (arrow) allArrows.push(arrow);

        allArrows.forEach(a => {
            if (a.length >= 4) {
                const from = a.substring(0, 2);
                const to   = a.substring(2, 4);
                this._drawArrow(ctx, from, to, boardX, boardY, squareSize, flipped, printMode);
            }
        });

        // ── Board border ───────────────────────────────────────────────────────
        ctx.strokeStyle = printMode ? '#000000' : COLORS.border;
        ctx.lineWidth   = printMode ? 1.5 : 1;
        ctx.strokeRect(boardX, boardY, squareSize * 8, squareSize * 8);
    }

    /**
     * Draw coordinates inside the board — Lichess style.
     *
     * Rank numbers (1–8): top-left corner of squares on the a-file (screen column 0).
     * File letters (a–h): bottom-right corner of squares on rank 1 (screen row 7).
     *
     * Color logic: label on a light square uses the dark tone, and vice versa,
     * so it's always legible against the square behind it.
     */
    _drawCoordinates(ctx, boardX, boardY, sq, flipped, printMode) {
        const fontSize = Math.max(9, Math.round(sq * 0.24));
        const pad      = Math.max(2, Math.round(sq * 0.06));

        ctx.font = `bold ${fontSize}px Inter, sans-serif`;

        // ── Rank numbers: top-right corner of each square in the h-file (rightmost column) ──
        const rankCol = 7; // rightmost screen column
        for (let r = 0; r < 8; r++) {
            const rankNum = flipped ? r + 1 : 8 - r;
            const x = boardX + rankCol * sq + sq - pad;   // right edge of column 7
            const y = boardY + r * sq + pad;              // top edge of this row

            const isLight = (r + rankCol) % 2 === 0;
            ctx.fillStyle = printMode
                ? '#000000'
                : (isLight ? COLORS.coordLight : COLORS.coordDark);
            ctx.textAlign    = 'right';
            ctx.textBaseline = 'top';
            ctx.fillText(String(rankNum), x, y);
        }

        // ── File letters: bottom-left corner of each square in rank 1 (bottom row) ──
        const fileRow = 7; // bottom screen row
        for (let f = 0; f < 8; f++) {
            const fileLetter = String.fromCharCode(97 + (flipped ? 7 - f : f));
            const x = boardX + f * sq + pad;             // left edge of this column
            const y = boardY + fileRow * sq + sq - pad;  // bottom edge of row 7

            const isLight = (fileRow + f) % 2 === 0;
            ctx.fillStyle = printMode
                ? '#000000'
                : (isLight ? COLORS.coordLight : COLORS.coordDark);
            ctx.textAlign    = 'left';
            ctx.textBaseline = 'bottom';
            ctx.fillText(fileLetter, x, y);
        }
    }

    _drawPiece(ctx, pieceCode, x, y, size, printMode) {
        const key = FEN_TO_PIECE[pieceCode];
        const img = key ? this._pieceImages.get(key) : null;

        if (img) {
            const pad = size * 0.05;
            ctx.drawImage(img, x + pad, y + pad, size - pad * 2, size - pad * 2);
        } else {
            // Fallback: draw unicode chess symbol
            const unicode = this._unicodePiece(pieceCode);
            ctx.font         = `${Math.floor(size * 0.72)}px serif`;
            ctx.textAlign    = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle    = pieceCode === pieceCode.toUpperCase() ? '#ffffff' : '#000000';
            ctx.strokeStyle  = pieceCode === pieceCode.toUpperCase() ? '#000000' : '#ffffff';
            ctx.lineWidth    = 1.5;
            ctx.strokeText(unicode, x + size / 2, y + size / 2 + 1);
            ctx.fillText(unicode,   x + size / 2, y + size / 2 + 1);
        }
    }

    _drawArrow(ctx, from, to, boardX, boardY, sq, flipped, printMode = false) {
        const [fr, ff] = FenParser.squareToIndex(from);
        const [tr, tf] = FenParser.squareToIndex(to);

        const df = flipped ? 7 : 0;
        const dr = flipped ? 7 : 0;

        const x1 = boardX + (Math.abs(df - ff) + 0.5) * sq;
        const y1 = boardY + (Math.abs(dr - fr) + 0.5) * sq;
        const x2 = boardX + (Math.abs(df - tf) + 0.5) * sq;
        const y2 = boardY + (Math.abs(dr - tr) + 0.5) * sq;

        const dx = x2 - x1;
        const dy = y2 - y1;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist === 0) return;

        const ux = dx / dist;
        const uy = dy / dist;

        // Inset start and end to avoid obscuring pieces on starting/ending squares
        const insetStart = sq * 0.38;
        const insetEnd   = sq * 0.38;

        const ax1 = x1 + ux * insetStart;
        const ay1 = y1 + uy * insetStart;
        const ax2 = x2 - ux * insetEnd;
        const ay2 = y2 - uy * insetEnd;

        const headLen = sq * 0.32; // slightly smaller arrowhead for the shorter arrow
        const angle   = Math.atan2(ay2 - ay1, ax2 - ax1);

        ctx.save();
        ctx.strokeStyle  = printMode ? COLORS.arrowPrint : COLORS.arrow;
        ctx.fillStyle    = printMode ? COLORS.arrowPrint : COLORS.arrow;
        ctx.lineWidth    = sq * 0.12; // slightly thinner shaft
        ctx.lineCap      = 'round';
        ctx.globalAlpha  = printMode ? 1.0 : 0.75;

        // Shaft (draws up to the start of the arrowhead)
        ctx.beginPath();
        ctx.moveTo(ax1, ay1);
        ctx.lineTo(
            ax2 - headLen * 0.6 * Math.cos(angle),
            ay2 - headLen * 0.6 * Math.sin(angle)
        );
        ctx.stroke();

        // Arrowhead pointing to the inset end coordinate
        ctx.beginPath();
        ctx.moveTo(ax2, ay2);
        ctx.lineTo(ax2 - headLen * Math.cos(angle - Math.PI / 6), ay2 - headLen * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(ax2 - headLen * Math.cos(angle + Math.PI / 6), ay2 - headLen * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();

        ctx.restore();
    }

    _unicodePiece(code) {
        const map = {
            'K': '♔', 'Q': '♕', 'R': '♖', 'B': '♗', 'N': '♘', 'P': '♙',
            'k': '♚', 'q': '♛', 'r': '♜', 'b': '♝', 'n': '♞', 'p': '♟',
        };
        return map[code] || '?';
    }

    /**
     * Render a board from a FEN string directly.
     * Convenience wrapper — parses FEN then calls render().
     */
    renderFen(canvas, fen, options = {}) {
        const state = FenParser.parse(fen);
        this.render(canvas, state, options);
    }

    /**
     * Render a static thumbnail for the dashboard project card.
     * Small canvas, no coords, no highlights.
     */
    renderThumbnail(canvas, fen) {
        const state = FenParser.parse(fen);
        this.render(canvas, state, { showCoords: false });
    }
}

// Singleton instance — shared across editor components
export const boardRenderer = new BoardRenderer();
