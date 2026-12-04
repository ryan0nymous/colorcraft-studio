/**
 * FenParser — lightweight FEN string parser.
 * Produces an 8×8 board array and game state metadata.
 * No external dependencies.
 *
 * FEN format:
 *   <piece placement> <active color> <castling> <en passant> <halfmove> <fullmove>
 *   e.g. "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
 *
 * Piece codes (uppercase = White, lowercase = Black):
 *   K/k=King, Q/q=Queen, R/r=Rook, B/b=Bishop, N/n=Knight, P/p=Pawn
 */

import { Chess } from 'chess.js';

export class FenParser {
    /**
     * Parse a FEN string into a board state object.
     * @param {string} fen
     * @returns {{
     *   board: string[][], // 8×8 array, board[rank][file], rank 0=rank8(top), '' for empty
     *   activeColor: 'w'|'b',
     *   castling: string,
     *   enPassant: string|null,
     *   halfmove: number,
     *   fullmove: number,
     * }}
     */
    static parse(fen) {
        if (!fen || typeof fen !== 'string') {
            throw new Error('Invalid FEN: must be a non-empty string');
        }

        const parts = fen.trim().split(/\s+/);
        if (parts.length < 1) throw new Error('Invalid FEN: too few fields');

        const [placement, activeColor = 'w', castling = '-', enPassant = '-', halfmove = '0', fullmove = '1'] = parts;

        const board = FenParser._parsePlacement(placement);

        return {
            board,
            activeColor,
            castling,
            enPassant: enPassant === '-' ? null : enPassant,
            halfmove: parseInt(halfmove, 10),
            fullmove: parseInt(fullmove, 10),
            raw: fen,
        };
    }

    /**
     * Parse the piece placement portion of a FEN string.
     * Returns an 8×8 array where board[rank][file]:
     *   - rank 0 = rank 8 (top of board, black's back rank)
     *   - rank 7 = rank 1 (bottom, white's back rank)
     *   - file 0 = 'a', file 7 = 'h'
     *   - '' for empty square
     *   - piece code (e.g. 'K', 'q', 'n') for occupied square
     */
    static _parsePlacement(placement) {
        const board = Array.from({ length: 8 }, () => Array(8).fill(''));
        const ranks = placement.split('/');

        if (ranks.length !== 8) throw new Error(`Invalid FEN placement: expected 8 ranks, got ${ranks.length}`);

        for (let r = 0; r < 8; r++) {
            let file = 0;
            for (const ch of ranks[r]) {
                if (file > 7) throw new Error(`Invalid FEN rank ${r}: too many squares`);
                const num = parseInt(ch, 10);
                if (!isNaN(num)) {
                    file += num; // empty squares
                } else {
                    board[r][file] = ch;
                    file++;
                }
            }
        }

        return board;
    }

    /**
     * Convert algebraic square notation to [rank, file] indices.
     * 'a1' → [7, 0], 'h8' → [0, 7]
     */
    static squareToIndex(sq) {
        if (!sq || sq.length < 2) return null;
        const file = sq.charCodeAt(0) - 97; // 'a'=0
        const rank = 8 - parseInt(sq[1], 10); // '1'=rank7, '8'=rank0
        return [rank, file];
    }

    /**
     * Convert [rank, file] indices to algebraic square notation.
     */
    static indexToSquare(rank, file) {
        return String.fromCharCode(97 + file) + String(8 - rank);
    }

    /**
     * Parse a UCI move string into from/to squares + optional promotion.
     * 'e2e4' → { from: 'e2', to: 'e4', promotion: null }
     * 'e7e8q' → { from: 'e7', to: 'e8', promotion: 'q' }
     */
    static parseUCI(uci) {
        if (!uci || uci.length < 4) return null;
        return {
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            promotion: uci.length === 5 ? uci[4] : null,
        };
    }

    /**
     * Apply a UCI move to a board state and return the new board.
     * Handles: normal moves, captures, castling, en passant, promotion.
     * Returns a new board array (does not mutate the original).
     */
    static applyMove(state, uci) {
        const move = FenParser.parseUCI(uci);
        if (!move) return state;

        const board = state.board.map(r => [...r]); // deep copy
        const [fr, ff] = FenParser.squareToIndex(move.from);
        const [tr, tf] = FenParser.squareToIndex(move.to);
        const piece = board[fr][ff];

        if (!piece) return state; // no piece to move

        // Handle castling (king moves 2 squares)
        if (piece === 'K' && move.from === 'e1') {
            if (move.to === 'g1') { // kingside
                board[7][6] = 'K'; board[7][4] = ''; board[7][7] = ''; board[7][5] = 'R';
            } else if (move.to === 'c1') { // queenside
                board[7][2] = 'K'; board[7][4] = ''; board[7][0] = ''; board[7][3] = 'R';
            }
        } else if (piece === 'k' && move.from === 'e8') {
            if (move.to === 'g8') {
                board[0][6] = 'k'; board[0][4] = ''; board[0][7] = ''; board[0][5] = 'r';
            } else if (move.to === 'c8') {
                board[0][2] = 'k'; board[0][4] = ''; board[0][0] = ''; board[0][3] = 'r';
            }
        } else {
            // En passant capture
            if ((piece === 'P' || piece === 'p') && move.to === state.enPassant) {
                const epRank = piece === 'P' ? tr + 1 : tr - 1;
                board[epRank][tf] = '';
            }

            // Move piece
            board[tr][tf] = move.promotion
                ? (piece === piece.toUpperCase()
                    ? move.promotion.toUpperCase()
                    : move.promotion.toLowerCase())
                : piece;
            board[fr][ff] = '';
        }

        // Determine new en passant square
        let newEnPassant = null;
        if (piece === 'P' && fr - tr === 2) {
            newEnPassant = FenParser.indexToSquare(fr - 1, ff);
        } else if (piece === 'p' && tr - fr === 2) {
            newEnPassant = FenParser.indexToSquare(fr + 1, ff);
        }

        return {
            ...state,
            board,
            activeColor: state.activeColor === 'w' ? 'b' : 'w',
            enPassant: newEnPassant,
        };
    }

    /**
     * Apply a sequence of UCI moves and return intermediate states.
     * Returns array of states: [initial, after move 1, after move 2, ...]
     */
    static applyMoveSequence(startFen, uciMoves) {
        const states = [FenParser.parse(startFen)];
        try {
            const chess = new Chess(startFen);
            for (let i = 0; i < uciMoves.length; i++) {
                const uci = uciMoves[i];
                if (!uci) continue;

                // UCI to move object: from='e2', to='e4', promotion='q'
                const moveObj = { from: uci.substring(0,2), to: uci.substring(2,4) };
                if (uci.length === 5) {
                    moveObj.promotion = uci[4].toLowerCase();
                } else {
                    // Detect implicit promotion
                    const piece = chess.get(moveObj.from);
                    if (piece && piece.type === 'p' && (moveObj.to[1] === '8' || moveObj.to[1] === '1')) {
                        moveObj.promotion = 'q';
                    }
                }
                
                const result = chess.move(moveObj);
                if (!result) {
                    console.warn(`[FenParser] Illegal move at index ${i}: ${uci} in FEN: ${chess.fen()}`);
                    // If this was the first move (blunder) in a Lichess puzzle, 
                    // it's possible the FEN was already the post-blunder position.
                    // But usually we want to know why it failed.
                    break; 
                }
                states.push(FenParser.parse(chess.fen()));
            }
        } catch (e) {
            console.warn('[FenParser] applyMoveSequence error (chess.js):', e);
        }
        return states;
    }

    /**
     * Convert a piece code to a display character.
     * Used for figurine notation in the move list.
     */
    static pieceToFigurine(code) {
        const map = {
            'K': '♔', 'Q': '♕', 'R': '♖', 'B': '♗', 'N': '♘', 'P': '',
            'k': '♚', 'q': '♛', 'r': '♜', 'b': '♝', 'n': '♞', 'p': '',
        };
        return map[code] || code;
    }

    /**
     * Convert a UCI move to SAN (Standard Algebraic Notation) or FAN (Figurine Algebraic Notation).
     */
    static uciToSAN(uci, boardState, useFigurine = false) {
        const fen = boardState?.raw;
        if (!fen) return uci;
        try {
            const chess = new Chess(fen);
            const moveObj = { from: uci.substring(0,2), to: uci.substring(2,4) };
            if (uci.length === 5) moveObj.promotion = uci[4];
            const result = chess.move(moveObj);
            if (!result) return uci;

            let san = result.san;
            if (useFigurine) {
                // Replace P, N, B, R, Q, K with figurines
                // We only replace the first character if it's a piece letter
                const pieceMap = { 'N': '♘', 'B': '♗', 'R': '♖', 'Q': '♕', 'K': '♔' };
                if (pieceMap[san[0]]) {
                    san = pieceMap[san[0]] + san.substring(1);
                }
            }
            return san;
        } catch (e) {
            return uci; // fallback
        }
    }

    /**
     * Derive the FEN at a given ply from a PGN string.
     * Replays the PGN move sequence and stops exactly at 'ply' half-moves.
     */
    static fenFromPgn(pgn, ply) {
        const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
        let state = FenParser.parse(START_FEN);

        if (!pgn) return { state: state, lastMoveUci: null };

        try {
            // Use a temporary chess.js instance to extract move history from PGN
            const temp = new Chess();
            temp.loadPgn(pgn);
            const history = temp.history({ verbose: true });
            
            // Replay only up to the requested 'ply' (half-moves)
            const replay = new Chess();
            const limit = Math.min(Math.max(0, ply), history.length);
            for (let i = 0; i < limit; i++) {
                replay.move(history[i]);
            }
            
            const lastMoveObj = limit > 0 ? history[limit - 1] : null;
            const lastMoveUci = lastMoveObj ? lastMoveObj.from + lastMoveObj.to : null;

            return {
                state: FenParser.parse(replay.fen()),
                lastMoveUci: lastMoveUci
            };
        } catch (err) {
            console.warn('[FenParser] fenFromPgn error:', err);
            return { state: state, lastMoveUci: null };
        }
    }

    /**
     * Lightweight SAN → UCI converter.
     * Handles: pawn moves, piece moves, captures, castling, promotions.
     * Does NOT handle ambiguous moves (e.g. Rae1 vs Rfe1) reliably — good enough
     * for replaying known game positions where ambiguity is rare at lower plies.
     */
    static _sanToUci(san, state) {
        if (!san) return null;
        const board = state.board;
        const isWhite = state.activeColor === 'w';

        // Castling
        if (san === 'O-O' || san === '0-0') {
            return isWhite ? 'e1g1' : 'e8g8';
        }
        if (san === 'O-O-O' || san === '0-0-0') {
            return isWhite ? 'e1c1' : 'e8c8';
        }

        // Strip check/checkmate markers and annotation symbols
        const clean = san.replace(/[+#!?]/g, '');

        // Promotion: e.g. e8=Q or e8Q
        const promoMatch = clean.match(/^([a-h])([1-8])=?([QRBN])$/);
        if (promoMatch) {
            const [, file, rank, promo] = promoMatch;
            const toSq = file + rank;
            const fromRank = isWhite ? '7' : '2';
            // find pawn on that file
            const fromSq = file + fromRank;
            return `${fromSq}${toSq}${promo.toLowerCase()}`;
        }

        // Extract destination square (always last 2 chars like 'e4', 'd5')
        const toMatch = clean.match(/([a-h][1-8])$/);
        if (!toMatch) return null;
        const toSq = toMatch[1];
        const [tr, tf] = FenParser.squareToIndex(toSq);

        const isCapture = clean.includes('x');
        const cleanNoCapture = clean.replace('x', '');

        // Pawn move: starts with lowercase file letter or is just destination
        if (/^[a-h]/.test(clean) && clean.length <= 4 && !isCapture) {
            // Normal pawn push
            const file = tf;
            const pawn = isWhite ? 'P' : 'p';
            // Look for pawn on same file, one or two ranks behind
            for (let r = 0; r < 8; r++) {
                if (board[r][file] === pawn) {
                    const sq = FenParser.indexToSquare(r, file);
                    return `${sq}${toSq}`;
                }
            }
        }

        if (isCapture && /^[a-h]x/.test(clean)) {
            // Pawn capture: fromFile x toSq
            const fromFile = clean.charCodeAt(0) - 97;
            const pawn = isWhite ? 'P' : 'p';
            const fromRank = isWhite ? tr + 1 : tr - 1;
            if (fromRank >= 0 && fromRank < 8) {
                const sq = FenParser.indexToSquare(fromRank, fromFile);
                return `${sq}${toSq}`;
            }
        }

        // Piece move: first char is uppercase piece letter
        const pieceMap = { 'N': isWhite ? 'N' : 'n', 'B': isWhite ? 'B' : 'b',
                           'R': isWhite ? 'R' : 'r', 'Q': isWhite ? 'Q' : 'q',
                           'K': isWhite ? 'K' : 'k' };
        const pieceLetter = cleanNoCapture[0];
        const targetPiece = pieceMap[pieceLetter];
        if (!targetPiece) return null;

        // Disambiguation hint (e.g. 'R' in 'Rae1' or '1' in 'R1e4')
        const disambig = cleanNoCapture.slice(1, -2);

        // Find all pieces of this type that can reach toSq
        const candidates = [];
        for (let r = 0; r < 8; r++) {
            for (let f = 0; f < 8; f++) {
                if (board[r][f] !== targetPiece) continue;
                if (FenParser._canReach(board, targetPiece, r, f, tr, tf)) {
                    candidates.push({ r, f, sq: FenParser.indexToSquare(r, f) });
                }
            }
        }

        if (candidates.length === 0) return null;
        if (candidates.length === 1) return `${candidates[0].sq}${toSq}`;

        // Apply disambiguation
        if (disambig) {
            const fileChar = disambig.match(/[a-h]/)?.[0];
            const rankChar = disambig.match(/[1-8]/)?.[0];
            const filtered = candidates.filter(c => {
                if (fileChar && c.sq[0] !== fileChar) return false;
                if (rankChar && c.sq[1] !== rankChar) return false;
                return true;
            });
            if (filtered.length > 0) return `${filtered[0].sq}${toSq}`;
        }

        return `${candidates[0].sq}${toSq}`;
    }

    /** Check if a piece on [fr,ff] can reach [tr,tf] (very simplified) */
    static _canReach(board, piece, fr, ff, tr, tf) {
        const dr = tr - fr, df = tf - ff;
        const type = piece.toUpperCase();

        if (type === 'N') return (Math.abs(dr) === 2 && Math.abs(df) === 1) || (Math.abs(dr) === 1 && Math.abs(df) === 2);
        if (type === 'K') return Math.abs(dr) <= 1 && Math.abs(df) <= 1;

        if (type === 'R' || type === 'Q') {
            if (dr === 0 || df === 0) {
                // Check no pieces in between
                const stepR = dr === 0 ? 0 : dr / Math.abs(dr);
                const stepF = df === 0 ? 0 : df / Math.abs(df);
                let r = fr + stepR, f = ff + stepF;
                while (r !== tr || f !== tf) {
                    if (board[r][f]) return false;
                    r += stepR; f += stepF;
                }
                return true;
            }
        }
        if (type === 'B' || type === 'Q') {
            if (Math.abs(dr) === Math.abs(df)) {
                const stepR = dr / Math.abs(dr);
                const stepF = df / Math.abs(df);
                let r = fr + stepR, f = ff + stepF;
                while (r !== tr || f !== tf) {
                    if (board[r][f]) return false;
                    r += stepR; f += stepF;
                }
                return true;
            }
        }
        return false;
    }

    /**
     * Convert a board state object back into a FEN string.
     */
    static stateToFen(state) {
        const rows = state.board.map(rank => {
            let str = '';
            let empty = 0;
            for (const sq of rank) {
                if (!sq) { empty++; }
                else { if (empty) { str += empty; empty = 0; } str += sq; }
            }
            if (empty) str += empty;
            return str;
        });
        const castling = state.castling || '-';
        const ep = state.enPassant || '-';
        return `${rows.join('/')} ${state.activeColor} ${castling} ${ep} ${state.halfmove ?? 0} ${state.fullmove ?? 1}`;
    }
}

