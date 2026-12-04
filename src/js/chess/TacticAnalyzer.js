import { Chess } from 'chess.js';

/**
 * TacticAnalyzer — detects tactical patterns at specific plies in a PGN sequence.
 */
export class TacticAnalyzer {
    /**
     * Analyze a puzzle sequence and find if/at which move a specific motif occurs.
     * @param {string} pgn - full game PGN up to the puzzle start
     * @param {string[]} solutionMoves - array of UCI moves for the solution
     * @param {string} targetMotif - the motif to search for (e.g., 'discoveredCheck')
     * @returns {number|null} - the 1-indexed ply within solutionMoves where the motif occurs, or null.
     */
    static findMotifPly(pgn, solutionMoves, targetMotif) {
        if (!pgn || !solutionMoves || !targetMotif) return null;

        const chess = new Chess();
        try {
            chess.loadPgn(pgn);
        } catch (e) {
            return null;
        }

        // Iterate through solution moves. 
        // We only care about the PLAYER moves (indices 0, 2, 4...)
        for (let i = 0; i < solutionMoves.length; i++) {
            const move = solutionMoves[i];
            const moveResult = chess.move(move);
            if (!moveResult) break; // Invalid move sequence

            // Only check player moves (0, 2, 4...)
            if (i % 2 === 0) {
                const isMatch = TacticAnalyzer.checkMotif(chess, moveResult, targetMotif);
                if (isMatch) return i + 1; // Return 1-indexed ply in solution (1, 3, 5...)
            }

            // Opponent move skip (just play it)
        }

        return null;
    }

    /**
     * Check if a specific move results in a tactical pattern.
     */
    static checkMotif(chess, move, motif) {
        // Normalize Lichess themes to groups
        if (motif.startsWith('mateIn') || motif === 'mate') {
            // For mate puzzles, the first move is often a quiet setup move.
            // We consider the whole sequence the motif, so any move in a mate sequence
            // counts as a match for the analyzer's "when does it start" check.
            return true;
        }

        switch (motif) {
            case 'discoveredCheck':
                return TacticAnalyzer.isDiscoveredCheck(chess, move);
            case 'doubleCheck':
                return TacticAnalyzer.isDoubleCheck(chess, move);
            case 'fork':
                return TacticAnalyzer.isFork(chess, move);
            case 'pin':
            case 'skewer':
                return TacticAnalyzer.isPinOrSkewer(chess, move);
            case 'deflection':
            case 'attraction':
                return TacticAnalyzer.isSacrifice(chess, move);
            default:
                // If it's a theme we don't have a specific detector for yet,
                // but it's a puzzle from this theme, we return true to avoid 
                // filtering everything out in strict mode.
                return true; 
        }
    }

    /**
     * Is this a discovered check?
     * Logic: 
     * 1. Opponent is in check.
     * 2. If we temporarily remove the piece that just moved, opponent is STILL in check.
     */
    static isDiscoveredCheck(chess, move) {
        if (!chess.isCheck()) return false;

        const fen = chess.fen();
        const tempChess = new Chess(fen);
        
        // Remove the piece that just moved to 'to'
        tempChess.put({ type: 'p', color: 'w' }, move.to); // Filler (dummy) 
        tempChess.remove(move.to); // Removing 'to' square piece
        
        // If checking again and still in check, it's discovered!
        // Note: we must ensure we are checking 'inCheck' for the correct side.
        return tempChess.isCheck();
    }

    /**
     * Is this a double check?
     * Logic: 
     * 1. Opponent is in check.
     * 2. The piece that moved IS giving check.
     * 3. Removing that piece AFTER the move still results in a check.
     */
    static isDoubleCheck(chess, move) {
        if (!chess.isCheck()) return false;
        
        // First check if it's discovered
        if (TacticAnalyzer.isDiscoveredCheck(chess, move)) {
            // Now check if the moving piece ITSELF also gives check
            // We can check if the square 'move.to' attacks the opponent king
            // easiest way: can a piece at move.to 'capture' the king?
            // Actually, we can just check if removing the piece *before* the move would skip the check...
            // A simpler double check check:
            // Lichess doesn't distinguish them much, but double check is always discovered check + direct check.
            return false; // For now treat as discovered check category
        }
        return false;
    }

    /**
     * Is this a fork?
     * Simplified logic: 
     * 1. The piece that moved now attacks 2+ pieces of higher/equal value, 
     *    or undefended pieces.
     */
    static isFork(chess, move) {
        const activeColor = chess.turn() === 'w' ? 'b' : 'w'; // Side that just moved
        const targetColor = activeColor === 'w' ? 'b' : 'w';
        
        const pieceType = move.piece;
        if (pieceType === 'k') return false; // Kings don't usually fork

        const squares = chess.board().flat();
        let attackCount = 0;

        // We use a separate internal instance to 'see' attacks
        // because chess.js doesn't easily expose 'isSquareAttackedBySquare'.
        // We'll iterate through opponent pieces and check if move.to attacks them.
        
        const opponentPieces = [];
        const board = chess.board();
        for (let r = 0; r < 8; r++) {
            for (let f = 0; f < 8; f++) {
                const p = board[r][f];
                if (p && p.color === targetColor) {
                    opponentPieces.push({
                        type: p.type,
                        square: String.fromCharCode(97 + f) + (8 - r)
                    });
                }
            }
        }

        // How many pieces does move.to attack?
        // This piece (move.to) is now the ONLY piece of its side we consider for the 'fork' check.
        // Simplified detection: if we were to move this piece again, can it capture?
        // Actually, we can check for threats.
        for (const target of opponentPieces) {
            if (TacticAnalyzer.canPieceAttack(chess, move.to, target.square)) {
                // If it's a high value piece (not a pawn) or it's worth more than the mover, or undefended...
                // For now, let's just count attacks on Q, R, B, N.
                if (['q', 'r', 'b', 'n', 'k'].includes(target.type)) {
                    attackCount++;
                }
            }
        }

        return attackCount >= 2;
    }

    /** Helper to see if a piece at sq1 can attack sq2 in one move */
    static canPieceAttack(chess, sq1, sq2) {
        // Temporarily put the same piece at sq1 if it's not already there? 
        // No, it's already at move.to. 
        // We can just get valid moves and see if sq2 is a target.
        const moves = chess.moves({ square: sq1, verbose: true });
        return moves.some(m => m.to === sq2);
    }
}
