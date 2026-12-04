/**
 * MandalaGenerator v5 — Stamp-Based Placement
 * 
 * Places discrete stamp shapes around circles in a pinwheel pattern.
 * Each layer defines: shape, count, rotation offset, size, and radius.
 * 
 * Shapes maintain their proportions — they are NOT deformed into ring sectors.
 * This produces results similar to the Staedtler Mandala Creator.
 */
export class MandalaGenerator {

    /**
     * Shape library — each returns an SVG path string centered at (0,0)
     * with the given size as the approximate bounding dimension.
     */
    static SHAPES = {
        leaf: { label: 'Leaf' },
        circle: { label: 'Circle' },
        ring: { label: 'Ring (Donut)' },
        star8: { label: '8-Point Star' },
        flower: { label: 'Flower' },
        teardrop: { label: 'Teardrop' },
        diamond: { label: 'Diamond' },
        pentagon: { label: 'Pentagon' },
        octagon: { label: 'Octagon' },
        heart: { label: 'Heart' },
        fan: { label: 'Fan' },
        halfCircle: { label: 'Half Circle' },
    };

    generate(options = {}) {
        const {
            folds,           // unused now — count is per-layer
            spread = 50,
            layers = [],
            canvasWidth = 800,
            canvasHeight = 1035,
            colorCount = 6
        } = options;

        if (layers.length === 0) return [];

        const cx = canvasWidth / 2;
        const cy = canvasHeight / 2;
        const maxR = Math.min(cx, cy) * 0.90;

        // Spread controls overall radius
        const spreadFactor = spread / 100;
        const effectiveR = maxR * (0.15 + spreadFactor * 0.85);

        // Distribute layers evenly across the radius
        const layerCount = layers.length;
        const colorOffset = Math.floor(Math.random() * Math.max(1, colorCount - 1));

        const regions = [];
        let rid = 0;

        for (let li = 0; li < layerCount; li++) {
            const layer = layers[li];
            const count = layer.count || 8;
            const shapeName = layer.shape || 'leaf';
            const rotationDeg = layer.rotation || 0;
            const sizePercent = layer.size || 50;

            // Place this layer at its proportional radius
            const layerRadius = effectiveR * ((li + 1) / (layerCount + 1));

            // Size of each stamp (relative to spacing between layers)
            const baseSize = (effectiveR / (layerCount + 1)) * (sizePercent / 50);

            const angleStep = (Math.PI * 2) / count;
            const rotationRad = (rotationDeg * Math.PI) / 180;

            for (let i = 0; i < count; i++) {
                const angle = angleStep * i + rotationRad;
                const px = cx + layerRadius * Math.cos(angle);
                const py = cy + layerRadius * Math.sin(angle);

                // Each stamp is rotated to point outward from center + its position angle
                const stampAngle = angle + Math.PI / 2; // perpendicular to radial line

                const path = this._stampPath(shapeName, px, py, baseSize, stampAngle);
                const colorIndex = ((li + i + colorOffset) % (colorCount - 1)) + 1;

                regions.push({
                    id: `m_${rid++}`,
                    path,
                    colorIndex,
                    centroid: { x: px, y: py }
                });
            }
        }

        return regions;
    }

    // ─── Stamp Path Dispatcher ──────────────────────────────────

    _stampPath(shape, cx, cy, size, angle) {
        switch (shape) {
            case 'leaf': return this._leafStamp(cx, cy, size, angle);
            case 'circle': return this._circleStamp(cx, cy, size);
            case 'ring': return this._ringStamp(cx, cy, size);
            case 'star8': return this._star8Stamp(cx, cy, size, angle);
            case 'flower': return this._flowerStamp(cx, cy, size, angle);
            case 'teardrop': return this._teardropStamp(cx, cy, size, angle);
            case 'diamond': return this._diamondStamp(cx, cy, size, angle);
            case 'pentagon': return this._polygonStamp(cx, cy, size, 5, angle);
            case 'octagon': return this._polygonStamp(cx, cy, size, 8, angle);
            case 'heart': return this._heartStamp(cx, cy, size, angle);
            case 'fan': return this._fanStamp(cx, cy, size, angle);
            case 'halfCircle': return this._halfCircleStamp(cx, cy, size, angle);
            default: return this._leafStamp(cx, cy, size, angle);
        }
    }

    // ─── Transform Helper ───────────────────────────────────────

    /** Rotate point (x,y) around (cx,cy) by angle */
    _rot(x, y, cx, cy, a) {
        const dx = x - cx, dy = y - cy;
        return {
            x: cx + dx * Math.cos(a) - dy * Math.sin(a),
            y: cy + dx * Math.sin(a) + dy * Math.cos(a)
        };
    }

    /** Rotate array of {x,y} points around center */
    _rotPoints(pts, cx, cy, a) {
        return pts.map(p => this._rot(p.x, p.y, cx, cy, a));
    }

    // ─── Stamp Shapes ───────────────────────────────────────────

    _leafStamp(cx, cy, size, angle) {
        const h = size * 1.2;  // tall
        const w = size * 0.45; // narrow

        // Leaf pointing up from (cx, cy), then rotated
        const pts = [
            { x: cx, y: cy - h / 2 },          // tip
            { x: cx + w / 2, y: cy },           // right bulge
            { x: cx, y: cy + h / 2 },           // base
            { x: cx - w / 2, y: cy },           // left bulge
        ];

        const r = this._rotPoints(pts, cx, cy, angle);
        const cp1R = this._rot(cx + w * 0.7, cy - h * 0.25, cx, cy, angle);
        const cp2R = this._rot(cx + w * 0.7, cy + h * 0.25, cx, cy, angle);
        const cp3R = this._rot(cx - w * 0.7, cy + h * 0.25, cx, cy, angle);
        const cp4R = this._rot(cx - w * 0.7, cy - h * 0.25, cx, cy, angle);

        return `M ${r[0].x} ${r[0].y} C ${cp1R.x} ${cp1R.y} ${cp2R.x} ${cp2R.y} ${r[2].x} ${r[2].y} C ${cp3R.x} ${cp3R.y} ${cp4R.x} ${cp4R.y} ${r[0].x} ${r[0].y} Z`;
    }

    _circleStamp(cx, cy, size) {
        const r = size * 0.45;
        return `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
    }

    _ringStamp(cx, cy, size) {
        const outer = size * 0.45;
        const inner = size * 0.25;
        // Outer circle CW, inner circle CCW (creates donut)
        return `M ${cx - outer} ${cy} A ${outer} ${outer} 0 1 0 ${cx + outer} ${cy} A ${outer} ${outer} 0 1 0 ${cx - outer} ${cy} Z ` +
            `M ${cx - inner} ${cy} A ${inner} ${inner} 0 1 1 ${cx + inner} ${cy} A ${inner} ${inner} 0 1 1 ${cx - inner} ${cy} Z`;
    }

    _star8Stamp(cx, cy, size, angle) {
        const outerR = size * 0.5;
        const innerR = size * 0.25;
        const points = [];
        for (let i = 0; i < 16; i++) {
            const a = (Math.PI * 2 / 16) * i + angle;
            const r = i % 2 === 0 ? outerR : innerR;
            points.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
        }
        return `M ${points.map(p => `${p.x} ${p.y}`).join(' L ')} Z`;
    }

    _flowerStamp(cx, cy, size, angle) {
        // 6 small petals arranged in a circle
        const petalR = size * 0.22;
        const centerDist = size * 0.25;
        let d = '';
        for (let i = 0; i < 6; i++) {
            const a = (Math.PI * 2 / 6) * i + angle;
            const px = cx + centerDist * Math.cos(a);
            const py = cy + centerDist * Math.sin(a);
            d += `M ${px - petalR} ${py} A ${petalR} ${petalR} 0 1 0 ${px + petalR} ${py} A ${petalR} ${petalR} 0 1 0 ${px - petalR} ${py} Z `;
        }
        // Center circle
        const cr = size * 0.12;
        d += `M ${cx - cr} ${cy} A ${cr} ${cr} 0 1 0 ${cx + cr} ${cy} A ${cr} ${cr} 0 1 0 ${cx - cr} ${cy} Z`;
        return d;
    }

    _teardropStamp(cx, cy, size, angle) {
        const h = size * 1.1;
        const w = size * 0.35;

        // Teardrop: pointed at top, rounded at bottom
        const tip = this._rot(cx, cy - h / 2, cx, cy, angle);
        const bot = this._rot(cx, cy + h / 3, cx, cy, angle);
        const cp1 = this._rot(cx + w, cy - h * 0.1, cx, cy, angle);
        const cp2 = this._rot(cx + w * 0.8, cy + h * 0.3, cx, cy, angle);
        const cp3 = this._rot(cx - w * 0.8, cy + h * 0.3, cx, cy, angle);
        const cp4 = this._rot(cx - w, cy - h * 0.1, cx, cy, angle);

        return `M ${tip.x} ${tip.y} C ${cp1.x} ${cp1.y} ${cp2.x} ${cp2.y} ${bot.x} ${bot.y} C ${cp3.x} ${cp3.y} ${cp4.x} ${cp4.y} ${tip.x} ${tip.y} Z`;
    }

    _diamondStamp(cx, cy, size, angle) {
        const h = size * 0.6;
        const w = size * 0.35;
        const pts = [
            { x: cx, y: cy - h },
            { x: cx + w, y: cy },
            { x: cx, y: cy + h },
            { x: cx - w, y: cy },
        ];
        const r = this._rotPoints(pts, cx, cy, angle);
        return `M ${r[0].x} ${r[0].y} L ${r[1].x} ${r[1].y} L ${r[2].x} ${r[2].y} L ${r[3].x} ${r[3].y} Z`;
    }

    _polygonStamp(cx, cy, size, sides, angle) {
        const r = size * 0.45;
        const pts = [];
        for (let i = 0; i < sides; i++) {
            const a = (Math.PI * 2 / sides) * i + angle - Math.PI / 2;
            pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
        }
        return `M ${pts.map(p => `${p.x} ${p.y}`).join(' L ')} Z`;
    }

    _heartStamp(cx, cy, size, angle) {
        const s = size * 0.45;
        // Heart shape using cubic beziers, pointing up
        const tip = this._rot(cx, cy + s * 0.9, cx, cy, angle);
        const topL = this._rot(cx - s * 0.5, cy - s * 0.3, cx, cy, angle);
        const topR = this._rot(cx + s * 0.5, cy - s * 0.3, cx, cy, angle);
        const topM = this._rot(cx, cy - s * 0.1, cx, cy, angle);

        const cpL1 = this._rot(cx - s * 1.0, cy - s * 0.8, cx, cy, angle);
        const cpL2 = this._rot(cx - s * 1.0, cy + s * 0.2, cx, cy, angle);
        const cpR1 = this._rot(cx + s * 1.0, cy - s * 0.8, cx, cy, angle);
        const cpR2 = this._rot(cx + s * 1.0, cy + s * 0.2, cx, cy, angle);

        return `M ${topM.x} ${topM.y} C ${cpL1.x} ${cpL1.y} ${cpL1.x} ${cpL1.y} ${topL.x} ${topL.y} C ${cpL2.x} ${cpL2.y} ${cpL2.x} ${cpL2.y} ${tip.x} ${tip.y} C ${cpR2.x} ${cpR2.y} ${cpR2.x} ${cpR2.y} ${topR.x} ${topR.y} C ${cpR1.x} ${cpR1.y} ${cpR1.x} ${cpR1.y} ${topM.x} ${topM.y} Z`;
    }

    _fanStamp(cx, cy, size, angle) {
        // Fan: wide arc at top, narrowing to a point at bottom
        const r = size * 0.5;
        const spread = Math.PI * 0.6; // how wide the fan opens

        const tip = this._rot(cx, cy + r * 0.4, cx, cy, angle);
        const left = this._rot(cx + r * Math.cos(Math.PI / 2 + spread / 2), cy - r * Math.sin(Math.PI / 2 + spread / 2), cx, cy, angle);
        const right = this._rot(cx + r * Math.cos(Math.PI / 2 - spread / 2), cy - r * Math.sin(Math.PI / 2 - spread / 2), cx, cy, angle);
        const arcMid = this._rot(cx, cy - r, cx, cy, angle);

        // Straight lines to tip, arc across top
        const cpL = this._rot(cx - r * 0.6, cy - r * 0.9, cx, cy, angle);
        const cpR = this._rot(cx + r * 0.6, cy - r * 0.9, cx, cy, angle);

        return `M ${tip.x} ${tip.y} L ${left.x} ${left.y} Q ${cpL.x} ${cpL.y} ${arcMid.x} ${arcMid.y} Q ${cpR.x} ${cpR.y} ${right.x} ${right.y} Z`;
    }

    _halfCircleStamp(cx, cy, size, angle) {
        const r = size * 0.45;
        const left = this._rot(cx - r, cy, cx, cy, angle);
        const right = this._rot(cx + r, cy, cx, cy, angle);
        const top = this._rot(cx, cy - r, cx, cy, angle);

        return `M ${left.x} ${left.y} A ${r} ${r} 0 0 1 ${right.x} ${right.y} Z`;
    }
}
