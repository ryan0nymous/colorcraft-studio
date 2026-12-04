/**
 * ChessPuzzleProject — data model for a chess tactics workbook.
 * Each project represents one book (e.g. "Chess Tactics for Beginners").
 * Contains chapters, each with instruction text + curated puzzle records.
 */
export class ChessPuzzleProject {
    constructor(options = {}) {
        this.id = options.id || this.generateId();
        this.name = options.name || 'Untitled Chess Book';
        this.type = 'chess';
        this.workspaceName = options.workspaceName || options.name || 'Untitled Chess Book';
        this.workspaceType = 'chess';
        this.createdAt = options.createdAt || new Date().toISOString();
        this.updatedAt = options.updatedAt || new Date().toISOString();
        this.collectionId = options.collectionId || null;
        this.workspaceId = options.workspaceId || null;
        this.folderId = options.folderId || null;

        // Book-level metadata
        this.bookNumber = options.bookNumber || 1;          // Volume number (1, 2, 3...)
        this.ratingBand = options.ratingBand || 'beginner'; // 'beginner'|'800-1200'|'1200-1600'|'1600+'
        this.bookSize = options.bookSize || '8.5x11';
        this.description = options.description || '';

        // Chapter + puzzle structure
        this.chapters = options.chapters || [];   // ChessChapter[]
        this.puzzles = options.puzzles || [];     // ChessPuzzle[] — flat list, referenced by chapter

        // Export / companion site settings
        this.companionBaseUrl = options.companionBaseUrl || 'https://yourdomain.com';
        this.coverColor = options.coverColor || '#1a1a2e';
        this.lichessToken = options.lichessToken || '';

        // Counters (derived, but cached for display)
        this._puzzleCount = options._puzzleCount || 0;
        this._puzzleCounter = options._puzzleCounter || (this.puzzles.length > 0 ? Math.max(...this.puzzles.map(p => {
            const parts = (p.id || '').split('-');
            const num = parseInt(parts[parts.length - 1], 10);
            return isNaN(num) ? 0 : num;
        })) : 0);

        // Migration: ensure all puzzles have unique IDs if they were corrupted by the length-based bug
        this._repairPuzzleIds();
    }

    _repairPuzzleIds() {
        const seen = new Set();
        let changed = false;
        this.puzzles.forEach(p => {
            if (seen.has(p.id)) {
                // Duplicate ID found! Re-generate it using the current counter
                this._puzzleCounter++;
                const sequenceNum = String(this._puzzleCounter).padStart(3, '0');
                const newId = `B${this.bookNumber}-${sequenceNum}`;
                
                // Update references in chapters
                this.chapters.forEach(ch => {
                    ch.examplePuzzleIds = ch.examplePuzzleIds.map(id => id === p.id ? newId : id);
                    ch.drillPuzzleIds = ch.drillPuzzleIds.map(id => id === p.id ? newId : id);
                });

                p.id = newId;
                changed = true;
            }
            seen.add(p.id);
        });
        if (changed) this.updatedAt = new Date().toISOString();
    }

    generateId() {
        return `chess_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    // ─── Chapter operations ──────────────────────────────────────────────────

    addChapter(options = {}) {
        const chapter = {
            id: `ch_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            title: options.title || `Chapter ${this.chapters.length + 1}`,
            motif: options.motif || 'fork',
            instruction: options.instruction || '',   // Markdown text for the teaching section
            examplePuzzleIds: options.examplePuzzleIds || [],   // Fully annotated examples
            drillPuzzleIds: options.drillPuzzleIds || [],        // Practice set
            createdAt: new Date().toISOString(),
        };
        this.chapters.push(chapter);
        this.updatedAt = new Date().toISOString();
        return chapter;
    }

    removeChapter(chapterId) {
        this.chapters = this.chapters.filter(c => c.id !== chapterId);
        // Also remove puzzles belonging only to this chapter
        this.puzzles = this.puzzles.filter(p => p.chapterId !== chapterId);
        this.updatedAt = new Date().toISOString();
    }

    getChapter(chapterId) {
        return this.chapters.find(c => c.id === chapterId) || null;
    }

    // ─── Puzzle operations ───────────────────────────────────────────────────

    /**
     * Add a curated puzzle to the project.
     * Assigns a stable human-readable ID like "B1-037".
     */
    addPuzzle(chapterId, lichessPuzzle, role = 'drill') {
        const chapter = this.getChapter(chapterId);
        if (!chapter) throw new Error(`Chapter ${chapterId} not found`);

        this._puzzleCounter++;
        const sequenceNum = String(this._puzzleCounter).padStart(3, '0');
        const puzzleId = `B${this.bookNumber}-${sequenceNum}`;

        const puzzle = {
            id: puzzleId,
            chapterId,
            role,              // 'example' | 'drill'

            // Source data from Lichess
            lichessId: lichessPuzzle.lichessId || lichessPuzzle.id || 'manual',
            fen: lichessPuzzle.fen,
            uciMoves: lichessPuzzle.uciMoves || [],  // ['e2e4', 'g1f3', ...]
            pgn: lichessPuzzle.pgn || '',
            initialPly: lichessPuzzle.initialPly,
            blunderUci: lichessPuzzle.blunderUci || null,
            puzzleRating: lichessPuzzle.rating || 0,
            popularity: lichessPuzzle.popularity || 0,
            lichessUrl: lichessPuzzle.gameUrl || null,

            // Editorial metadata (author fills these in)
            motif: lichessPuzzle.motif || (lichessPuzzle.themes?.[0] || 'tactics'),
            tags: lichessPuzzle.themes || [],
            ratingBand: this.ratingBand,
            side: lichessPuzzle.side || this.detectSide(lichessPuzzle.fen),
            hint: lichessPuzzle.hint || '',
            explanation: lichessPuzzle.explanation || '',
            finalFen: lichessPuzzle.finalFen || null,
            solutionMoves: lichessPuzzle.solutionMoves || [],

            addedAt: new Date().toISOString(),
        };

        this.puzzles.push(puzzle);
        if (role === 'example') {
            chapter.examplePuzzleIds.push(puzzleId);
        } else {
            chapter.drillPuzzleIds.push(puzzleId);
        }

        this._puzzleCount = this.puzzles.length;
        this.updatedAt = new Date().toISOString();
        return puzzle;
    }

    /**
     * Move a puzzle to a new position within its chapter.
     * Reorders the flat puzzles array and the chapter's ID list.
     * @param {string} puzzleId - ID of the puzzle to move
     * @param {string} beforePuzzleId - ID of the puzzle to insert before, or null to append
     */
    movePuzzleBefore(puzzleId, beforePuzzleId) {
        const puzzle = this.getPuzzle(puzzleId);
        if (!puzzle) return;
        const chapter = this.getChapter(puzzle.chapterId);
        if (!chapter) return;

        // Reorder the flat puzzles array (only within the same chapter)
        const chapterPuzzles = this.puzzles.filter(p => p.chapterId === puzzle.chapterId);
        const others = this.puzzles.filter(p => p.chapterId !== puzzle.chapterId);

        const fromIdx = chapterPuzzles.findIndex(p => p.id === puzzleId);
        chapterPuzzles.splice(fromIdx, 1);

        if (beforePuzzleId) {
            const toIdx = chapterPuzzles.findIndex(p => p.id === beforePuzzleId);
            if (toIdx !== -1) {
                chapterPuzzles.splice(toIdx, 0, puzzle);
            } else {
                chapterPuzzles.push(puzzle);
            }
        } else {
            chapterPuzzles.push(puzzle);
        }

        // Rebuild the flat puzzles array preserving non-chapter entries' relative order
        this.puzzles = others.concat(chapterPuzzles);

        // Also reorder the chapter's ID arrays to stay in sync
        const reorder = (ids) => {
            const sorted = chapterPuzzles.map(p => p.id).filter(id => ids.includes(id));
            return sorted.concat(ids.filter(id => !sorted.includes(id)));
        };
        chapter.examplePuzzleIds = reorder(chapter.examplePuzzleIds);
        chapter.drillPuzzleIds = reorder(chapter.drillPuzzleIds);

        this.updatedAt = new Date().toISOString();
    }

    removePuzzle(puzzleId) {
        const puzzle = this.getPuzzle(puzzleId);
        if (!puzzle) return;
        const chapter = this.getChapter(puzzle.chapterId);
        if (chapter) {
            chapter.examplePuzzleIds = chapter.examplePuzzleIds.filter(id => id !== puzzleId);
            chapter.drillPuzzleIds = chapter.drillPuzzleIds.filter(id => id !== puzzleId);
        }
        this.puzzles = this.puzzles.filter(p => p.id !== puzzleId);
        this._puzzleCount = this.puzzles.length;
        this.updatedAt = new Date().toISOString();
    }

    getPuzzle(puzzleId) {
        return this.puzzles.find(p => p.id === puzzleId) || null;
    }

    getPuzzlesForChapter(chapterId) {
        return this.puzzles.filter(p => p.chapterId === chapterId);
    }

    updatePuzzle(puzzleId, updates) {
        const puzzle = this.getPuzzle(puzzleId);
        if (!puzzle) return null;
        Object.assign(puzzle, updates, { updatedAt: new Date().toISOString() });
        this.updatedAt = new Date().toISOString();
        return puzzle;
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    /**
     * Detect which side to move from a FEN string.
     * FEN format: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1"
     * The second field is 'w' or 'b'.
     */
    detectSide(fen) {
        if (!fen) return 'white';
        const parts = fen.split(' ');
        return parts[1] === 'b' ? 'black' : 'white';
    }

    /**
     * Export companion-data.json structure for the companion site.
     * This is what gets deployed alongside the static site.
     */
    toCompanionData() {
        return {
            book: this.bookNumber,
            title: this.name,
            ratingBand: this.ratingBand,
            chapters: this.chapters.map(ch => ({
                id: ch.id,
                title: ch.title,
                motif: ch.motif,
                puzzles: [
                    ...ch.examplePuzzleIds.map(id => this.getPuzzle(id)).filter(Boolean),
                    ...ch.drillPuzzleIds.map(id => this.getPuzzle(id)).filter(Boolean),
                ].map(p => ({
                    id: p.id,
                    motif: p.motif,
                    ratingBand: p.ratingBand,
                    side: p.side,
                    fen: p.fen,
                    uciMoves: p.uciMoves,
                    pgn: p.pgn,
                    hint: p.hint,
                    explanation: p.explanation,
                    finalFen: p.finalFen,
                    tags: p.tags,
                    role: p.role,
                })),
            })),
        };
    }

    // ─── Serialization ───────────────────────────────────────────────────────

    toJSON() {
        return {
            id: this.id,
            name: this.name,
            type: this.type,
            workspaceName: this.workspaceName,
            workspaceType: this.workspaceType,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
            collectionId: this.collectionId,
            workspaceId: this.workspaceId,
            folderId: this.folderId,
            bookNumber: this.bookNumber,
            ratingBand: this.ratingBand,
            bookSize: this.bookSize,
            description: this.description,
            chapters: this.chapters,
            puzzles: this.puzzles,
            companionBaseUrl: this.companionBaseUrl,
            coverColor: this.coverColor,
            lichessToken: this.lichessToken,
            _puzzleCount: this.puzzles.length,
            _puzzleCounter: this._puzzleCounter
        };
    }

    static fromJSON(json) {
        const project = new ChessPuzzleProject(json);
        return project;
    }

    // ─── Thumbnail for dashboard ─────────────────────────────────────────────

    static renderToCanvas(project, canvas) {
        if (!canvas) return;
        // Draw a mini chess board as the dashboard thumbnail
        const ctx = canvas.getContext('2d');
        const size = canvas.width;
        const sq = size / 8;

        for (let r = 0; r < 8; r++) {
            for (let f = 0; f < 8; f++) {
                const isLight = (r + f) % 2 === 0;
                ctx.fillStyle = isLight ? '#F0D9B5' : '#B58863';
                ctx.fillRect(f * sq, r * sq, sq, sq);
            }
        }

        // Draw a small "♟" text overlay with puzzle count
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(0, size * 0.55, size, size * 0.45);
        ctx.fillStyle = '#fff';
        ctx.font = `bold ${size * 0.18}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('♟', size / 2, size * 0.42);
        ctx.font = `${size * 0.12}px Inter, sans-serif`;
        const count = project?._puzzleCount || 0;
        ctx.fillText(`${count} puzzle${count !== 1 ? 's' : ''}`, size / 2, size * 0.75);
    }
}
