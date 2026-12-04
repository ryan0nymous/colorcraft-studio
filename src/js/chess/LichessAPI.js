/**
 * LichessAPI — fetch puzzle batches from the Lichess public API.
 * No API key required for the puzzle batch endpoint.
 *
 * All available themes: https://lichess.org/training/themes
 */

import { TacticAnalyzer } from './TacticAnalyzer.js';
import { FenParser } from './FenParser.js';

export const LICHESS_THEMES = {
    // ── Core Tactical Motifs ─────────────────────────────────────────────────
    fork:              { label: 'Fork',              icon: '🍴', description: 'Piece attacks two pieces at once' },
    pin:               { label: 'Pin',               icon: '📌', description: 'Piece unable to move without exposing higher value piece' },
    skewer:            { label: 'Skewer',            icon: '🗡️', description: 'Inverse of a pin — high value piece is forced to dodge' },
    discoveredAttack:  { label: 'Discovered Attack', icon: '👁️', description: 'Unblock a hidden attack by a long-range piece' },
    discoveredCheck:   { label: 'Discovered Check',  icon: '👁️', description: 'Unblock to reveal a check from a hidden piece' },
    doubleCheck:       { label: 'Double Check',      icon: '⚡', description: 'Check with two pieces at once, result of a discovered attack' },
    sacrifice:         { label: 'Sacrifice',         icon: '🎯', description: 'Give material for a forced winning sequence' },
    deflection:        { label: 'Deflection',        icon: '↗️', description: 'Distract a defender from its duty' },
    attraction:        { label: 'Attraction',        icon: '🧲', description: 'Lure a piece to a bad square' },
    quietMove:         { label: 'Quiet Move',        icon: '🤫', description: 'Silent but decisive preparation move' },
    hangingPiece:      { label: 'Hanging Piece',     icon: '🪝', description: 'Opponent piece is undefended or insufficiently defended' },
    capturingDefender: { label: 'Capture Defender',  icon: '💥', description: 'Remove a piece critical to defence' },
    intermezzo:        { label: 'Intermezzo',        icon: '⚡', description: 'In-between move (Zwischenzug)' },
    clearance:         { label: 'Clearance',         icon: '🚀', description: 'Clear a square, file, or diagonal' },
    interference:      { label: 'Interference',      icon: '🚧', description: 'Block two enemy pieces at once' },
    zugzwang:          { label: 'Zugzwang',          icon: '😬', description: 'All opponent moves worsen their position' },
    trappedPiece:      { label: 'Trapped Piece',     icon: '🪤', description: 'Piece unable to escape capture' },
    xRayAttack:        { label: 'X-Ray Attack',      icon: '🔭', description: 'Attack or defend through an enemy piece' },

    // ── Positional / Strategic Motifs ────────────────────────────────────────
    advancedPawn:      { label: 'Advanced Pawn',     icon: '♟', description: 'Pawn deep in enemy position, threatening to promote' },
    exposedKing:       { label: 'Exposed King',      icon: '👑', description: 'King with few defenders, often leading to checkmate' },
    kingsideAttack:    { label: 'Kingside Attack',   icon: '⚔️', description: 'Attack on the opponent\'s king after they castled kingside' },
    queensideAttack:   { label: 'Queenside Attack',  icon: '⚔️', description: 'Attack on the opponent\'s king after they castled queenside' },
    attackingF2F7:     { label: 'Attacking f2/f7',   icon: '🎯', description: 'Attack focusing on the f2 or f7 pawn — often in the opening' },

    // ── Checkmate Patterns ───────────────────────────────────────────────────
    mateIn1:           { label: 'Mate in 1',         icon: '♟', description: 'Deliver checkmate in one move' },
    mateIn2:           { label: 'Mate in 2',         icon: '♟', description: 'Deliver checkmate in two moves' },
    mateIn3:           { label: 'Mate in 3',         icon: '♟', description: 'Deliver checkmate in three moves' },
    mateIn4:           { label: 'Mate in 4',         icon: '♟', description: 'Deliver checkmate in four moves' },
    mateIn5:           { label: 'Mate in 5+',        icon: '♟', description: 'Deliver checkmate in five or more moves' },
    backRankMate:      { label: 'Back Rank Mate',    icon: '🏠', description: 'King trapped on home rank by its own pawns' },
    smotheredMate:     { label: 'Smothered Mate',    icon: '🤿', description: 'Knight mates a king surrounded by its own pieces' },
    operaMate:         { label: 'Opera Mate',        icon: '🎭', description: 'Rook and bishop deliver checkmate' },
    anastasiasMate:    { label: "Anastasia's Mate",  icon: '🏰', description: 'Knight and rook trap king at board edge' },
    arabianMate:       { label: 'Arabian Mate',      icon: '🐴', description: 'Knight and rook trap king in corner' },
    bodensMate:        { label: "Boden's Mate",      icon: '✂️', description: 'Two criss-crossing bishops deliver checkmate' },
    pillsburysMate:    { label: "Pillsbury's Mate",  icon: '🏛️', description: 'Rook and bishop trap king against the edge' },
    dovetailMate:      { label: 'Dovetail Mate',     icon: '🕊️', description: 'Queen checkmates with king escape squares blocked by own pieces' },
    swallowsTailMate:  { label: "Swallow's Tail",    icon: '🕊️', description: 'Queen checkmate pattern, also known as Guéridon Mate' },
    hookMate:          { label: 'Hook Mate',         icon: '🪝', description: 'Rook, knight and pawn deliver checkmate' },
    lawnMowerMate:     { label: 'Lawnmower Mate',    icon: '🌿', description: 'Two rooks deliver checkmate by pushing king to edge' },
    suffocationMate:   { label: 'Suffocation Mate',  icon: '😤', description: 'Bishop and knight deliver checkmate' },
    killBoxMate:       { label: 'Kill Box Mate',     icon: '📦', description: 'Two rooks on adjacent files deliver checkmate' },
    vukovicMate:       { label: 'Vukovic Mate',      icon: '🏰', description: 'Rook and knight deliver checkmate near the king' },

    // ── Game Phase ───────────────────────────────────────────────────────────
    opening:           { label: 'Opening',           icon: '🌅', description: 'Tactic arising in the opening phase' },
    middlegame:        { label: 'Middlegame',        icon: '⚔️', description: 'Tactic in the middlegame' },
    endgame:           { label: 'Endgame',           icon: '🌇', description: 'Tactic in the endgame' },
    rookEndgame:       { label: 'Rook Endgame',      icon: '🏰', description: 'Endgame with rooks and pawns' },
    pawnEndgame:       { label: 'Pawn Endgame',      icon: '♙', description: 'Endgame with pawns only' },
    knightEndgame:     { label: 'Knight Endgame',    icon: '🐴', description: 'Endgame with knights and pawns' },
    bishopEndgame:     { label: 'Bishop Endgame',    icon: '🐘', description: 'Endgame with bishops and pawns' },
    queenEndgame:      { label: 'Queen Endgame',     icon: '👸', description: 'Endgame with queens and pawns' },
    queenRookEndgame:  { label: 'Queen + Rook End.', icon: '♛', description: 'Endgame with queens, rooks and pawns' },

    // ── Result Type ──────────────────────────────────────────────────────────
    crushing:          { label: 'Crushing',          icon: '💪', description: 'Winning by a large material or positional advantage' },
    advantage:         { label: 'Advantage',         icon: '📈', description: 'Gaining a meaningful winning advantage' },
    equality:          { label: 'Equality',          icon: '⚖️', description: 'Finding a move that restores balance' },
    mate:              { label: 'Forced Mate',       icon: '♟', description: 'Forced checkmate sequence' },

    // ── Special Moves ────────────────────────────────────────────────────────
    promotion:         { label: 'Promotion',         icon: '👑', description: 'Promote a pawn to a stronger piece' },
    underPromotion:    { label: 'Underpromotion',    icon: '♟', description: 'Promote a pawn to a knight, bishop or rook instead of a queen' },
    enPassant:         { label: 'En Passant',        icon: '↩️', description: 'Pawn captures using the en passant rule' },
    castling:          { label: 'Castling',          icon: '🏰', description: 'Tactic involving the castling move' },

    // ── Length ───────────────────────────────────────────────────────────────
    oneMove:           { label: 'One Move',          icon: '1️⃣', description: 'A single brilliant move wins' },
    short:             { label: 'Short (2 moves)',   icon: '✌️', description: 'Two moves to win' },
    long:              { label: 'Long (3 moves)',    icon: '3️⃣', description: 'Three moves to win' },
    veryLong:          { label: 'Very Long (4+)',    icon: '📏', description: 'Four or more moves to win' },

    // ── Prestige ─────────────────────────────────────────────────────────────
    master:            { label: 'Master Games',      icon: '🎓', description: 'Puzzles from titled player games' },
    masterVsMaster:    { label: 'Master vs Master',  icon: '🏆', description: 'Both players are titled masters' },
    superGM:           { label: 'Super GM',          icon: '⭐', description: 'Puzzles from super-grandmaster games (2700+ rating)' },
};

// Difficulty labels → Lichess difficulty parameter
export const DIFFICULTY_MAP = {
    easiest: 'easiest',
    easier:  'easier',
    normal:  'normal',
    harder:  'harder',
    hardest: 'hardest',
};

// Rating band → suggested Lichess difficulty for internal calibration
export const RATING_BAND_DIFFICULTY = {
    'beginner':   { min: 600,  max: 1000, difficulty: 'easiest' },
    '800-1200':   { min: 900,  max: 1300, difficulty: 'easier'  },
    '1200-1600':  { min: 1200, max: 1700, difficulty: 'normal'  },
    '1600+':      { min: 1600, max: 2400, difficulty: 'harder'  },
};

const BASE_URL = 'https://lichess.org/api';

export class LichessAPI {
    constructor(token = null) {
        this._lastCall = 0;
        this._minInterval = 1500; // 1.5 seconds — significantly safer for guest users
        this.token = token;
    }

    setToken(token) {
        this.token = token;
        // Authenticated users get much higher limits (200 requests/min vs 20/min)
        this._minInterval = token ? 500 : 1500;
    }

    /**
     * Fetch `count` puzzles from Lichess by calling /api/puzzle/next repeatedly.
     * The /batch endpoint is not public; /next is the correct public endpoint.
     *
     * @param {string} theme       - Lichess theme key e.g. 'fork'
     * @param {string} difficulty  - 'easiest'|'easier'|'normal'|'harder'|'hardest'
     * @param {number} count       - How many puzzles to collect (max 50)
     * @param {object} ratingFilter - { min, max } applied client-side
     * @param {Function} onProgress - optional progress callback (done, total)
     * @param {boolean} strictMove1 - discard puzzles that don't trigger the motif on move 1
     * @param {number} minPop       - ignore puzzles with popularity below this threshold (0-100)
     * @returns {Promise<Array>}   Normalized puzzle objects (deduplicated)
     */
    async fetchBatch(theme, difficulty = 'normal', count = 25, ratingFilter = null, onProgress = null, strictMove1 = false, minPop = 0) {
        const results = [];
        const seenIds = new Set();
        const target = Math.min(count, 50);
        const maxAttempts = target * 5; // allow more retries for filtered-out puzzles
        let attempts = 0;
        let consecutive429s = 0;

        const originalInterval = this._minInterval;
        if (strictMove1) this._minInterval = Math.max(800, this._minInterval + 500); // 2.0s guest, 1.3s with token

        let batchCount = 0;
        while (results.length < target && attempts < maxAttempts) {
            attempts++;
            batchCount++;

            // Burst Management: Pause for 10s every 25 requests to avoid cumulative volume flags
            if (batchCount > 25) {
                console.info('[LichessAPI] Burst limit reached (25). Pausing 10s to stay under volume threshold...');
                if (onProgress) onProgress(results.length, target, 'Burst pause...');
                await new Promise(r => setTimeout(r, 10000));
                if (onProgress) onProgress(results.length, target, '');
                batchCount = 0;
            }

            await this._throttle();

            const url = `${BASE_URL}/puzzle/next?angle=${theme === 'all' ? '' : theme}&difficulty=${difficulty}`;

            let raw;
            try {
                const headers = { 
                    'Accept': 'application/json',
                    'User-Agent': 'ChessPuzzleBookEditor/1.0 (Contact via GitHub)'
                };
                if (this.token) {
                    headers['Authorization'] = `Bearer ${this.token}`;
                }

                const res = await fetch(url, { headers });
                
                if (res.status === 429) {
                    consecutive429s++;
                    
                    // If the VERY FIRST request is blocked, it means the IP is still in a long-term penalty.
                    // Don't wait 60s just to fail again; inform the user and stop.
                    if (results.length === 0) {
                        toast('Your IP is rate-limited by Lichess. Switching to Guest mode or adding a token might help, or wait 10 mins.', 'error');
                        throw new Error('Your IP is currently rate-limited by Lichess. Please wait 10-15 minutes.');
                    }

                    if (consecutive429s >= 3) {
                        throw new Error('Lichess has temporarily blocked your IP for requesting puzzles too fast. Please wait 10-15 minutes before fetching again.');
                    }
                    console.warn(`[LichessAPI] Rate limited (429). Strike ${consecutive429s}/3. Lichess requires a 60-second cooldown...`);
                    if (onProgress) onProgress(results.length, target, 'Cooling down...');
                    await new Promise(r => setTimeout(r, 60000));
                    if (onProgress) onProgress(results.length, target, '');
                    continue; // Try again on next loop iteration without failing
                }
                
                consecutive429s = 0; // reset counter on success
                
                if (res.status === 401) {
                    throw new Error('Invalid Lichess API Token. Please check your token in Settings or remove it to continue as a guest.');
                }

                if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
                raw = await res.json();
            } catch (err) {
                // Network errors or fatal HTTP errors
                if (err.message.includes('temporarily blocked')) {
                    throw err; // bubble up the specific rate limit error immediately
                }
                if (results.length > 0) break; // Return what we have so far
                throw new Error(err.message || 'Failed to fetch puzzles from Lichess');
            }

            const puzzle = this._normalize(raw, theme);
            if (!puzzle) {
                if (onProgress) onProgress(results.length, target, 'Scanning...');
                continue;
            }

            // Deduplicate
            if (seenIds.has(puzzle.id)) continue;

            // Optional: Tactical Scan for Strict Mode
            if (theme !== 'all') {
                const motifPly = TacticAnalyzer.findMotifPly(puzzle.pgn, puzzle.uciMoves, theme);
                puzzle.motifPly = motifPly;

                if (strictMove1 && (!motifPly || motifPly > 1)) {
                    // Tactic doesn't happen on move 1 -- skip in strict mode
                    if (onProgress) onProgress(results.length, target, 'Non-strict match...');
                    continue;
                }
            }

            seenIds.add(puzzle.id);

            // Client-side theme filter (Lichess sometimes ignores the theme param)
            if (theme !== 'all' && !puzzle.themes.includes(theme)) {
                if (onProgress) onProgress(results.length, target, 'Wrong theme...');
                continue;
            }

            // Client-side rating filter
            if (ratingFilter) {
                if (puzzle.rating < (ratingFilter.min || 0) || puzzle.rating > (ratingFilter.max || 9999)) {
                    if (onProgress) onProgress(results.length, target, 'Rating mismatch...');
                    continue;
                }
            }

            // Client-side popularity filter - relax to 10 plays (log10(10)/5 * 100 = 20)
            if (puzzle.popularity < 20) {
                if (onProgress) onProgress(results.length, target, 'Low quality...');
                continue;
            }

            results.push(puzzle);
            if (onProgress) onProgress(results.length, target);
        }

        this._minInterval = originalInterval; // Reset
        return results;
    }

    // Legacy alias — used in fetchUntil below
    async fetchUntil(theme, difficulty, target, ratingFilter, onProgress = null) {
        return this.fetchBatch(theme, difficulty, target, ratingFilter, onProgress);
    }

    /**
     * Normalize a raw Lichess /puzzle/next response into our internal format.
     * @param {object} raw
     * @param {string} requestedTheme - optional prioritizing theme
     */
    _normalize(raw, requestedTheme = null) {
        if (!raw?.puzzle) return null;
        const p = raw.puzzle;
        const g = raw.game;

        // Derive FEN from game PGN + initialPly using FenParser.
        // Lichess (/next API) often only gives the PGN and the ply index.
        // We resolve this immediately to "bake in" the start position for persistence.
        let fen = p.fen || null;
        const pgn = g?.pgn || '';
        const initialPly = p.initialPly ?? 0;

        // Re-resolve FEN and Blunder move from PGN if needed
        // Lichess (/next API) often only gives the PGN and the ply index.
        let blunderUci = null;
        if (!fen && pgn) {
            const resolved = FenParser.fenFromPgn(pgn, initialPly + 1);
            if (resolved?.state?.raw) fen = resolved.state.raw;
            blunderUci = resolved.lastMoveUci;
        }

        // Determine player side from ply
        // Lichess initialPly is 0-indexed and points to the state BEFORE the blunder.
        // If (initialPly + 2) is even, it's Black. If odd, it's White.
        const playerSide = ((initialPly + 2) % 2 === 0) ? 'black' : 'white';

        return {
            id:          p.id,
            side:        playerSide,
            fen:         fen,        
            pgn:         pgn,
            initialPly:  initialPly,
            blunderUci:  blunderUci,
            uciMoves:    [blunderUci, ...(p.solution || [])],
            rating:      p.rating,
            plays:       p.plays || 0,
            popularity:  Math.min(100, Math.round(Math.log10(Math.max(1, p.plays)) / Math.log10(100000) * 100)),
            themes:      p.themes || [],
            motif:       this._primaryMotif(p.themes || []),
            gameUrl:     g ? `https://lichess.org/${g.id}#${initialPly}` : null,
            openingName: g?.opening?.name || null,
            hint:        '',
            explanation: '',
        };
    }

    /** Pick the most "specific" motif from a themes array (avoid generic tags) */
    _primaryMotif(themes) {
        const generic = new Set([
            'middlegame', 'opening', 'endgame', 'crushing', 'advantage', 'equality', 
            'short', 'long', 'veryLong', 'oneMove', 'master', 'masterVsMaster', 'superGM',
            'mate', 'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5'
        ]);
        return themes.find(t => !generic.has(t)) || themes[0] || 'fork';
    }

    async _throttle() {
        const now = Date.now();
        const wait = this._minInterval - (now - this._lastCall);
        if (wait > 0) await new Promise(r => setTimeout(r, wait));
        this._lastCall = Date.now();
    }
}
