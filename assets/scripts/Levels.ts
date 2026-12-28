export interface LevelConfig {
    id: number;
    name: string;
    cols: number;
    rows: number;
    blocked: number[];
    tier: number;
    stars3: number;
    stars2: number;
    scramble: number;
    layout?: number[];
    exitRow?: number; // Right exit starts at this zero-based row and matches block 1's height.
}

export const TIER_NAMES = ['入门', '进阶', '挑战', '大师', '华容'];
export const TIER_COLORS = [0x4FE3CF, 0x9B7BFF, 0xFF6FB5, 0xFFC857, 0xFF8A63];

export const LEVELS: LevelConfig[] = [
    { id: 1, name: '初启', cols: 3, rows: 3, blocked: [], tier: 1, stars3: 24, stars2: 38, scramble: 110 },
    { id: 2, name: '窄巷', cols: 3, rows: 4, blocked: [], tier: 1, stars3: 36, stars2: 56, scramble: 160 },
    { id: 3, name: '横街', cols: 4, rows: 3, blocked: [], tier: 1, stars3: 36, stars2: 56, scramble: 160 },
    { id: 4, name: '方庭', cols: 4, rows: 4, blocked: [], tier: 1, stars3: 64, stars2: 100, scramble: 240 },
    { id: 5, name: '切角', cols: 4, rows: 4, blocked: [0, 3, 12, 15], tier: 1, stars3: 46, stars2: 72, scramble: 180 },
    { id: 6, name: '阶梯', cols: 4, rows: 4, blocked: [7, 10, 11, 13, 14, 15], tier: 2, stars3: 32, stars2: 52, scramble: 150 },
    { id: 7, name: '缺口', cols: 4, rows: 4, blocked: [5, 6], tier: 2, stars3: 54, stars2: 84, scramble: 220 },
    {
        id: 8, name: '交叉', cols: 5, rows: 5,
        blocked: [0, 1, 3, 4, 5, 9, 15, 19, 20, 21, 23, 24],
        tier: 2, stars3: 44, stars2: 70, scramble: 160,
    },
    { id: 9, name: '高塔', cols: 4, rows: 5, blocked: [], tier: 2, stars3: 92, stars2: 145, scramble: 300 },
    { id: 10, name: '阔野', cols: 5, rows: 4, blocked: [], tier: 2, stars3: 92, stars2: 145, scramble: 300 },
    { id: 11, name: '巨轮', cols: 5, rows: 5, blocked: [], tier: 3, stars3: 135, stars2: 210, scramble: 420 },
    { id: 12, name: '圆台', cols: 5, rows: 5, blocked: [0, 4, 20, 24], tier: 3, stars3: 105, stars2: 168, scramble: 360 },
    {
        id: 13, name: '菱湖', cols: 5, rows: 5,
        blocked: [0, 1, 3, 4, 5, 9, 15, 19, 20, 21, 23, 24],
        tier: 3, stars3: 48, stars2: 76, scramble: 200,
    },
    {
        id: 14, name: '斜坡', cols: 5, rows: 5,
        blocked: [14, 18, 19, 22, 23, 24],
        tier: 3, stars3: 82, stars2: 126, scramble: 300,
    },
    { id: 15, name: '斜影', cols: 5, rows: 5, blocked: [6, 12, 18], tier: 3, stars3: 112, stars2: 175, scramble: 380 },
    { id: 16, name: '双塔', cols: 5, rows: 5, blocked: [2, 7, 17, 22], tier: 4, stars3: 102, stars2: 160, scramble: 340 },
    { id: 17, name: '天井', cols: 5, rows: 5, blocked: [12], tier: 4, stars3: 125, stars2: 195, scramble: 420 },
    { id: 18, name: '沙漏', cols: 5, rows: 5, blocked: [11, 12, 13], tier: 4, stars3: 118, stars2: 182, scramble: 380 },
    { id: 19, name: '四柱', cols: 5, rows: 5, blocked: [6, 8, 16, 18], tier: 4, stars3: 108, stars2: 170, scramble: 340 },
    { id: 20, name: '极境', cols: 5, rows: 6, blocked: [], tier: 4, stars3: 215, stars2: 325, scramble: 520 },
    // Fixed Klotski starts. Optimal cell moves, including the exit: 10, 18, 26, 29, 33.
    {
        id: 21, name: '启程', cols: 4, rows: 4, blocked: [], tier: 5, stars3: 12, stars2: 18, scramble: 0,
        exitRow: 1,
        layout: [1, 1, 0, 5, 1, 1, 0, 0, 2, 3, 4, 4, 2, 3, 0, 6],
    },
    {
        id: 22, name: '让路', cols: 4, rows: 4, blocked: [], tier: 5, stars3: 22, stars2: 32, scramble: 0,
        exitRow: 1,
        layout: [1, 1, 4, 4, 1, 1, 2, 0, 0, 3, 2, 5, 0, 3, 0, 6],
    },
    {
        id: 23, name: '绕行', cols: 4, rows: 4, blocked: [], tier: 5, stars3: 32, stars2: 46, scramble: 0,
        exitRow: 1,
        layout: [1, 1, 0, 0, 1, 1, 4, 4, 0, 0, 2, 3, 5, 6, 2, 3],
    },
    {
        id: 24, name: '换位', cols: 4, rows: 4, blocked: [], tier: 5, stars3: 36, stars2: 52, scramble: 0,
        exitRow: 1,
        layout: [1, 1, 3, 3, 1, 1, 4, 4, 0, 0, 2, 0, 0, 5, 2, 6],
    },
    {
        id: 25, name: '围城', cols: 4, rows: 4, blocked: [], tier: 5, stars3: 40, stars2: 60, scramble: 0,
        exitRow: 1,
        layout: [1, 1, 0, 0, 1, 1, 4, 4, 5, 2, 3, 0, 0, 2, 3, 6],
    },
];

export const LEVEL_COUNT = LEVELS.length;

// 临时开放全部关卡，便于测试；改为 false 即恢复逐关解锁。
export const UNLOCK_ALL_LEVELS = true;

export function getLevel(id: number): LevelConfig {
    return LEVELS[Math.max(0, Math.min(LEVEL_COUNT - 1, id - 1))];
}

export function walkableCells(level: LevelConfig): number[] {
    const blocked = new Set(level.blocked);
    const cells: number[] = [];
    for (let i = 0; i < level.cols * level.rows; i++) {
        if (!blocked.has(i)) cells.push(i);
    }
    return cells;
}

export function levelTileCount(level: LevelConfig): number {
    return level.cols * level.rows - level.blocked.length - 1;
}

export function tierColor(tier: number): number {
    return TIER_COLORS[Math.max(0, Math.min(TIER_COLORS.length - 1, tier - 1))];
}

export interface PieceInfo {
    id: number;
    w: number;
    h: number;
    x: number;
    y: number;
    targetX: number;
    targetY: number;
}

const pieceCache = new Map<number, PieceInfo[]>();

export function isKlotski(level: LevelConfig): boolean {
    return !!level.layout && level.layout.length > 0;
}

export function levelPieces(level: LevelConfig): PieceInfo[] {
    if (!level.layout) return [];
    const cached = pieceCache.get(level.id);
    if (cached) return cached;
    const ids: number[] = [];
    for (let i = 0; i < level.layout.length; i++) {
        const id = level.layout[i];
        if (id > 0 && ids.indexOf(id) < 0) ids.push(id);
    }
    ids.sort((a, b) => a - b);
    const pieces: PieceInfo[] = [];
    for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        let minC = level.cols;
        let maxC = -1;
        let minR = level.rows;
        let maxR = -1;
        for (let cell = 0; cell < level.layout.length; cell++) {
            if (level.layout[cell] !== id) continue;
            const c = cell % level.cols;
            const r = Math.floor(cell / level.cols);
            if (c < minC) minC = c;
            if (c > maxC) maxC = c;
            if (r < minR) minR = r;
            if (r > maxR) maxR = r;
        }
        pieces.push({
            id,
            w: maxC - minC + 1,
            h: maxR - minR + 1,
            x: minC,
            y: minR,
            targetX: minC,
            targetY: minR,
        });
    }
    pieceCache.set(level.id, pieces);
    return pieces;
}

export function levelPieceCount(level: LevelConfig): number {
    return levelPieces(level).length;
}
