/**
 * NonogramSolver — Line-solving algorithm for nonogram validation.
 * Uses constraint propagation to check if a puzzle has a unique solution.
 */
export class NonogramSolver {
    static DIFFICULTY_PROFILES = {
        easy: { maxClueRatio: 0.8, requireLookAhead: false, requireBacktracking: false },
        medium: { maxClueRatio: 0.6, minSweeps: 4, requireLookAhead: false, requireBacktracking: false },
        hard: { maxClueRatio: 0.5, minSweeps: 10, requireLookAhead: true, requireBacktracking: false },
        extreme: { maxClueRatio: 1.0, requireLookAhead: false, requireBacktracking: true }
    };

    /**
     * Validate an imported nonogram against a specific volume difficulty profile
     * @param {number[][]} gridData 
     * @param {number[][]} rowClues 
     * @param {number[][]} colClues 
     * @param {string} profileId - 'easy', 'medium', 'hard', 'extreme'
     */
    static validateImport(gridData, rowClues, colClues, profileId) {
        const result = NonogramSolver.validate(gridData, rowClues, colClues);
        
        if (!result.solvable) return { accepted: false, rejectReason: "Puzzle is unsolvable or empty.", metrics: null };
        if (!result.unique && !result.potentiallyNonUnique) return { accepted: false, rejectReason: "Puzzle has multiple solutions.", metrics: result.metrics };
        if (result.potentiallyNonUnique && profileId !== 'extreme') return { accepted: false, rejectReason: "Resolution timeout: Potentially non-unique.", metrics: result.metrics };

        const metrics = result.metrics;
        
        switch (profileId) {
            case 'easy':
                if (metrics.maxClueRatio >= 0.8) return { accepted: false, rejectReason: `Rejected for Easy: Largest clue ratio (${(metrics.maxClueRatio*100).toFixed(1)}%) is too large. Image is too 'chunky'.`, metrics };
                if (metrics.usedBoundaryLogic || metrics.usedLookAhead || metrics.usedBacktracking) return { accepted: false, rejectReason: "Rejected for Easy: Requires advanced logic to solve.", metrics };
                break;
            case 'medium':
                if (metrics.maxClueRatio >= 0.6) return { accepted: false, rejectReason: `Rejected for Medium: Largest clue ratio (${(metrics.maxClueRatio*100).toFixed(1)}%) is too large. Image is too 'chunky'.`, metrics };
                if (!metrics.usedBoundaryLogic) return { accepted: false, rejectReason: "Rejected for Medium: Solved too easily by Line Logic. Needs more complexity.", metrics };
                if (metrics.usedLookAhead || metrics.usedBacktracking) return { accepted: false, rejectReason: "Rejected for Medium: Requires Look-ahead or Backtracking. Too difficult.", metrics };
                if (metrics.totalSweeps < 4) return { accepted: false, rejectReason: `Rejected for Medium: Too few sweeps (${metrics.totalSweeps}). Needs more complexity.`, metrics };
                break;
            case 'hard':
                if (metrics.maxClueRatio >= 0.5) return { accepted: false, rejectReason: `Rejected for Hard: Largest clue ratio (${(metrics.maxClueRatio*100).toFixed(1)}%) is too large. Image is too 'chunky'.`, metrics };
                if (!metrics.usedLookAhead) return { accepted: false, rejectReason: "Rejected for Hard: Does not require Look-ahead logic. Needs more complexity.", metrics };
                if (metrics.usedBacktracking) return { accepted: false, rejectReason: "Rejected for Hard: Requires Trial & Error (Backtracking). Too difficult.", metrics };
                if (metrics.totalSweeps < 10) return { accepted: false, rejectReason: `Rejected for Hard: Too few sweeps (${metrics.totalSweeps}). Needs more complexity.`, metrics };
                break;
            case 'extreme':
                if (!metrics.usedBacktracking && metrics.totalSweeps < 20) return { accepted: false, rejectReason: "Rejected for Extreme: Does not require Backtracking and is solved too quickly.", metrics };
                break;
        }
        
        return { accepted: true, rejectReason: null, metrics };
    }

    /**
     * Validate a nonogram puzzle
     * @param {number[][]} gridData - the solution grid (2D array of 0/1)
     * @param {number[][]} rowClues - clues for each row
     * @param {number[][]} colClues - clues for each column
     * @returns {{ solvable: boolean, unique: boolean|string, difficulty: string, metrics: Object }}
     */
    static validate(gridData, rowClues, colClues) {
        const rows = gridData.length;
        const cols = gridData[0]?.length || 0;

        if (rows === 0 || cols === 0) {
            return { solvable: false, unique: false, difficulty: 'unknown', metrics: null };
        }

        const hasFilledCells = gridData.some(row => row.some(cell => cell === 1));
        if (!hasFilledCells) {
            return { solvable: false, unique: false, difficulty: 'unknown', metrics: null };
        }

        try {
            // Check if solvable/unique first via standard logic
            const result = NonogramSolver._solve(rowClues, colClues, rows, cols);

            // Run the detailed difficulty classifier
            const metrics = NonogramSolver.simulateDifficulty(rowClues, colClues, rows, cols);

            let difficultyLabel = 'easy';
            if (metrics.usedBacktracking) difficultyLabel = 'expert';
            else if (metrics.usedLookAhead) difficultyLabel = 'hard';
            else if (metrics.usedBoundaryLogic) difficultyLabel = 'medium';

            return {
                solvable: result.solved,
                unique: result.unique === true,
                potentiallyNonUnique: result.unique === 'timeout',
                difficulty: difficultyLabel,
                metrics: metrics
            };
        } catch (e) {
            console.error('[NonogramSolver] Error:', e);
            return { solvable: false, unique: false, difficulty: 'unknown', metrics: null };
        }
    }

    /**
     * Solve using line-by-line constraint propagation
     */
    static _solve(rowClues, colClues, rows, cols) {
        // State: -1 = unknown, 0 = empty, 1 = filled
        const state = Array.from({ length: rows }, () => Array(cols).fill(-1));

        let changed = true;
        let iterations = 0;
        const maxIterations = 200;

        while (changed && iterations < maxIterations) {
            changed = false;
            iterations++;

            // Process each row
            for (let r = 0; r < rows; r++) {
                const line = state[r].slice();
                const newLine = NonogramSolver._solveLine(line, rowClues[r], cols, 2000);
                if (newLine) {
                    for (let c = 0; c < cols; c++) {
                        if (state[r][c] === -1 && newLine[c] !== -1) {
                            state[r][c] = newLine[c];
                            changed = true;
                        }
                    }
                } else {
                    return { solved: false, unique: false, iterations, pure: true }; // contradiction
                }
            }

            // Process each column
            for (let c = 0; c < cols; c++) {
                const line = [];
                for (let r = 0; r < rows; r++) line.push(state[r][c]);
                const newLine = NonogramSolver._solveLine(line, colClues[c], rows, 2000);
                if (newLine) {
                    for (let r = 0; r < rows; r++) {
                        if (state[r][c] === -1 && newLine[r] !== -1) {
                            state[r][c] = newLine[r];
                            changed = true;
                        }
                    }
                } else {
                    return { solved: false, unique: false, iterations, pure: true }; // contradiction
                }
            }
        }

        // Check if fully solved
        const allDetermined = state.every(row => row.every(cell => cell !== -1));

        // If fully solved by logic alone, it's unique
        if (allDetermined) {
            return { solved: true, unique: true, iterations, pure: true };
        }

        // Not fully solved by pure logic — try backtracking to check uniqueness
        NonogramSolver._callCount = 0;
        const timeoutAt = Date.now() + 3000; // 3 second timeout (prevents browser hang)
        const solutionsResult = NonogramSolver._backtrackSolve(state, rowClues, colClues, rows, cols, 2, timeoutAt);

        if (solutionsResult.count === -1) {
            // Backtracking timed out. Assume solvable but potentially non-unique.
            return {
                solved: true,
                unique: 'timeout',
                iterations,
                pure: false
            };
        }

        return {
            solved: solutionsResult.count >= 1,
            unique: solutionsResult.count === 1,
            solutions: solutionsResult.solutions || [],
            iterations,
            pure: false
        };
    }

    /**
     * Solve a single line by intersecting all valid arrangements
     */
    static _solveLine(line, clues, length, maxArrangements = 50000) {
        const result = line.slice();

        if (!clues || !Array.isArray(clues)) return null;

        // Handle empty clue arrays or [0] clue — all empty
        if (clues.length === 0 || (clues.length === 1 && clues[0] === 0)) {
            return Array(length).fill(0);
        }

        // Generate all valid arrangements for this clue set
        const arrangements = NonogramSolver._generateArrangements(clues, length, line, maxArrangements);

        if (arrangements.length === 0) {
            return null; // No valid arrangements — contradiction
        }

        // If we hit the arrangement limit, we don't have the full possibility space.
        // Intersecting a partial list causes false positives. Return unmodified.
        if (arrangements.length >= maxArrangements) {
            return result;
        }

        // Intersect: if all arrangements agree on a cell, determine it
        for (let i = 0; i < length; i++) {
            if (result[i] !== -1) continue;

            const allFilled = arrangements.every(arr => arr[i] === 1);
            const allEmpty = arrangements.every(arr => arr[i] === 0);

            if (allFilled) result[i] = 1;
            else if (allEmpty) result[i] = 0;
        }

        return result;
    }

    /**
     * Generate all valid arrangements of clue blocks in a line,
     * filtered by compatibility with current known state.
     */
    static _generateArrangements(clues, length, knownState, maxArrangements = 50000) {
        const arrangements = [];
        const totalBlocks = clues.reduce((a, b) => a + b, 0);
        const totalGaps = clues.length - 1; // minimum gaps between blocks
        const slack = length - totalBlocks - totalGaps;

        if (slack < 0) return arrangements;

        NonogramSolver._placeBlocks(clues, 0, 0, length, [], knownState, arrangements, maxArrangements);

        return arrangements;
    }

    static _placeBlocks(clues, clueIdx, pos, length, current, knownState, results, maxResults) {
        if (results.length >= maxResults) return;

        if (clueIdx >= clues.length) {
            // Fill remaining positions with empty
            const arrangement = current.slice();
            for (let i = pos; i < length; i++) {
                if (knownState[i] === 1) return; // contradiction
                arrangement.push(0);
            }
            results.push(arrangement);
            return;
        }

        const blockLen = clues[clueIdx];
        const remainingBlocks = clues.slice(clueIdx + 1).reduce((a, b) => a + b, 0);
        const remainingGaps = clues.length - clueIdx - 1;
        const maxStart = length - blockLen - remainingBlocks - remainingGaps;

        for (let start = pos; start <= maxStart; start++) {
            if (results.length >= maxResults) return;

            // Check if we can place empty cells before this block
            let valid = true;
            const partial = current.slice();

            for (let i = pos; i < start; i++) {
                if (knownState[i] === 1) { valid = false; break; }
                partial.push(0);
            }
            if (!valid) continue;

            // Check if we can place the block here
            for (let i = start; i < start + blockLen; i++) {
                if (knownState[i] === 0) { valid = false; break; }
                partial.push(1);
            }
            if (!valid) continue;

            // If there are more blocks, need at least one gap after
            if (clueIdx < clues.length - 1) {
                const gapPos = start + blockLen;
                if (gapPos < length && knownState[gapPos] === 1) continue;
                partial.push(0);
                NonogramSolver._placeBlocks(clues, clueIdx + 1, gapPos + 1, length, partial, knownState, results, maxResults);
            } else {
                NonogramSolver._placeBlocks(clues, clueIdx + 1, start + blockLen, length, partial, knownState, results, maxResults);
            }
        }
    }

    /**
     * Backtracking solver to count solutions (up to maxSolutions)
     */
    static _backtrackSolve(state, rowClues, colClues, rows, cols, maxSolutions, timeoutAt = 0) {
        if (timeoutAt > 0 && Date.now() > timeoutAt) return { count: -1 };
        NonogramSolver._callCount = (NonogramSolver._callCount || 0) + 1;
        if (NonogramSolver._callCount > 500000) return { count: -1 };

        let unknownR = -1; let unknownC = -1;
        for (let r = 0; r < rows && unknownR === -1; r++) {
            for (let c = 0; c < cols; c++) {
                if (state[r][c] === -1) { unknownR = r; unknownC = c; break; }
            }
        }

        if (unknownR === -1) {
            const valid = NonogramSolver._isValidSolution(state, rowClues, colClues);
            return { count: valid ? 1 : 0, solutions: valid ? [state.map(r => r.slice())] : [] };
        }

        let totalSolutions = [];
        for (const value of [0, 1]) {
            const copy = state.map(row => row.slice());
            copy[unknownR][unknownC] = value;

            // Proper propagation loop
            let valid = true;
            let changed = true;
            let pIters = 0;
            const affectedRows = new Set([unknownR]);
            const affectedCols = new Set([unknownC]);

            while (changed && pIters < 20) {
                changed = false; pIters++;
                for (const r of affectedRows) {
                    const newLine = NonogramSolver._solveLine(copy[r], rowClues[r], cols, 2000);
                    if (!newLine) { valid = false; break; }
                    for (let c = 0; c < cols; c++) {
                        if (copy[r][c] === -1 && newLine[c] !== -1) {
                            copy[r][c] = newLine[c]; changed = true; affectedCols.add(c);
                        }
                    }
                }
                if (!valid) break;
                affectedRows.clear();
                for (const c of affectedCols) {
                    const colLine = [];
                    for (let r = 0; r < rows; r++) colLine.push(copy[r][c]);
                    const newLine = NonogramSolver._solveLine(colLine, colClues[c], rows, 2000);
                    if (!newLine) { valid = false; break; }
                    for (let r = 0; r < rows; r++) {
                        if (copy[r][c] === -1 && newLine[r] !== -1) {
                            copy[r][c] = newLine[r]; changed = true; affectedRows.add(r);
                        }
                    }
                }
                if (!valid) break;
                affectedCols.clear();
            }

            if (valid) {
                const res = NonogramSolver._backtrackSolve(copy, rowClues, colClues, rows, cols, maxSolutions - totalSolutions.length, timeoutAt);
                if (res.count === -1) return { count: -1 };
                if (res.count > 0) {
                    totalSolutions = totalSolutions.concat(res.solutions);
                    if (totalSolutions.length >= maxSolutions) {
                        return { count: totalSolutions.length, solutions: totalSolutions.slice(0, maxSolutions) };
                    }
                }
            }
        }

        return { count: totalSolutions.length, solutions: totalSolutions };
    }


    /**
     * Check if a fully determined state matches all clues
     */
    static _isValidSolution(state, rowClues, colClues) {
        const rows = state.length;
        const cols = state[0].length;

        // Check rows
        for (let r = 0; r < rows; r++) {
            const clue = NonogramSolver._extractClue(state[r]);
            if (!NonogramSolver._cluesMatch(clue, rowClues[r])) return false;
        }

        // Check columns
        for (let c = 0; c < cols; c++) {
            const colLine = [];
            for (let r = 0; r < rows; r++) colLine.push(state[r][c]);
            const clue = NonogramSolver._extractClue(colLine);
            if (!NonogramSolver._cluesMatch(clue, colClues[c])) return false;
        }

        return true;
    }

    static _extractClue(line) {
        const clue = [];
        let count = 0;
        for (const cell of line) {
            if (cell === 1) {
                count++;
            } else {
                if (count > 0) clue.push(count);
                count = 0;
            }
        }
        if (count > 0) clue.push(count);
        return clue.length > 0 ? clue : [0];
    }

    static _cluesMatch(a, b) {
        if (a.length !== b.length) return false;
        return a.every((v, i) => v === b[i]);
    }

    /**
     * Rate difficulty based on grid size and solver characteristics
     */
    static _rateDifficulty(rows, cols, iterations, pureSolvable) {
        // Fallback or legacy uses. We use simulateDifficulty directly instead.
        return 'hard';
    }

    /**
     * Simulate difficulty levels 1 through 5, categorize bottlenecks and track metrics.
     */
    static simulateDifficulty(rowClues, colClues, rows, cols) {
        const state = Array.from({ length: rows }, () => Array(cols).fill(-1));
        
        let usedBoundaryLogic = false;
        let usedLookAhead = false;
        let usedBacktracking = false;
        let lookAheadFoundCells = 0;
        let backtrackCells = 0;
        let totalSweeps = 0;

        const totalCells = rows * cols;
        const countSolved = () => state.flat().filter(c => c !== -1).length;

        const maxRowClue = Math.max(0, ...rowClues.flat());
        const maxColClue = Math.max(0, ...colClues.flat());
        const maxClueRatio = Math.max(
            cols > 0 ? maxRowClue / cols : 0,
            rows > 0 ? maxColClue / rows : 0
        );

        // Try logic levels up to 200 iterations
        let iters = 0;
        while (countSolved() < totalCells && iters < 200) {
            iters++;
            totalSweeps++;
            const before = countSolved();

            // Level 1: Overlap / Projection
            NonogramSolver._applyLevel1(state, rowClues, colClues, rows, cols);
            if (countSolved() > before) {
                continue;
            }

            // Level 2: Boundary / Block logic
            NonogramSolver._applyLevel2(state, rowClues, colClues, rows, cols);
            if (countSolved() > before) {
                usedBoundaryLogic = true;
                continue;
            }

            // Level 3: Space analysis (full permutations)
            NonogramSolver._applyLevel3(state, rowClues, colClues, rows, cols);
            if (countSolved() > before) {
                usedBoundaryLogic = true;
                continue;
            }

            // Level 4: 1-depth lookahead
            NonogramSolver._applyLevel4(state, rowClues, colClues, rows, cols);
            const afterLevel4 = countSolved();
            if (afterLevel4 > before) {
                usedLookAhead = true;
                lookAheadFoundCells += (afterLevel4 - before);
                continue;
            }

            // Level 5: Trial/Error Backtracking flag
            usedBacktracking = true;
            backtrackCells += (totalCells - countSolved());
            break; // True backtracking happens in _solve, just record the metric
        }

        const frustrationScore = (totalSweeps * 2) + (lookAheadFoundCells * 5) + (backtrackCells * 10);

        // Determine Label
        let difficultyLabel = 'easy';
        if (usedBacktracking) difficultyLabel = 'expert';
        else if (usedLookAhead) difficultyLabel = 'hard';
        else if (usedBoundaryLogic || totalSweeps > 3) difficultyLabel = 'medium';

        return {
            difficultyLabel,
            usedBoundaryLogic,
            usedLookAhead,
            usedBacktracking,
            totalSweeps,
            maxClueRatio,
            lookAheadFoundCells,
            backtrackCells,
            frustrationScore
        };
    }

    static _applyLevel1(state, rowClues, colClues, rows, cols) {
        // Simple line overlap (pure math without space gaps)
        for (let r = 0; r < rows; r++) NonogramSolver._overlapProject(state[r], rowClues[r]);
        for (let c = 0; c < cols; c++) {
            const line = [];
            for (let r = 0; r < rows; r++) line.push(state[r][c]);
            NonogramSolver._overlapProject(line, colClues[c]);
            for (let r = 0; r < rows; r++) if (state[r][c] === -1) state[r][c] = line[r];
        }
    }

    static _overlapProject(line, clues) {
        if (!clues || !Array.isArray(clues)) return;
        if (clues.length === 0 || (clues.length === 1 && clues[0] === 0)) {
            for (let i = 0; i < line.length; i++) if (line[i] === -1) line[i] = 0;
            return;
        }
        const slack = line.length - clues.reduce((a, b) => a + b, 0) - (clues.length - 1);
        if (slack < 0) return;

        let pos = 0;
        for (let c of clues) {
            if (c > slack) {
                // Overlap interval is from (pos + slack) to (pos + c - 1)
                for (let i = pos + slack; i < pos + c; i++) {
                    if (line[i] === -1) line[i] = 1;
                }
            }
            pos += c + 1;
        }
    }

    static _applyLevel2(state, rowClues, colClues, rows, cols) {
        // Boundary forcing, completed block elimination (using heuristics)
        for (let r = 0; r < rows; r++) NonogramSolver._boundaryForce(state[r], rowClues[r]);
        for (let c = 0; c < cols; c++) {
            const line = [];
            for (let r = 0; r < rows; r++) line.push(state[r][c]);
            NonogramSolver._boundaryForce(line, colClues[c]);
            for (let r = 0; r < rows; r++) if (state[r][c] === -1) state[r][c] = line[r];
        }
    }

    static _boundaryForce(line, clues) {
        if (!clues || !Array.isArray(clues)) return;
        if (clues.length === 0 || (clues.length === 1 && clues[0] === 0)) return;

        // 1. Fill unreachable spaces with 0
        const minClue = Math.min(...clues);
        let space = 0;
        let spaceStart = 0;
        for (let i = 0; i <= line.length; i++) {
            if (i < line.length && line[i] !== 0) {
                if (space === 0) spaceStart = i;
                space++;
            } else {
                if (space > 0 && space < minClue) {
                    // Space too small for any clue
                    let hasOne = false;
                    for (let j = spaceStart; j < i; j++) if (line[j] === 1) hasOne = true;
                    if (!hasOne) {
                        for (let j = spaceStart; j < i; j++) if (line[j] === -1) line[j] = 0;
                    }
                }
                space = 0;
            }
        }

        // 2. Completed block elimination (wrap max blocks)
        const maxClue = Math.max(...clues);
        let block = 0;
        let blockStart = 0;
        for (let i = 0; i <= line.length; i++) {
            if (i < line.length && line[i] === 1) {
                if (block === 0) blockStart = i;
                block++;
            } else {
                if (block === maxClue) {
                    if (blockStart > 0 && line[blockStart - 1] === -1) line[blockStart - 1] = 0;
                    if (i < line.length && line[i] === -1) line[i] = 0;
                }
                block = 0;
            }
        }
    }

    static _applyLevel3(state, rowClues, colClues, rows, cols) {
        // Full spatial permutations (solveLine)
        for (let r = 0; r < rows; r++) {
            if (!state[r].includes(-1)) continue;
            const newRow = NonogramSolver._solveLine(state[r], rowClues[r], cols, 2000);
            if (newRow) {
                for (let c = 0; c < cols; c++) if (state[r][c] === -1 && newRow[c] !== -1) state[r][c] = newRow[c];
            }
        }
        for (let c = 0; c < cols; c++) {
            const line = [];
            for (let r = 0; r < rows; r++) line.push(state[r][c]);
            if (!line.includes(-1)) continue;
            const newCol = NonogramSolver._solveLine(line, colClues[c], rows, 2000);
            if (newCol) {
                for (let r = 0; r < rows; r++) if (state[r][c] === -1 && newCol[r] !== -1) state[r][c] = newCol[r];
            }
        }
    }

    static _applyLevel4(state, rowClues, colClues, rows, cols) {
        // 1-depth lookahead
        let changed = false;
        for (let r = 0; r < rows && !changed; r++) {
            for (let c = 0; c < cols && !changed; c++) {
                if (state[r][c] !== -1) continue;

                for (const testVal of [0, 1]) {
                    state[r][c] = testVal;
                    // Test Row
                    const testRow = NonogramSolver._solveLine(state[r], rowClues[r], cols, 500);
                    let rowContradicts = !testRow;
                    // Test Col
                    const colLine = [];
                    for (let tr = 0; tr < rows; tr++) colLine.push(state[tr][c]);
                    const testCol = NonogramSolver._solveLine(colLine, colClues[c], rows, 500);
                    let colContradicts = !testCol;

                    if (rowContradicts || colContradicts) {
                        // testVal causes contradiction; opposite is strictly forced
                        state[r][c] = 1 - testVal;
                        changed = true;
                        break;
                    }
                    // Revert test
                    state[r][c] = -1;
                }
            }
        }
    }
}
