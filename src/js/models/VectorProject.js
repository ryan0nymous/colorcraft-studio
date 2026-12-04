import { MASTER_PALETTE } from '../constants/Colors.js';

/**
 * VectorProject data model
 * Stores vector region data for smooth curve-based coloring pages.
 * Shares palette system and KDP settings with the pixel Project model.
 */
export class VectorProject {
    constructor(options = {}) {
        this.id = options.id || this.generateId();
        this.name = options.name || 'Untitled Vector Design';
        this.type = 'vector'; // Always 'vector'
        this.createdAt = options.createdAt || new Date().toISOString();
        this.updatedAt = options.updatedAt || new Date().toISOString();
        this.workspaceName = options.workspaceName || options.name || 'Untitled Workspace';
        this.collectionId = options.collectionId || null;
        this.workspaceId = options.workspaceId || null;
        this.folderId = options.folderId || null;


        // KDP settings (shared with pixel mode)
        this.bookSize = options.bookSize || '8.5x11';

        // Color settings (shared with pixel mode)
        this.colorCount = options.colorCount || 2;
        this.showNumbers = options.showNumbers !== undefined ? options.showNumbers : true;

        // Palette (shared format with pixel mode)
        this.palette = options.palette || this.generateDefaultPalette();

        // Vector-specific data
        this.regions = options.regions || [];
        this.layers = options.layers || [];
        this.borderWidth = options.borderWidth !== undefined ? options.borderWidth : 3;
        this.borderColor = options.borderColor || '#000000';
        this.viewBox = options.viewBox || { x: 0, y: 0, width: 800, height: 1035 }; // Default aspect for 8.5x11

        // Generator metadata
        this.generatorType = options.generatorType || null; // 'mandala', 'stainedGlass', etc.
        this.generatorParams = options.generatorParams || {};

        // Source image (for image-to-vector pipeline)
        this.sourceImage = options.sourceImage || null;
    }

    generateId() {
        return `vproject_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    }

    generateDefaultPalette() {
        return [
            { id: 'color_0', name: 'Background', hex: '#FFFFFF', number: 0, letter: '0', isVisible: false },
            { id: 'color_1', name: 'Midnight Black', hex: MASTER_PALETTE[1].hex, number: 1, letter: '1', isVisible: true }
        ];
    }

    getKDPSettings() {
        const bleed = 0.125;
        const margin = 0.375;
        const [bookWidth, bookHeight] = this.bookSize.split('x').map(Number);
        return {
            bleed,
            margin,
            trimWidth: bookWidth,
            trimHeight: bookHeight,
            bleedWidth: bookWidth + (2 * bleed),
            bleedHeight: bookHeight + (2 * bleed),
            safeWidth: bookWidth - (2 * margin),
            safeHeight: bookHeight - (2 * margin)
        };
    }

    /**
     * Add a new region to the design
     */
    addRegion(pathData, colorIndex = 1) {
        const region = {
            id: `r_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            path: pathData,          // SVG path string (d attribute)
            colorIndex: colorIndex,
            centroid: null,          // Computed when path is set
        };
        this.regions.push(region);
        this.updatedAt = new Date().toISOString();
        return region;
    }

    /**
     * Set the color of a region
     */
    setRegionColor(regionId, colorIndex) {
        const region = this.regions.find(r => r.id === regionId);
        if (region) {
            region.colorIndex = colorIndex;
            this.updatedAt = new Date().toISOString();
        }
    }

    /**
     * Remove a region
     */
    removeRegion(regionId) {
        const index = this.regions.findIndex(r => r.id === regionId);
        if (index !== -1) {
            this.regions.splice(index, 1);
            this.updatedAt = new Date().toISOString();
            return true;
        }
        return false;
    }

    /**
     * Add a color to the palette (shared logic with pixel mode)
     */
    addColor(selectedColor = null) {
        const lastColor = this.palette[this.palette.length - 1];
        const nextNumber = lastColor ? lastColor.number + 1 : 1;

        const getLabel = (n) => {
            if (n <= 9) return n.toString();
            return String.fromCharCode(65 + (n - 10));
        };

        const newColor = selectedColor ? {
            id: `color_${Date.now()}`,
            name: selectedColor.name,
            hex: selectedColor.hex,
            number: nextNumber,
            letter: getLabel(nextNumber),
            isVisible: true
        } : {
            id: `color_${Date.now()}`,
            name: `Color ${nextNumber}`,
            hex: '#CCCCCC',
            number: nextNumber,
            letter: getLabel(nextNumber),
            isVisible: true
        };

        this.palette.push(newColor);
        return this.palette.length - 1;
    }

    toJSON() {
        return {
            id: this.id,
            name: this.name,
            type: this.type,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
            bookSize: this.bookSize,
            colorCount: this.colorCount,
            showNumbers: this.showNumbers,
            palette: this.palette,
            regions: this.regions,
            layers: this.layers,
            borderWidth: this.borderWidth,
            borderColor: this.borderColor,
            viewBox: this.viewBox,
            generatorType: this.generatorType,
            generatorParams: this.generatorParams,
            sourceImage: this.sourceImage,
            collectionId: this.collectionId,
            workspaceId: this.workspaceId,
            folderId: this.folderId,
            workspaceName: this.workspaceName
        };
    }

    static fromJSON(json) {
        return new VectorProject(json);
    }
}
