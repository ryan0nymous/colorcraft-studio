/**
 * Recolor & Styling Utilities
 * Algorithms for region detection and color manipulation.
 */
export class RecolorUtils {
    /**
     * Identifies independent "islands" of connected pixels.
     * @param {Array<Array<number>>} grid - The 2D grid data.
     * @returns {Array<Array<{x: number, y: number}>>} Array of regions, each being an array of pixel coordinates.
     */
    static findConnectedRegions(grid) {
        if (!grid || grid.length === 0) return [];
        const height = grid.length;
        const width = grid[0].length;
        const visited = Array.from({ length: height }, () => Array(width).fill(false));
        const regions = [];

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (grid[y][x] !== 0 && !visited[y][x]) {
                    const pixels = this._floodFill(grid, x, y, visited);
                    if (pixels.length > 0) {
                        // Calculate metadata
                        let minX = width, minY = height, maxX = 0, maxY = 0;
                        let sumX = 0, sumY = 0;

                        pixels.forEach(p => {
                            if (p.x < minX) minX = p.x;
                            if (p.x > maxX) maxX = p.x;
                            if (p.y < minY) minY = p.y;
                            if (p.y > maxY) maxY = p.y;
                            sumX += p.x;
                            sumY += p.y;
                        });

                        regions.push({
                            pixels,
                            area: pixels.length,
                            centroid: { x: sumX / pixels.length, y: sumY / pixels.length },
                            bounds: { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
                        });
                    }
                }
            }
        }

        return regions;
    }

    /**
     * Internal flood fill to collect connected pixels of ANY non-zero color.
     */
    static _floodFill(grid, startX, startY, visited) {
        const height = grid.length;
        const width = grid[0].length;
        const pixels = [];
        const stack = [[startX, startY]];

        visited[startY][startX] = true;

        while (stack.length > 0) {
            const [x, y] = stack.pop();
            pixels.push({ x, y });

            const neighbors = [
                [x + 1, y], [x - 1, y],
                [x, y + 1], [x, y - 1],
                [x + 1, y + 1], [x - 1, y - 1],
                [x + 1, y - 1], [x - 1, y + 1]
            ];

            for (const [nx, ny] of neighbors) {
                if (nx >= 0 && nx < width && ny >= 0 && ny < height &&
                    grid[ny][nx] !== 0 && !visited[ny][nx]) {
                    visited[ny][nx] = true;
                    stack.push([nx, ny]);
                }
            }
        }

        return pixels;
    }
}
