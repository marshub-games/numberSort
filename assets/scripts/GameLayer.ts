import {
    _decorator, BlockInputEvents, Component, EventTouch, Game, Graphics, Label, Node, Tween,
    UIOpacity, UITransform, Vec2, Vec3, game, tween,
} from 'cc';
import { Sound } from './Sfx';
import { completeLevel, levelRecord, saveMuted } from './Store';
import { LEVELS, LevelConfig, levelPieces, levelPieceCount, levelTileCount, tierColor, walkableCells } from './Levels';
import {
    C, FH, FW, addBlockNumber, addButton, addCircleButton, addGlass, addSparkle, addStar, addText, addTileNumber,
    formatTime, glowNode, hsl, killTweens, makeNode, opacityOf, paintBlock, paintTile, paintWell,
    rgba, setText, tileHue,
} from './UIKit';

const { ccclass } = _decorator;

const BOARD_Y = 40;

interface TileEntry {
    root: Node;
    art: Node;
    glow: UIOpacity;
}

interface KlotskiBlock {
    id: number;
    w: number;
    h: number;
    wPx: number;
    hPx: number;
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    root: Node;
    art: Node;
    glow: UIOpacity;
}

export interface GameCallbacks {
    onExit: () => void;
    onNext: (levelId: number) => void;
}

@ccclass('GameLayer')
export class GameLayer extends Component {
    private level!: LevelConfig;
    private callbacks: GameCallbacks = { onExit: () => {}, onNext: () => {} };
    private board: Node | null = null;
    private tiles = new Map<number, TileEntry>();
    private blocks = new Map<number, KlotskiBlock>();
    private klotski = false;
    private occupancy: number[] = [];
    private dragBlockId = -1;
    private cells: number[] = [];
    private values: number[] = [];
    private tileCount = 0;
    private emptyIndex = 0;

    private cellPx = 0;
    private gapPx = 0;
    private step = 0;
    private tilePx = 0;
    private boardW = 0;
    private boardH = 0;

    private moves = 0;
    private elapsed = 0;
    private running = false;
    private started = false;
    private wasRunning = false;
    private won = false;
    private locked = true;
    private built = false;
    private finished = false;

    private movesValue: Label | null = null;
    private timeValue: Label | null = null;
    private bestValue: Label | null = null;
    private lastShownSecond = -1;

    private soundIconNode: Node | null = null;
    private swipeStart: Vec2 = new Vec2();
    private winLayer: Node | null = null;

    build(level: LevelConfig, callbacks: GameCallbacks): void {
        this.level = level;
        this.callbacks = callbacks;
        this.klotski = !!level.layout && level.layout.length > 0;
        this.cells = walkableCells(level);
        this.tileCount = this.klotski ? levelPieceCount(level) : levelTileCount(level);
        this.computeMetrics();
        this.buildHeader();
        this.buildStats();
        this.buildBoard();
        this.buildFooter();
        if (this.klotski) {
            this.buildBlocks();
            this.dealKlotski();
        } else {
            this.buildTiles();
            this.dealInitial();
        }
        this.refreshBest();
        this.built = true;
    }

    private computeMetrics(): void {
        const cols = this.level.cols;
        const rows = this.level.rows;
        this.gapPx = 10;
        const byWidth = (684 - 36 - (cols - 1) * this.gapPx) / cols;
        const byHeight = (740 - 36 - (rows - 1) * this.gapPx) / rows;
        this.cellPx = Math.max(48, Math.floor(Math.min(196, byWidth, byHeight)));
        this.step = this.cellPx + this.gapPx;
        const gridW = cols * this.cellPx + (cols - 1) * this.gapPx;
        const gridH = rows * this.cellPx + (rows - 1) * this.gapPx;
        this.boardW = gridW + 36;
        this.boardH = gridH + 36;
        this.tilePx = this.cellPx - 8;
    }

    private buildHeader(): void {
        addCircleButton(this.node, -300, 590, 80, 'back', () => {
            this.leave();
        }, 1.35);
        addText(this.node, `第 ${this.level.id} 关`, 0, 596, 38, 0xF2ECFF, { bold: true, width: 480, spacing: 2, shadow: true });
        addText(this.node, `${this.level.name} · ${this.level.cols} × ${this.level.rows} · ${this.tileCount} 块`, 0, 554, 16, 0x877BB0, { width: 460, spacing: 1 }, 235);

        const soundButton = addCircleButton(this.node, 300, 590, 80, 'sound', () => {
            Sound.setMuted(!Sound.muted);
            saveMuted(Sound.muted);
            this.refreshSoundIcon();
            Sound.play('tap');
        }, 1.25);
        this.soundIconNode = soundButton.getChildByName('Icon');
        this.refreshSoundIcon();
    }

    private buildStats(): void {
        const chipXs = [-220, 0, 220];
        const titles = ['步数', '时间', '最佳'];
        const titleTints = [0xB3A6D8, 0x8FD9DD, 0xFFD36A];
        for (let i = 0; i < 3; i++) {
            const chip = addGlass(this.node, chipXs[i], 472, 214, 92, 26, 10, 24);
            addText(chip, titles[i], 0, 26, 18, titleTints[i], { width: 170, spacing: 2 }, 235);
        }
        this.movesValue = addText(this.node, '0', -220, 458, 32, 0xFFFFFF, { bold: true, width: 180 });
        this.timeValue = addText(this.node, '00:00', 0, 458, 30, 0xFFFFFF, { bold: true, width: 200 });
        this.bestValue = addText(this.node, '--:--', 220, 458, 29, C.gold, { bold: true, width: 200 });
    }

    private buildBoard(): void {
        const board = makeNode(this.node, 'Board', 0, BOARD_Y, this.boardW, this.boardH);
        this.board = board;
        const g = board.addComponent(Graphics);
        const halfW = this.boardW / 2;
        const halfH = this.boardH / 2;
        const r = 42;

        g.fillColor = rgba(0x02010A, 60);
        g.roundRect(-halfW + 4, -halfH - 24, this.boardW, this.boardH, r);
        g.fill();
        g.fillColor = rgba(0x02010A, 55);
        g.roundRect(-halfW + 2, -halfH - 12, this.boardW, this.boardH, r);
        g.fill();
        g.strokeColor = rgba(tierColor(this.level.tier), 70);
        g.lineWidth = 12;
        g.roundRect(-halfW - 6, -halfH - 6, this.boardW + 12, this.boardH + 12, r + 6);
        g.stroke();
        g.fillColor = rgba(0x0A051D, 200);
        g.roundRect(-halfW, -halfH, this.boardW, this.boardH, r);
        g.fill();
        g.fillColor = rgba(0xFFFFFF, 12);
        g.roundRect(-halfW + 6, 6, this.boardW - 12, halfH - 14, Math.max(8, r - 8));
        g.fill();
        g.strokeColor = rgba(0xFFFFFF, 38);
        g.lineWidth = 2;
        g.roundRect(-halfW + 1, -halfH + 1, this.boardW - 2, this.boardH - 2, r - 1);
        g.stroke();

        const slots = makeNode(board, 'Slots', 0, 0, this.boardW, this.boardH);
        const sg = slots.addComponent(Graphics);
        for (let i = 0; i < this.level.blocked.length; i++) {
            const p = this.cellPosition(this.level.blocked[i]);
            this.paintWall(sg, p.x, p.y);
        }
        for (let i = 0; i < this.cells.length; i++) {
            const p = this.cellPosition(this.cells[i]);
            paintWell(sg, this.cellPx, p.x, p.y);
        }
        this.paintMapOutline(sg);

        const catcher = makeNode(board, 'Touch', 0, 0, this.boardW, this.boardH);
        let held = -1;
        catcher.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
            if (!this.built || this.won || this.locked) {
                held = -1;
                this.dragBlockId = -1;
                return;
            }
            const loc = e.getUILocation();
            this.swipeStart.set(loc.x, loc.y);
            if (this.klotski) {
                const index = this.cellAt(loc.x, loc.y, true);
                this.dragBlockId = index >= 0 ? this.occupancy[index] : -1;
                if (this.dragBlockId > 0) {
                    Sound.play('pickup');
                    this.pressBlock(this.dragBlockId, true);
                }
                return;
            }
            const index = this.cellAt(loc.x, loc.y);
            held = index >= 0 ? this.values[index] : 0;
            if (held > 0) {
                Sound.play('pickup');
                this.pressTile(held, true);
            }
        });
        catcher.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            if (this.klotski) {
                const id = this.dragBlockId;
                this.dragBlockId = -1;
                if (id > 0) this.pressBlock(id, false);
                if (!this.built) return;
                const loc = e.getUILocation();
                const dx = loc.x - this.swipeStart.x;
                const dy = loc.y - this.swipeStart.y;
                const dist = Math.max(Math.abs(dx), Math.abs(dy));
                if (this.won || this.locked || id <= 0) return;
                if (dist >= 30) {
                    this.swipeBlock(id, dx, dy);
                } else {
                    this.tapBlock(id);
                }
                return;
            }
            const value = held;
            held = -1;
            if (value > 0) this.pressTile(value, false);
            if (!this.built) return;
            const loc = e.getUILocation();
            const dx = loc.x - this.swipeStart.x;
            const dy = loc.y - this.swipeStart.y;
            const dist = Math.max(Math.abs(dx), Math.abs(dy));
            if (this.won || this.locked) return;
            if (dist >= 52) {
                this.handleSwipe(dx, dy);
            } else if (dist < 36 && value > 0) {
                this.handleTileTap(value);
            }
        });
        catcher.on(Node.EventType.TOUCH_CANCEL, () => {
            if (this.klotski) {
                if (this.dragBlockId > 0) this.pressBlock(this.dragBlockId, false);
                this.dragBlockId = -1;
                return;
            }
            if (held > 0) this.pressTile(held, false);
            held = -1;
        });
    }

    private paintWall(g: Graphics, x: number, y: number): void {
        const s = this.cellPx;
        const r = s * 0.2;
        g.fillColor = rgba(0x000000, 85);
        g.roundRect(x - s / 2, y - s / 2, s, s, r);
        g.fill();
        g.strokeColor = rgba(0xFFFFFF, 9);
        g.lineWidth = 1.5;
        g.roundRect(x - s / 2 + 1, y - s / 2 + 1, s - 2, s - 2, r - 1);
        g.stroke();
        const d = s * 0.16;
        g.strokeColor = rgba(0xFFFFFF, 15);
        g.lineWidth = 1.6;
        g.moveTo(x - d, y - d);
        g.lineTo(x + d, y + d);
        g.moveTo(x + d, y - d);
        g.lineTo(x - d, y + d);
        g.stroke();
    }

    private paintMapOutline(g: Graphics): void {
        const loops = this.boundaryLoops();
        const tier = tierColor(this.level.tier);
        g.lineJoin = Graphics.LineJoin.ROUND;
        g.lineCap = Graphics.LineCap.ROUND;
        for (let i = 0; i < loops.length; i++) {
            const loop = loops[i];
            this.strokeLoop(g, loop, tier, 22, 12);
            this.strokeLoop(g, this.offsetLoop(loop, 5.5), tier, 210, 2.7);
            this.strokeLoop(g, this.offsetLoop(loop, -5.5), 0xFFF4DA, 120, 1.7);
        }
    }

    private boundaryLoops(): Array<Array<{ x: number; y: number }>> {
        const cols = this.level.cols;
        const rows = this.level.rows;
        const walkable = new Set<number>(this.cells);
        const isWalk = (c: number, r: number): boolean => {
            return c >= 0 && c < cols && r >= 0 && r < rows && walkable.has(r * cols + c);
        };
        interface Edge { sx: number; sy: number; ex: number; ey: number; }
        const edges: Edge[] = [];
        for (let i = 0; i < this.cells.length; i++) {
            const index = this.cells[i];
            const c = index % cols;
            const r = Math.floor(index / cols);
            if (!isWalk(c, r - 1)) edges.push({ sx: c + 1, sy: r, ex: c, ey: r });
            if (!isWalk(c + 1, r)) edges.push({ sx: c + 1, sy: r + 1, ex: c + 1, ey: r });
            if (!isWalk(c, r + 1)) edges.push({ sx: c, sy: r + 1, ex: c + 1, ey: r + 1 });
            if (!isWalk(c - 1, r)) edges.push({ sx: c, sy: r, ex: c, ey: r + 1 });
        }

        const starts = new Map<string, number[]>();
        for (let i = 0; i < edges.length; i++) {
            const key = `${edges[i].sx},${edges[i].sy}`;
            const list = starts.get(key);
            if (list) list.push(i);
            else starts.set(key, [i]);
        }

        const used: boolean[] = new Array(edges.length).fill(false);
        const loops: Array<Array<{ x: number; y: number }>> = [];
        const step = this.step;
        for (let first = 0; first < edges.length; first++) {
            if (used[first]) continue;
            const points: Array<{ x: number; y: number }> = [];
            let current = first;
            let guard = edges.length + 2;
            let closed = false;
            while (guard-- > 0) {
                if (used[current]) break;
                used[current] = true;
                const e = edges[current];
                points.push({
                    x: (e.sx - cols / 2) * step,
                    y: (rows / 2 - e.sy) * step,
                });
                if (e.ex === edges[first].sx && e.ey === edges[first].sy) {
                    closed = true;
                    break;
                }
                const candidates = starts.get(`${e.ex},${e.ey}`) || [];
                let best = -1;
                let bestTurn = -Infinity;
                const inX = e.ex - e.sx;
                const inY = e.ey - e.sy;
                for (let i = 0; i < candidates.length; i++) {
                    const cand = candidates[i];
                    if (used[cand]) continue;
                    const ce = edges[cand];
                    const outX = ce.ex - ce.sx;
                    const outY = ce.ey - ce.sy;
                    const turn = inX * -outY - -inY * outX;
                    if (turn > bestTurn) {
                        bestTurn = turn;
                        best = cand;
                    }
                }
                if (best < 0) break;
                current = best;
            }
            if (closed && points.length >= 3) loops.push(points);
        }
        return loops;
    }

    private offsetLoop(points: Array<{ x: number; y: number }>, dist: number): Array<{ x: number; y: number }> {
        const n = points.length;
        const out: Array<{ x: number; y: number }> = [];
        for (let i = 0; i < n; i++) {
            const a = points[(i - 1 + n) % n];
            const b = points[i];
            const c = points[(i + 1) % n];
            const d1x = b.x - a.x;
            const d1y = b.y - a.y;
            const d2x = c.x - b.x;
            const d2y = c.y - b.y;
            const l1 = Math.hypot(d1x, d1y) || 1;
            const l2 = Math.hypot(d2x, d2y) || 1;
            const n1x = (d1y / l1) * dist;
            const n1y = (-d1x / l1) * dist;
            const n2x = (d2y / l2) * dist;
            const n2y = (-d2x / l2) * dist;
            const p1x = a.x + n1x;
            const p1y = a.y + n1y;
            const p2x = b.x + n2x;
            const p2y = b.y + n2y;
            const cross = d1x * d2y - d1y * d2x;
            if (Math.abs(cross) < 1e-6) {
                out.push({ x: b.x + n1x, y: b.y + n1y });
            } else {
                const t = ((p2x - p1x) * d2y - (p2y - p1y) * d2x) / cross;
                out.push({ x: p1x + d1x * t, y: p1y + d1y * t });
            }
        }
        return out;
    }

    private strokeLoop(g: Graphics, points: Array<{ x: number; y: number }>, hex: number, alpha: number, width: number): void {
        if (points.length < 3) return;
        g.strokeColor = rgba(hex, alpha);
        g.lineWidth = width;
        g.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) g.lineTo(points[i].x, points[i].y);
        g.close();
        g.stroke();
    }

    private buildFooter(): void {
        addButton(this.node, 0, -390, 470, 92, '重新排列', 'ghost', () => this.restart(), { icon: 'refresh', fontSize: 30, textOffsetX: 22 });
        addText(
            this.node,
            this.klotski ? '拖动方块 · 滑入空位' : '点击空格旁的方块 · 或滑动棋盘',
            0, -470, 21, 0x8C80B4, { width: 660 }, 240,
        );
        addText(this.node, `三星目标 ≤ ${this.level.stars3} 步`, 0, -512, 17, C.gold, { width: 400 }, 210);
    }

    private buildTiles(): void {
        if (!this.board) return;
        for (let v = 1; v <= this.tileCount; v++) {
            const root = makeNode(this.board, 'Tile' + v, 0, 0, this.tilePx, this.tilePx);
            const art = makeNode(root, 'Art', 0, 0, this.tilePx, this.tilePx);
            const g = art.addComponent(Graphics);
            paintTile(g, this.tilePx, v, false, this.tileCount);
            addTileNumber(art, v, this.tilePx);
            const glow = opacityOf(art, 255);
            this.tiles.set(v, { root, art, glow });
        }
    }

    private buildBlocks(): void {
        if (!this.board) return;
        const infos = levelPieces(this.level);
        const maxPiece = infos.length;
        for (let i = 0; i < infos.length; i++) {
            const info = infos[i];
            const wPx = info.w * this.step - this.gapPx - 8;
            const hPx = info.h * this.step - this.gapPx - 8;
            const root = makeNode(this.board, 'Block' + info.id, 0, 0, wPx, hPx);
            const art = makeNode(root, 'Art', 0, 0, wPx, hPx);
            const g = art.addComponent(Graphics);
            paintBlock(g, wPx, hPx, info.id, false, maxPiece);
            addBlockNumber(art, info.id, wPx, hPx);
            const glow = opacityOf(art, 255);
            this.blocks.set(info.id, {
                id: info.id,
                w: info.w,
                h: info.h,
                wPx,
                hPx,
                x: info.x,
                y: info.y,
                targetX: info.targetX,
                targetY: info.targetY,
                root,
                art,
                glow,
            });
        }
        this.occupancy = new Array(this.level.cols * this.level.rows).fill(0);
    }

    private blockCenter(p: KlotskiBlock): Vec3 {
        const base = this.cellPosition(p.y * this.level.cols + p.x);
        return new Vec3(base.x + (p.w - 1) * this.step / 2, base.y - (p.h - 1) * this.step / 2, 0);
    }

    private paintBlockLook(p: KlotskiBlock, placed: boolean): void {
        const g = p.art.getComponent(Graphics);
        if (!g) return;
        g.clear();
        paintBlock(g, p.wPx, p.hPx, p.id, placed, this.blocks.size);
    }

    private isBlockPlaced(p: KlotskiBlock): boolean {
        return p.x === p.targetX && p.y === p.targetY;
    }

    private writeBlockCells(p: KlotskiBlock): void {
        for (let r = p.y; r < p.y + p.h; r++) {
            for (let c = p.x; c < p.x + p.w; c++) {
                this.occupancy[r * this.level.cols + c] = p.id;
            }
        }
    }

    private clearBlockCells(p: KlotskiBlock): void {
        for (let r = p.y; r < p.y + p.h; r++) {
            for (let c = p.x; c < p.x + p.w; c++) {
                this.occupancy[r * this.level.cols + c] = 0;
            }
        }
    }

    private resetKlotskiState(): void {
        this.occupancy.fill(0);
        this.blocks.forEach((p) => {
            p.x = p.targetX;
            p.y = p.targetY;
            this.writeBlockCells(p);
        });
    }

    private canMoveBlock(p: KlotskiBlock, dx: number, dy: number): boolean {
        const nx = p.x + dx;
        const ny = p.y + dy;
        if (nx < 0 || ny < 0 || nx + p.w > this.level.cols || ny + p.h > this.level.rows) return false;
        for (let r = ny; r < ny + p.h; r++) {
            for (let c = nx; c < nx + p.w; c++) {
                const index = r * this.level.cols + c;
                if (this.level.blocked.indexOf(index) >= 0) return false;
                const v = this.occupancy[index];
                if (v !== 0 && v !== p.id) return false;
            }
        }
        return true;
    }

    private applyBlockMove(p: KlotskiBlock, dx: number, dy: number): void {
        this.clearBlockCells(p);
        p.x += dx;
        p.y += dy;
        this.writeBlockCells(p);
    }

    private countBlocksOffTarget(): number {
        let off = 0;
        this.blocks.forEach((p) => {
            if (!this.isBlockPlaced(p)) off++;
        });
        return off;
    }

    private isKlotskiSolved(): boolean {
        return this.countBlocksOffTarget() === 0;
    }

    private legalDirections(p: KlotskiBlock): Array<[number, number]> {
        const dirs: Array<[number, number]> = [];
        if (this.canMoveBlock(p, 1, 0)) dirs.push([1, 0]);
        if (this.canMoveBlock(p, -1, 0)) dirs.push([-1, 0]);
        if (this.canMoveBlock(p, 0, 1)) dirs.push([0, 1]);
        if (this.canMoveBlock(p, 0, -1)) dirs.push([0, -1]);
        return dirs;
    }

    private scrambleKlotski(): void {
        const pieces = Array.from(this.blocks.values());
        const minOff = Math.max(4, Math.min(pieces.length - 1, Math.ceil(pieces.length * 0.6)));
        let fallback: { occ: number[]; anchors: Array<[number, number]>; off: number } | null = null;
        for (let attempt = 0; attempt < 60; attempt++) {
            this.resetKlotskiState();
            this.randomWalkKlotski(this.level.scramble);
            const off = this.countBlocksOffTarget();
            if (!this.isKlotskiSolved() && off >= minOff) return;
            if (!fallback || off > fallback.off) {
                fallback = {
                    occ: this.occupancy.slice(),
                    anchors: pieces.map((p) => [p.x, p.y] as [number, number]),
                    off,
                };
            }
        }
        if (fallback) {
            this.occupancy = fallback.occ;
            for (let i = 0; i < pieces.length; i++) {
                pieces[i].x = fallback.anchors[i][0];
                pieces[i].y = fallback.anchors[i][1];
            }
        }
        if (this.isKlotskiSolved()) this.randomWalkKlotski(10);
    }

    private randomWalkKlotski(steps: number): void {
        const pieces = Array.from(this.blocks.values());
        const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        let lastId = -1;
        let lastDx = 0;
        let lastDy = 0;
        for (let i = 0; i < steps; i++) {
            let options: Array<{ p: KlotskiBlock; dx: number; dy: number }> = [];
            for (let k = 0; k < pieces.length; k++) {
                const p = pieces[k];
                for (let d = 0; d < dirs.length; d++) {
                    const dx = dirs[d][0];
                    const dy = dirs[d][1];
                    if (lastId === p.id && dx === -lastDx && dy === -lastDy) continue;
                    if (this.canMoveBlock(p, dx, dy)) options.push({ p, dx, dy });
                }
            }
            if (options.length === 0) {
                for (let k = 0; k < pieces.length; k++) {
                    const p = pieces[k];
                    for (let d = 0; d < dirs.length; d++) {
                        const dx = dirs[d][0];
                        const dy = dirs[d][1];
                        if (this.canMoveBlock(p, dx, dy)) options.push({ p, dx, dy });
                    }
                }
            }
            if (options.length === 0) break;
            const pick = options[Math.floor(Math.random() * options.length)];
            this.applyBlockMove(pick.p, pick.dx, pick.dy);
            lastId = pick.p.id;
            lastDx = pick.dx;
            lastDy = pick.dy;
        }
    }

    private placeBlock(p: KlotskiBlock, animate: boolean, delay: number): void {
        p.root.setPosition(this.blockCenter(p));
        this.paintBlockLook(p, this.isBlockPlaced(p));
        if (animate) {
            p.art.setScale(0.4, 0.4, 1);
            p.glow.opacity = 90;
            tween(p.art).delay(delay).to(0.3, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
            tween(p.glow).delay(delay).to(0.22, { opacity: 255 }).start();
        } else {
            p.art.setScale(1, 1, 1);
            p.glow.opacity = 255;
        }
    }

    private dealKlotski(): void {
        this.scrambleKlotski();
        const pieces = Array.from(this.blocks.values());
        for (let i = 0; i < pieces.length; i++) {
            this.placeBlock(pieces[i], true, 0.05 + i * 0.012);
        }
        this.locked = true;
        this.moves = 0;
        this.elapsed = 0;
        this.started = false;
        this.running = false;
        this.won = false;
        this.refreshMoves();
        this.refreshTime();
        this.scheduleOnce(() => { this.locked = false; }, 0.5);
    }

    private pressBlock(id: number, down: boolean): void {
        const p = this.blocks.get(id);
        if (!p) return;
        Tween.stopAllByTarget(p.art);
        if (down) {
            tween(p.art).to(0.08, { scale: new Vec3(0.95, 0.95, 1) }).start();
        } else {
            tween(p.art).to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        }
    }

    private nudgeBlock(p: KlotskiBlock): void {
        Tween.stopAllByTarget(p.art);
        tween(p.art)
            .to(0.05, { position: new Vec3(7, 0, 0) })
            .to(0.09, { position: new Vec3(-6, 0, 0) })
            .to(0.06, { position: new Vec3(0, 0, 0) })
            .start();
    }

    private tapBlock(id: number): void {
        if (this.locked || this.won) return;
        const p = this.blocks.get(id);
        if (!p) return;
        const dirs = this.legalDirections(p);
        if (dirs.length === 1) {
            this.moveBlockOneStep(p, dirs[0][0], dirs[0][1]);
        } else {
            this.nudgeBlock(p);
            Sound.play('nope');
        }
    }

    private swipeBlock(id: number, dx: number, dy: number): void {
        if (this.locked || this.won) return;
        const p = this.blocks.get(id);
        if (!p) return;
        let stepX = 0;
        let stepY = 0;
        if (Math.abs(dx) > Math.abs(dy)) stepX = dx > 0 ? 1 : -1;
        else stepY = dy > 0 ? -1 : 1;
        if (stepX === 0 && stepY === 0) return;
        this.moveBlockOneStep(p, stepX, stepY);
    }

    private moveBlockOneStep(p: KlotskiBlock, dx: number, dy: number): void {
        if (this.locked || this.won) return;
        if (!this.canMoveBlock(p, dx, dy)) {
            this.nudgeBlock(p);
            Sound.play('nope');
            return;
        }
        const wasPlaced = this.isBlockPlaced(p);
        this.applyBlockMove(p, dx, dy);
        this.moves++;
        this.locked = true;
        if (!this.started) {
            this.started = true;
            this.running = true;
        }
        this.refreshMoves();
        Sound.play('slide');
        Tween.stopAllByTarget(p.root);
        tween(p.root)
            .to(0.14, { position: this.blockCenter(p) }, { easing: 'quadOut' })
            .call(() => this.finishBlockMove(p, wasPlaced))
            .start();
    }

    private finishBlockMove(p: KlotskiBlock, wasPlaced: boolean): void {
        const placed = this.isBlockPlaced(p);
        this.paintBlockLook(p, placed);
        if (placed && !wasPlaced) {
            const center = this.blockCenter(p);
            this.sparkAtPoint(center.x, center.y, p.id, Math.max(p.wPx, p.hPx) * 0.34);
            Sound.play('place');
        }
        this.locked = false;
        if (this.isKlotskiSolved()) this.onWin();
    }

    private restartKlotski(): void {
        this.blocks.forEach((p) => {
            Tween.stopAllByTarget(p.art);
            tween(p.art).to(0.14, { scale: new Vec3(0.3, 0.3, 1) }).start();
            Tween.stopAllByTarget(p.glow);
            tween(p.glow).to(0.14, { opacity: 90 }).start();
        });
        this.scheduleOnce(() => {
            this.scrambleKlotski();
            const pieces = Array.from(this.blocks.values());
            for (let i = 0; i < pieces.length; i++) {
                this.placeBlock(pieces[i], true, (i) * 0.012);
            }
            this.scheduleOnce(() => { this.locked = false; }, 0.46);
        }, 0.17);
    }

    public cellPosition(index: number): Vec3 {
        const col = index % this.level.cols;
        const row = Math.floor(index / this.level.cols);
        return new Vec3(
            (col - (this.level.cols - 1) / 2) * this.step,
            ((this.level.rows - 1) / 2 - row) * this.step,
            0,
        );
    }

    private cellAt(uiX: number, uiY: number, anyCell = false): number {
        if (!this.board) return -1;
        const ui = this.board.getComponent(UITransform);
        if (!ui) return -1;
        const local = ui.convertToNodeSpaceAR(new Vec3(uiX, uiY, 0));
        const col = Math.round(local.x / this.step + (this.level.cols - 1) / 2);
        const row = Math.round((this.level.rows - 1) / 2 - local.y / this.step);
        if (col < 0 || col >= this.level.cols || row < 0 || row >= this.level.rows) return -1;
        const offX = Math.abs(local.x - (col - (this.level.cols - 1) / 2) * this.step);
        const offY = Math.abs(local.y - ((this.level.rows - 1) / 2 - row) * this.step);
        if (offX > this.cellPx / 2 + 8 || offY > this.cellPx / 2 + 8) return -1;
        const index = row * this.level.cols + col;
        if (anyCell) return this.level.blocked.indexOf(index) >= 0 ? -1 : index;
        if (this.values[index] < 0) return -1;
        return index;
    }

    private dealInitial(): void {
        this.values = this.makeShuffled();
        this.emptyIndex = this.values.indexOf(0);
        for (let v = 1; v <= this.tileCount; v++) {
            const entry = this.tiles.get(v)!;
            const idx = this.values.indexOf(v);
            entry.root.setPosition(this.cellPosition(idx));
            this.paintLook(v, idx === this.solutionIndex(v));
            entry.art.setScale(0.55, 0.55, 1);
            entry.glow.opacity = 0;
            tween(entry.art).delay(v * 0.01).to(0.32, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
            tween(entry.glow).delay(v * 0.01).to(0.22, { opacity: 255 }).start();
        }
        this.locked = true;
        this.moves = 0;
        this.elapsed = 0;
        this.started = false;
        this.running = false;
        this.won = false;
        this.refreshMoves();
        this.refreshTime();
        this.scheduleOnce(() => { this.locked = false; }, 0.5);
    }

    private makeShuffled(): number[] {
        const total = this.level.cols * this.level.rows;
        let last: number[] = [];
        for (let attempt = 0; attempt < 50; attempt++) {
            const vals = new Array<number>(total).fill(-1);
            for (let i = 0; i < this.cells.length; i++) {
                vals[this.cells[i]] = i === this.cells.length - 1 ? 0 : i + 1;
            }
            let empty = this.cells[this.cells.length - 1];
            let prev = -1;
            for (let i = 0; i < this.level.scramble; i++) {
                let options = this.neighborsIn(vals, empty).filter((n) => n !== prev);
                if (options.length === 0) options = this.neighborsIn(vals, empty);
                if (options.length === 0) break;
                const pick = options[Math.floor(Math.random() * options.length)];
                vals[empty] = vals[pick];
                vals[pick] = 0;
                prev = empty;
                empty = pick;
            }
            let inPlace = 0;
            for (let v = 1; v <= this.tileCount; v++) {
                if (vals[this.cells[v - 1]] === v) inPlace++;
            }
            last = vals;
            if (!this.solvedFrom(vals) && inPlace <= Math.max(3, Math.floor(this.tileCount * 0.3))) {
                return vals;
            }
        }
        return last;
    }

    private neighborsIn(vals: number[], index: number): number[] {
        const cols = this.level.cols;
        const rows = this.level.rows;
        const col = index % cols;
        const row = Math.floor(index / cols);
        const out: number[] = [];
        const candidates = [
            row > 0 ? index - cols : -1,
            row < rows - 1 ? index + cols : -1,
            col > 0 ? index - 1 : -1,
            col < cols - 1 ? index + 1 : -1,
        ];
        for (let i = 0; i < candidates.length; i++) {
            const n = candidates[i];
            if (n >= 0 && vals[n] >= 0) out.push(n);
        }
        return out;
    }

    private solvedFrom(vals: number[]): boolean {
        for (let v = 1; v <= this.tileCount; v++) {
            if (vals[this.cells[v - 1]] !== v) return false;
        }
        return vals[this.cells[this.cells.length - 1]] === 0;
    }

    private solutionIndex(value: number): number {
        return this.cells[value - 1];
    }

    private paintLook(value: number, placed: boolean): void {
        const entry = this.tiles.get(value);
        if (!entry) return;
        const g = entry.art.getComponent(Graphics);
        if (!g) return;
        g.clear();
        paintTile(g, this.tilePx, value, placed, this.tileCount);
    }

    private pressTile(value: number, down: boolean): void {
        const entry = this.tiles.get(value);
        if (!entry) return;
        Tween.stopAllByTarget(entry.art);
        if (down) {
            tween(entry.art).to(0.07, { scale: new Vec3(0.94, 0.94, 1) }).start();
        } else {
            tween(entry.art).to(0.1, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        }
    }

    private handleTileTap(value: number): void {
        if (this.locked || this.won) return;
        const from = this.values.indexOf(value);
        if (from < 0) return;
        const gap = this.emptyIndex;
        const cols = this.level.cols;
        const sameRow = Math.floor(from / cols) === Math.floor(gap / cols);
        const sameCol = from % cols === gap % cols;
        if (from === gap || (!sameRow && !sameCol)) {
            this.nudge(value);
            Sound.play('nope');
            return;
        }
        const delta = from - gap;
        const unit = sameRow ? 1 : cols;
        const dir = delta > 0 ? 1 : -1;
        const count = Math.abs(delta) / unit;
        for (let k = 1; k <= count; k++) {
            if (this.values[gap + dir * unit * k] < 0) {
                this.nudge(value);
                Sound.play('nope');
                return;
            }
        }
        this.slideLine(from, gap);
    }

    private handleSwipe(dx: number, dy: number): void {
        const gap = this.emptyIndex;
        const cols = this.level.cols;
        const rows = this.level.rows;
        const col = gap % cols;
        const row = Math.floor(gap / cols);
        let from = -1;
        if (Math.abs(dx) > Math.abs(dy)) {
            if (dx > 0 && col > 0) from = gap - 1;
            else if (dx < 0 && col < cols - 1) from = gap + 1;
        } else if (dy > 0 && row < rows - 1) {
            from = gap + cols;
        } else if (dy < 0 && row > 0) {
            from = gap - cols;
        }
        if (from < 0 || this.values[from] <= 0) {
            Sound.play('nope');
            return;
        }
        this.slideLine(from, gap);
    }

    private slideLine(from: number, gap: number): void {
        const delta = from - gap;
        const sameRow = Math.floor(from / this.level.cols) === Math.floor(gap / this.level.cols);
        const unit = sameRow ? 1 : this.level.cols;
        const count = Math.abs(delta) / unit;
        const dir = delta > 0 ? 1 : -1;
        const snapshot = this.values.slice();
        const moved: Array<{ value: number; from: number; to: number }> = [];

        for (let k = 1; k <= count; k++) {
            const index = gap + dir * unit * k;
            const value = snapshot[index];
            const target = gap + dir * unit * (k - 1);
            moved.push({ value, from: index, to: target });
            this.values[target] = value;
        }
        this.values[from] = 0;
        this.emptyIndex = from;
        this.moves += count;
        this.locked = true;
        if (!this.started) {
            this.started = true;
            this.running = true;
        }
        this.refreshMoves();
        Sound.play('slide');

        let total = 0;
        for (let k = 0; k < moved.length; k++) {
            const m = moved[k];
            const entry = this.tiles.get(m.value)!;
            const delay = k * 0.05;
            total = Math.max(total, delay + 0.14);
            Tween.stopAllByTarget(entry.root);
            tween(entry.root)
                .delay(delay)
                .to(0.14, { position: this.cellPosition(m.to) }, { easing: 'quadOut' })
                .start();
        }

        this.scheduleOnce(() => {
            for (let k = 0; k < moved.length; k++) {
                const m = moved[k];
                const nowPlaced = m.to === this.solutionIndex(m.value);
                const wasPlaced = m.from === this.solutionIndex(m.value);
                this.paintLook(m.value, nowPlaced);
                if (nowPlaced && !wasPlaced) {
                    this.sparkAt(m.to, m.value);
                    Sound.play('place');
                }
            }
            this.locked = false;
            if (this.solvedFrom(this.values)) this.onWin();
        }, total + 0.03);
    }

    private nudge(value: number): void {
        const entry = this.tiles.get(value);
        if (!entry) return;
        Tween.stopAllByTarget(entry.art);
        tween(entry.art)
            .to(0.05, { position: new Vec3(6, 0, 0) })
            .to(0.09, { position: new Vec3(-5, 0, 0) })
            .to(0.06, { position: new Vec3(0, 0, 0) })
            .start();
    }

    private sparkAt(index: number, value: number): void {
        const p = this.cellPosition(index);
        this.sparkAtPoint(p.x, p.y, value, this.cellPx * 0.38);
    }

    private sparkAtPoint(x: number, y: number, value: number, radius: number): void {
        if (!this.board) return;
        const size = Math.round(radius * 2.6);
        const glow = makeNode(this.board, 'Flash', x, y, size, size);
        const g = glow.addComponent(Graphics);
        const hue = tileHue(value, this.tileCount);
        g.strokeColor = hsl(hue, 95, 72, 200);
        g.lineWidth = 3;
        g.circle(0, 0, Math.round(radius));
        g.stroke();
        g.fillColor = hsl(hue, 100, 80, 150);
        g.circle(0, 0, 6);
        g.fill();
        const op = opacityOf(glow, 210);
        glow.setScale(0.55, 0.55, 1);
        tween(glow).to(0.34, { scale: new Vec3(1.35, 1.35, 1) }, { easing: 'quadOut' }).start();
        tween(op).delay(0.06).to(0.26, { opacity: 0 }).start();
        this.scheduleOnce(() => {
            if (glow.isValid) glow.destroy();
        }, 0.4);
    }

    private refreshMoves(): void {
        if (this.movesValue) setText(this.movesValue, String(this.moves));
    }

    private refreshTime(): void {
        if (!this.timeValue) return;
        setText(this.timeValue, formatTime(this.elapsed));
    }

    private refreshBest(): void {
        if (!this.bestValue) return;
        const record = levelRecord(this.level.id);
        setText(this.bestValue, record ? formatTime(record.time) : '--:--');
    }

    private refreshSoundIcon(): void {
        if (!this.soundIconNode) return;
        const g = this.soundIconNode.getComponent(Graphics);
        if (!g) return;
        g.clear();
        const color = rgba(0xF2ECFF);
        g.strokeColor = color;
        g.fillColor = color;
        g.moveTo(-10, -4.5);
        g.lineTo(-4.5, -4.5);
        g.lineTo(2, -10.5);
        g.lineTo(2, 10.5);
        g.lineTo(-4.5, 4.5);
        g.lineTo(-10, 4.5);
        g.close();
        g.fill();
        if (Sound.muted) {
            g.lineWidth = 3.2;
            g.moveTo(5.5, -5);
            g.lineTo(12.5, 5);
            g.moveTo(12.5, -5);
            g.lineTo(5.5, 5);
            g.stroke();
        } else {
            g.lineWidth = 2.6;
            g.arc(2, 0, 5.5, -0.75, 0.75, false);
            g.stroke();
            g.arc(2, 0, 9.5, -0.75, 0.75, false);
            g.stroke();
        }
    }

    update(dt: number): void {
        if (!this.built || this.won || !this.running) return;
        this.elapsed += dt * 1000;
        const sec = Math.floor(this.elapsed / 1000);
        if (sec !== this.lastShownSecond) {
            this.lastShownSecond = sec;
            this.refreshTime();
        }
    }

    private restart(): void {
        if (this.locked && !this.won) return;
        Sound.playMusic('game');
        Sound.play('shuffle');
        if (this.winLayer) this.closeWinLayer();
        this.won = false;
        this.locked = true;
        this.moves = 0;
        this.elapsed = 0;
        this.started = false;
        this.running = false;
        this.lastShownSecond = -1;
        this.refreshMoves();
        this.refreshTime();

        if (this.klotski) {
            this.restartKlotski();
            return;
        }

        for (const [, entry] of this.tiles) {
            Tween.stopAllByTarget(entry.art);
            tween(entry.art).to(0.14, { scale: new Vec3(0.3, 0.3, 1) }).start();
            Tween.stopAllByTarget(entry.glow);
            tween(entry.glow).to(0.14, { opacity: 90 }).start();
        }

        this.scheduleOnce(() => {
            this.values = this.makeShuffled();
            this.emptyIndex = this.values.indexOf(0);
            for (let v = 1; v <= this.tileCount; v++) {
                const entry = this.tiles.get(v)!;
                const index = this.values.indexOf(v);
                entry.root.setPosition(this.cellPosition(index));
                entry.art.setScale(0.4, 0.4, 1);
                entry.glow.opacity = 90;
                this.paintLook(v, index === this.solutionIndex(v));
                tween(entry.art).delay((v - 1) * 0.012).to(0.3, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
                tween(entry.glow).delay((v - 1) * 0.012).to(0.22, { opacity: 255 }).start();
            }
            this.scheduleOnce(() => { this.locked = false; }, 0.46);
        }, 0.17);
    }

    private onWin(): void {
        this.won = true;
        this.running = false;
        this.locked = true;
        this.refreshTime();
        Sound.playMusic('victory');
        Sound.play('win');

        const timeMs = Math.round(this.elapsed);
        const stars = this.moves <= this.level.stars3 ? 3 : (this.moves <= this.level.stars2 ? 2 : 1);
        const result = completeLevel(this.level.id, stars, timeMs, this.moves, LEVELS.length);
        this.refreshBest();

        if (this.klotski) {
            this.blocks.forEach((p) => {
                const delay = (p.x + p.y) * 0.045 + 0.05;
                Tween.stopAllByTarget(p.art);
                tween(p.art)
                    .delay(delay)
                    .to(0.12, { scale: new Vec3(1.1, 1.1, 1) }, { easing: 'quadOut' })
                    .to(0.2, { scale: new Vec3(1, 1, 1) }, { easing: 'quadInOut' })
                    .start();
            });
        } else {
            this.tiles.forEach((entry, value) => {
                const index = this.values.indexOf(value);
                const row = Math.floor(index / this.level.cols);
                const col = index % this.level.cols;
                const delay = (row + col) * 0.045 + 0.05;
                Tween.stopAllByTarget(entry.art);
                tween(entry.art)
                    .delay(delay)
                    .to(0.12, { scale: new Vec3(1.14, 1.14, 1) }, { easing: 'quadOut' })
                    .to(0.2, { scale: new Vec3(1, 1, 1) }, { easing: 'quadInOut' })
                    .start();
            });
        }

        this.scheduleOnce(() => {
            this.showWinLayer(timeMs, stars, result.isBest);
        }, 0.5);
    }

    private showWinLayer(timeMs: number, stars: number, isBest: boolean): void {
        if (this.winLayer) return;
        const finalLevel = this.level.id >= LEVELS.length;
        const layer = makeNode(this.node, 'WinLayer', 0, 0, FW, FH);
        this.winLayer = layer;
        const op = opacityOf(layer, 0);

        const dimNode = makeNode(layer, 'Dim', 0, 0, FW, FH);
        const dim = dimNode.addComponent(Graphics);
        dim.fillColor = rgba(0x02010A, 215);
        dim.rect(-1200, -1800, 2400, 3600);
        dim.fill();
        dimNode.addComponent(BlockInputEvents);

        glowNode(layer, 0, 30, 420, 0x7A4DFF, 1.3);
        glowNode(layer, 0, -40, 300, 0xFF6B9D, 0.7);
        this.confetti(layer);

        const card = makeNode(layer, 'Card', 0, 18, 640, 660);
        const cg = card.addComponent(Graphics);
        cg.fillColor = rgba(0x010006, 80);
        cg.roundRect(-314, -336, 640, 660, 46);
        cg.fill();
        cg.strokeColor = rgba(0xFFFFFF, 45);
        cg.lineWidth = 2;
        cg.roundRect(-320, -330, 640, 660, 46);
        cg.stroke();
        cg.fillColor = rgba(0x180D30, 250);
        cg.roundRect(-320, -330, 640, 660, 46);
        cg.fill();
        cg.fillColor = rgba(0xFFFFFF, 10);
        cg.roundRect(-314, 12, 628, 310, 40);
        cg.fill();
        cg.strokeColor = rgba(0xFFFFFF, 38);
        cg.lineWidth = 1.5;
        cg.roundRect(-318, -328, 636, 656, 45);
        cg.stroke();

        addSparkle(card, -252, 282, 22, 0xFFE5A0, 220);
        addSparkle(card, 262, 228, 16, 0xFFFFFF, 170);
        addSparkle(card, 228, 288, 12, 0xFFD36A, 200);

        addText(card, finalLevel ? '全部完成！' : `第 ${this.level.id} 关完成`, 0, 258, finalLevel ? 56 : 52, 0xFFF7EC, { bold: true, width: 600, shadow: true });
        addText(card, finalLevel ? `所有 ${LEVELS.length} 张地图全部通关！` : '数字全部归位，继续前进吧', 0, 96, 23, 0xB7A9D9, { width: 520 }, 235);

        for (let i = 0; i < 3; i++) {
            const star = addStar(card, -76 + i * 76, 160, 56, i < stars, C.gold, i < stars ? 255 : 120);
            if (i < stars) {
                star.setScale(0.3, 0.3, 1);
                this.scheduleOnce(() => {
                    if (this.won && this.winLayer === layer && !this.finished) Sound.play('star');
                }, 0.12 + i * 0.1);
                tween(star).delay(0.12 + i * 0.1).to(0.4, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
            }
        }

        const pills: Array<[string, string, number, number]> = [
            ['用时', formatTime(timeMs), -132, 0xD8CCF5],
            ['步数', String(this.moves), 132, 0xFFFFFF],
        ];
        for (let i = 0; i < pills.length; i++) {
            const [name, value, x, tint] = pills[i];
            const pill = addGlass(card, x, 8, 250, 102, 28, 9, 26);
            addText(pill, name, 0, 27, 19, 0x9E92C4, { width: 180, spacing: 2 }, 235);
            addText(pill, value, 0, -14, 36, tint, { bold: true, width: 220 });
        }

        if (isBest) {
            this.scheduleOnce(() => {
                if (this.won && this.winLayer === layer && !this.finished) Sound.play('record');
            }, 0.65);
            const ribbon = makeNode(card, 'Ribbon', 200, 292, 184, 54);
            const rg = ribbon.addComponent(Graphics);
            rg.fillColor = rgba(C.gold, 255);
            rg.roundRect(-92, -27, 184, 54, 27);
            rg.fill();
            rg.strokeColor = rgba(0xFFF3CE, 180);
            rg.lineWidth = 2;
            rg.roundRect(-90, -25, 180, 50, 25);
            rg.stroke();
            addText(ribbon, '新纪录', 0, 1, 23, 0x4A2600, { bold: true, width: 160 });
            ribbon.angle = -9;
        }

        if (finalLevel) {
            addButton(card, 0, -100, 500, 100, '再玩一次', 'primary', () => this.restart(), { fontSize: 34, icon: 'refresh', textOffsetX: 22 });
            addButton(card, 0, -214, 460, 82, '返回关卡', 'ghost', () => this.leave(), { fontSize: 28 });
        } else {
            addButton(card, 0, -100, 500, 100, '下一关', 'primary', () => {
                this.callbacks.onNext(this.level.id + 1);
            }, { fontSize: 34, icon: 'play', textOffsetX: 22 });
            addButton(card, -118, -214, 220, 82, '再玩一次', 'ghost', () => this.restart(), { fontSize: 26 });
            addButton(card, 118, -214, 220, 82, '返回关卡', 'ghost', () => this.leave(), { fontSize: 26 });
        }

        tween(op).to(0.22, { opacity: 255 }).start();
        card.setScale(0.82, 0.82, 1);
        tween(card).delay(0.1).to(0.44, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }

    private confetti(layer: Node): void {
        const palette = [0xFF5F8D, 0xFFB45C, 0xFFE66D, 0x5CF2C9, 0x7AA7FF, 0xB77CFF, 0xFF8A63];
        for (let i = 0; i < 42; i++) {
            const size = 9 + Math.random() * 15;
            const n = makeNode(layer, 'Confetti', Math.random() * FW - FW / 2, FH / 2 + 60, size, size);
            const g = n.addComponent(Graphics);
            const color = rgba(palette[i % palette.length], 255);
            g.fillColor = color;
            if (i % 3 === 0) {
                g.circle(0, 0, size / 2);
                g.fill();
            } else if (i % 3 === 1) {
                g.roundRect(-size / 2, -size * 0.28, size, size * 0.56, size * 0.16);
                g.fill();
            } else {
                g.moveTo(0, size * 0.55);
                g.lineTo(size * 0.3, 0);
                g.lineTo(0, -size * 0.55);
                g.lineTo(-size * 0.3, 0);
                g.close();
                g.fill();
            }
            n.angle = Math.random() * 360;
            const drift = (Math.random() - 0.5) * 220;
            const x = n.position.x;
            const delay = 0.2 + Math.random() * 0.7;
            const dur = 1.6 + Math.random() * 1.6;
            const spin = 360 + Math.random() * 720;
            tween(n)
                .delay(delay)
                .to(dur, { position: new Vec3(x + drift, -FH / 2 - 160, 0), angle: n.angle + spin }, { easing: 'quadIn' })
                .call(() => { if (n.isValid) n.destroy(); })
                .start();
        }
    }

    private closeWinLayer(): void {
        const layer = this.winLayer;
        if (!layer) return;
        this.winLayer = null;
        const op = layer.getComponent(UIOpacity);
        if (op) tween(op).to(0.16, { opacity: 0 }).start();
        this.scheduleOnce(() => {
            if (layer.isValid) {
                killTweens(layer);
                layer.destroy();
            }
        }, 0.2);
    }

    private leave(): void {
        if (this.finished) return;
        this.finished = true;
        Sound.play('back');
        this.running = false;
        this.callbacks.onExit();
    }

    onEnable(): void {
        game.on(Game.EVENT_HIDE, this.onAppHide, this);
        game.on(Game.EVENT_SHOW, this.onAppShow, this);
    }

    onDisable(): void {
        game.off(Game.EVENT_HIDE, this.onAppHide, this);
        game.off(Game.EVENT_SHOW, this.onAppShow, this);
    }

    private onAppHide(): void {
        if (this.running && !this.won) {
            this.wasRunning = true;
            this.running = false;
        }
    }

    private onAppShow(): void {
        if (this.wasRunning && !this.won && !this.winLayer) {
            this.wasRunning = false;
            this.running = true;
        }
    }

    onDestroy(): void {
        game.off(Game.EVENT_HIDE, this.onAppHide, this);
        game.off(Game.EVENT_SHOW, this.onAppShow, this);
    }
}
