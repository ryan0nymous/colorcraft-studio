import Dexie from 'dexie';
import Papa from 'papaparse';

/**
 * LocalDatabase — high-performance storage and query engine for the Lichess 
 * Puzzle Database (CSV). Uses Dexie (IndexedDB) for billions-scale local searching.
 */
export class LocalDatabase {
    constructor() {
        this.db = new Dexie('LichessLocalDB');
        
        // Define schema
        // themes is a multi-valued index (*) so we can query any individual tag
        this.db.version(1).stores({
            puzzles: 'id, rating, popularity, *themes'
        });
    }

    /**
     * Stream a Lichess CSV file into IndexedDB with optional filtering.
     * @param {File} file - The CSV file object from an <input>
     * @param {Function} onProgress - (count, status)
     * @param {object} filters - { minRating, maxRating }
     */
    async importCSV(file, onProgress, filters = {}) {
        if (!file.name.toLowerCase().endsWith('.csv')) {
            throw new Error('Invalid file type. Please upload the decompressed .csv file, not the .zst package.');
        }

        const { minRating = 0, maxRating = 4000 } = filters;

        return new Promise((resolve, reject) => {
            let puzzlesSaved = 0;
            let batch = [];
            const BATCH_SIZE = 2000;

            Papa.parse(file, {
                header: true,
                skipEmptyLines: true,
                worker: false,
                chunkSize: 1024 * 1024 * 10, // 10MB
                chunk: async (results, parser) => {
                    parser.pause();

                    try {
                        for (const row of results.data) {
                            if (!row.PuzzleId) continue;
                            
                            // SELECTIVE INDEXING: Skip puzzles outside the rating band
                            const puzzleRating = parseInt(row.Rating) || 0;
                            if (puzzleRating < minRating || puzzleRating > maxRating) continue;
                            
                            const themesArr = (row.Themes || '').split(' ').filter(Boolean);
                            const fenParts = (row.FEN || '').split(' ');
                            const active = fenParts[1] || 'w';
                            const side = (active === 'w') ? 'black' : 'white';
                            
                            batch.push({
                                id:          row.PuzzleId,
                                fen:         row.FEN,
                                side:        side,
                                uciMoves:    (row.Moves || '').split(' ').filter(Boolean),
                                rating:      puzzleRating,
                                popularity:  parseInt(row.Popularity) || 0,
                                plays:       parseInt(row.NbPlays) || 0,
                                themes:      themesArr,
                                gameUrl:     row.GameUrl,
                                openingTags: (row.OpeningTags || '').split(' ').filter(Boolean)
                            });

                            if (batch.length >= BATCH_SIZE) {
                                await this.db.puzzles.bulkPut(batch);
                                puzzlesSaved += batch.length;
                                batch = [];
                                
                                if (onProgress) onProgress(puzzlesSaved, 'Indexing...');
                                await new Promise(r => setTimeout(r, 0));
                            }
                        }
                        parser.resume();
                    } catch (err) {
                        console.error('[LocalDatabase] Fatal Save Error:', err);
                        parser.abort();
                        const errorMsg = (err.name === 'QuotaExceededError') 
                            ? 'Disk Space Full: Your browser has run out of space for this database (~8GB required).'
                            : `Storage Error: ${err.message}`;
                        reject(new Error(errorMsg));
                    }
                },
                complete: async () => {
                    try {
                        if (batch.length > 0) {
                            await this.db.puzzles.bulkPut(batch);
                            puzzlesSaved += batch.length;
                        }
                        if (onProgress) onProgress(puzzlesSaved, 'Complete');
                        resolve(puzzlesSaved);
                    } catch (err) {
                        reject(err);
                    }
                },
                error: (err) => {
                    reject(err);
                }
            });
        });
    }

    /**
     * Search the local database for puzzles using fast random sampling.
     * @param {object} filters - { theme, minRating, maxRating, minPop, count }
     */
    async search(filters) {
        const { theme, minRating, maxRating, minPop, count = 25 } = filters;
        
        let collection = this.db.puzzles;
        let totalCount = 0;

        // 1. Get a fast count of the base index to determine the offset range
        if (theme && theme !== 'all') {
            collection = this.db.puzzles.where('themes').equals(theme);
            totalCount = await collection.count();
        } else {
            totalCount = await this.db.puzzles.count();
        }

        if (totalCount === 0) return [];

        // 2. Performance optimization: Instead of counting the FULL filtered set (slow),
        // we jump to a random offset in the base index and filter a batch of items.
        // We take a larger batch (1000) to increase the chance of finding matches 
        // that satisfy the rating/popularity filters.
        const batchSize = 1000;
        const maxOffset = Math.max(0, totalCount - batchSize);
        const randomOffset = Math.floor(Math.random() * maxOffset);

        console.log(`[LocalDatabase] Sampling from offset ${randomOffset} (Total matching theme: ${totalCount})`);

        const batch = await collection.offset(randomOffset).limit(batchSize).toArray();

        // 3. Filter the batch in memory (instant)
        // Also derive side if missing (for legacy databases)
        const results = batch.filter(p => {
            const rMatch = p.rating >= minRating && p.rating <= maxRating;
            const pMatch = p.popularity >= (minPop || 0);
            return rMatch && pMatch;
        }).map(p => {
            if (!p.side) {
                // FEN active color is the player who just moved (the blunderer)
                // So the puzzle PLAYER is the opposite color.
                const fenParts = (p.fen || '').split(' ');
                const active = fenParts[1] || 'w';
                p.side = (active === 'w') ? 'black' : 'white';
            }
            return p;
        });

        // 4. Return up to the requested count, shuffled
        return results
            .sort(() => Math.random() - 0.5)
            .slice(0, count);
    }

    async getStats() {
        const count = await this.db.puzzles.count();
        const health = await this.getStorageHealth();
        return { count, health };
    }

    async getStorageHealth() {
        if (!navigator.storage || !navigator.storage.estimate) return null;
        try {
            const estimate = await navigator.storage.estimate();
            return {
                usage: estimate.usage || 0,
                quota: estimate.quota || 0,
                percent: (estimate.usage / estimate.quota) * 100
            };
        } catch (e) {
            console.warn('[LocalDatabase] Storage estimate failed:', e);
            return null;
        }
    }

    async clear() {
        await this.db.puzzles.clear();
    }
}
