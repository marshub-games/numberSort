import {
    _decorator, BlockInputEvents, Component, EventTouch, Game, Graphics, Label, Node, Tween,
    UIOpacity, UITransform, Vec2, Vec3, game, tween,
} from 'cc';
import { Sound } from './Sfx';
import { AdResult, showRewardedVideo } from './TikTokAds';
import { TutorialLayer } from './TutorialLayer';
import { findKlotskiHint, MoveHint, TileHintRoute } from './Hints';
import { completeLevel, levelRecord, saveMuted, saveTutorialSeen, revisit } from './Store';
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
    private cancelBoardGesture = () => {};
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
    private winLayer: Node | null = null;
    private tileHintRoute = new TileHintRoute();
    private hintText: Label | null = null;
    private hintMarker: Node | null = null;
    private adLayer: Node | null = null;
    private adResult: AdResult | null = null;
    private cancelAd?: () => void;
    private adWasRunning = false;
    private adReward: 'hint' | 'swap' = 'hint';
    private appHidden = false;
    private hintSearch: Generator<void, MoveHint | null, void> | null = null;
    private pendingHint: MoveHint | null = null;
    private swapMode = false;
    private swapAvailable = false;
    private swapLabel: Label | null = null;
    private unsubscribeSwaps?: () => void;
    private swapSelectedValue = 0;
    private swapMarker: Node | null = null;
    private footer: Node | null = null;
    private tutorial: TutorialLayer | null = null;
    private tutorialStep = 0;
    private tutorialHint: MoveHint | null = null;
    private tutorialSearch: Generator<void, MoveHint | null, void> | null = null;

    build(level: LevelConfig, callbacks: GameCallbacks, tutorial = false): void {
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
        if (tutorial) {
            this.footer!.active = false;
            const node = makeNode(this.node, 'Tutorial', 0, 0, FW, FH);
            this.tutorial = node.addComponent(TutorialLayer);
            this.scheduleOnce(() => {
                if (!this.finished && this.tutorial) this.showTutorialStep();
            }, 0.51);
        }
    }

    private showTutorialStep(): void {
        if (!this.tutorial) return;
        this.clearHint();
        this.tutorialHint = null;
        const finish = () => this.finishTutorial();
        if (this.klotski) {
            if (this.tutorialStep === 0) {
                this.tutorial.show('Klotski: Move the Blocks', 'Guide block 1 through the exit on the right.\nFinding a block to move…', finish);
                this.tutorialSearch = findKlotskiHint(this.level, Array.from(this.blocks.values()));
            } else {
                this.tutorial.show('Klotski: Clear a Path for Block 1', 'Drag a block as far as space allows.\nSlide block 1 out through the exit on the right.\nWatch a full ad for a hint.', finish, finish);
            }
            return;
        }
        if (this.tutorialStep >= 2) {
            this.tutorial.show('Tutorial · 3 / 3 · Goal and Tools', 'Sort the tiles in order. Leave the last space empty.\nWatch a full ad for a hint or a swap.\nSwap any two tiles, except in Klotski.', finish, finish);
            return;
        }
        const candidates = this.cells.filter((index) => this.values[index] > 0 && this.tileLine(index).length > 0);
        // Prefer an edge for the tap, so the next lesson can demonstrate moving a whole line.
        const from = this.tutorialStep === 0
            ? candidates.filter((index) => this.tileLine(index).length === 1)
                .sort((a, b) => this.distanceToEdge(a) - this.distanceToEdge(b))[0]
            : candidates.sort((a, b) => this.tileLine(b).length - this.tileLine(a).length)[0];
        if (from === undefined) { this.finishTutorial(); return; }
        this.tutorialHint = {
            value: this.values[from],
            dx: Math.sign(this.emptyIndex % this.level.cols - from % this.level.cols),
            dy: Math.sign(Math.floor(this.emptyIndex / this.level.cols) - Math.floor(from / this.level.cols)),
        };
        this.showMoveHint(this.tutorialHint);
        const direction = this.tutorialDirection(this.tutorialHint);
        const count = this.tileLine(from).length;
        this.tutorial.show(`Tutorial · ${this.tutorialStep + 1} / 3`, this.tutorialStep === 0
            ? `Tap tile ${this.values[from]} to slide it into the empty space.\nTiles move along a row or column.\nWalls block the way.`
            : `Drag tile ${this.values[from]} ${direction}.\n${count > 1 ? `All ${count} tiles in this line will slide together.` : 'It slides into the empty space.\nYou can also slide several tiles in a line at once.'}`, finish);
    }

    private distanceToEdge(index: number): number {
        const x = index % this.level.cols;
        const y = Math.floor(index / this.level.cols);
        return Math.min(x, y, this.level.cols - 1 - x, this.level.rows - 1 - y);
    }

    private tutorialDirection(hint: MoveHint): string {
        return hint.dx > 0 ? 'right' : hint.dx < 0 ? 'left' : hint.dy > 0 ? 'down' : 'up';
    }

    private advanceTutorial(): boolean {
        if (!this.tutorial) return false;
        this.tutorialStep++;
        this.showTutorialStep();
        return true;
    }

    private finishTutorial(): void {
        if (!this.tutorial || this.finished) return;
        this.cancelBoardGesture();
        this.tutorial.node.active = false;
        this.tutorial.node.destroy();
        this.tutorial = null;
        this.tutorialSearch = null;
        this.tutorialHint = null;
        this.clearHint();
        this.footer!.active = true;
        saveTutorialSeen(this.klotski);
        if (!this.locked && (this.klotski ? this.isKlotskiSolved() : this.solvedFrom(this.values))) this.onWin();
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
        addText(this.node, `Level ${this.level.id}`, 0, 596, 38, 0xF2ECFF, { bold: true, width: 480, spacing: 2, shadow: true });
        addText(this.node, `${this.level.name} · ${this.level.cols} × ${this.level.rows} · ${this.tileCount} ${this.klotski ? 'blocks' : 'tiles'}`, 0, 554, 16, 0x877BB0, { width: 460, spacing: 1 }, 235);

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
        const titles = ['Moves', 'Time', 'Best'];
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
        if (this.klotski) this.buildKlotskiExit(board);

        const catcher = makeNode(board, 'Touch', 0, 0, this.boardW, this.boardH);
        let touchId: number | undefined;
        let held = 0;
        let from = -1;
        let dragging = false;
        let line: number[] = [];
        let dragAxis: 'x' | 'y' | null = null;
        let blockCol = 0;
        let blockRow = 0;
        let blockSteps = 0;
        const startThreshold = this.klotski ? 6 : 10;
        const dropThreshold = this.klotski ? 14 : 30;
        const boardTransform = board.getComponent(UITransform)!;
        const start = new Vec2();
        const press = (down: boolean) => {
            if (held <= 0) return;
            if (this.klotski) this.pressBlock(held, down);
            else this.pressTile(held, down);
        };
        const preview = (dx: number, dy: number) => {
            const horizontal = Math.abs(dx) > Math.abs(dy);
            const col = horizontal ? Math.sign(dx) : 0;
            const row = horizontal ? 0 : -Math.sign(dy);
            if (this.tutorial && (!this.tutorialHint || (!this.klotski && this.tutorialStep === 0)
                || col !== this.tutorialHint.dx || row !== this.tutorialHint.dy)) {
                if (this.klotski) {
                    const block = this.blocks.get(held);
                    if (block) block.root.setPosition(this.blockCenter(block));
                } else {
                    for (const index of line) this.tiles.get(this.values[index])!.root.setPosition(this.cellPosition(index));
                }
                return false;
            }
            const travel = Math.min(this.step, Math.max(Math.abs(dx), Math.abs(dy)));
            if (!this.klotski) {
                if (!line.length) return false;
                const first = this.cellPosition(from);
                const gap = this.cellPosition(this.emptyIndex);
                const allowed = col === Math.sign(gap.x - first.x) && -row === Math.sign(gap.y - first.y);
                const distance = allowed ? travel : 0;
                for (const index of line) {
                    const origin = this.cellPosition(index);
                    this.tiles.get(this.values[index])!.root.setPosition(
                        origin.x + col * distance, origin.y - row * distance, origin.z,
                    );
                }
                return allowed;
            }
            const block = this.blocks.get(held);
            if (!block) return false;
            if (!dragAxis && Math.max(Math.abs(dx), Math.abs(dy)) >= startThreshold) {
                if (this.canMoveBlock(block, col, row)) {
                    dragAxis = horizontal ? 'x' : 'y';
                } else {
                    const secondary = horizontal ? dy : dx;
                    const primary = horizontal ? dx : dy;
                    const alternateCol = horizontal ? 0 : Math.sign(dx);
                    const alternateRow = horizontal ? -Math.sign(dy) : 0;
                    if (Math.abs(secondary) >= startThreshold && Math.abs(secondary) >= Math.abs(primary) * 0.5
                        && this.canMoveBlock(block, alternateCol, alternateRow)) {
                        dragAxis = horizontal ? 'y' : 'x';
                    }
                }
            }
            blockCol = dragAxis === 'x' ? Math.sign(dx) : 0;
            blockRow = dragAxis === 'y' ? -Math.sign(dy) : 0;
            const maxSteps = this.blockTravelLimit(block, blockCol, blockRow);
            const allowed = maxSteps > 0;
            const origin = this.blockCenter(block);
            const distance = Math.min(maxSteps * this.step, Math.abs(dragAxis === 'x' ? dx : dy));
            blockSteps = allowed ? Math.min(maxSteps, Math.max(1, Math.round(distance / this.step))) : 0;
            block.root.setPosition(origin.x + blockCol * distance, origin.y - blockRow * distance, origin.z);
            return allowed;
        };
        this.cancelBoardGesture = () => {
            if (dragging && held > 0) preview(0, 0);
            press(false);
            touchId = undefined;
            held = 0;
            dragging = false;
            dragAxis = null;
            blockCol = 0;
            blockRow = 0;
            blockSteps = 0;
        };
        catcher.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
            if (touchId !== undefined || !this.built || this.locked || this.won) return;
            touchId = e.getID();
            const loc = e.getUILocation();
            const local = boardTransform.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0));
            start.set(local.x, local.y);
            from = this.cellAt(loc.x, loc.y, this.klotski);
            held = from < 0 ? 0 : (this.klotski ? this.occupancy[from] : this.values[from]);
            if (this.tutorial && held !== this.tutorialHint?.value) {
                touchId = undefined;
                held = 0;
                return;
            }
            line = !this.klotski && held > 0 ? this.tileLine(from) : [];
            if (held > 0) Sound.play('pickup');
            press(true);
        });
        catcher.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
            if (touchId !== e.getID() || held <= 0) return;
            if (this.swapMode) return;
            if (this.locked || this.won || this.finished) {
                this.cancelBoardGesture();
                return;
            }
            const loc = e.getUILocation();
            const local = boardTransform.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0));
            const dx = local.x - start.x;
            const dy = local.y - start.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) >= startThreshold) dragging = true;
            if (dragging) preview(dx, dy);
        });
        const finishTouch = (e: EventTouch, cancelled = false) => {
            if (touchId !== e.getID()) return;
            const loc = e.getUILocation();
            const local = boardTransform.convertToNodeSpaceAR(new Vec3(loc.x, loc.y, 0));
            const dx = local.x - start.x;
            const dy = local.y - start.y;
            const distance = Math.max(Math.abs(dx), Math.abs(dy));
            const id = held;
            if (this.swapMode) {
                this.cancelBoardGesture();
                if (!cancelled && distance < startThreshold) this.selectSwapTile(id);
                return;
            }
            const wasDragged = dragging || distance >= startThreshold;
            const allowed = id > 0 && wasDragged && preview(dx, dy);
            const dropDistance = this.klotski ? Math.abs(dragAxis === 'x' ? dx : dy) : distance;
            // Cocos dispatches TOUCH_CANCEL when the finger is released outside the board.
            const enoughDistance = cancelled && this.klotski ? dropDistance > 0 : dropDistance >= dropThreshold;
            const commit = allowed && enoughDistance && !this.locked && !this.won && !this.finished;
            const moveCol = blockCol;
            const moveRow = blockRow;
            const moveSteps = blockSteps;
            dragging = wasDragged;
            if (commit) dragging = false;
            this.cancelBoardGesture();
            if (this.locked || this.won || this.finished) return;
            if (id <= 0) {
                if (!cancelled && !this.klotski && distance >= 52) this.handleSwipe(dx, dy);
            } else if (commit && this.klotski) {
                this.moveBlock(this.blocks.get(id)!, moveCol, moveRow, moveSteps);
            } else if (commit) {
                this.slideLine(from, this.emptyIndex, true);
            } else if (!cancelled && !wasDragged) {
                if (this.tutorial && (this.klotski || this.tutorialStep !== 0)) return;
                if (this.klotski) this.tapBlock(id);
                else this.handleTileTap(id);
            }
        };
        catcher.on(Node.EventType.TOUCH_END, finishTouch);
        catcher.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => {
            if (touchId !== e.getID()) return;
            if (this.klotski) finishTouch(e, true);
            else this.cancelBoardGesture();
        });
    }

    private buildKlotskiExit(board: Node): void {
        const goal = levelPieces(this.level).find((p) => p.id === 1)!;
        const y = ((this.level.rows - goal.h) / 2 - this.level.exitRow!) * this.step;
        const height = goal.h * this.step - this.gapPx;
        const exit = makeNode(board, 'Exit', this.boardW / 2 - 5, y, 34, height);
        const g = exit.addComponent(Graphics);
        g.fillColor = rgba(0x0A051D, 255);
        g.rect(-24, -height / 2, 40, height);
        g.fill();
        g.strokeColor = rgba(C.gold, 255);
        g.lineWidth = 4;
        g.moveTo(-24, height / 2);
        g.lineTo(14, height / 2);
        g.moveTo(-24, -height / 2);
        g.lineTo(14, -height / 2);
        g.stroke();
        addText(exit, 'E\nX\nI\nT\n→', 2, 0, 14, C.gold, { bold: true, width: 30, height: 90, lineHeight: 17 });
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
        const footer = makeNode(this.node, 'Footer', 0, 0, FW, FH);
        this.footer = footer;
        const buttonWidth = this.klotski ? 290 : 204;
        const buttonX = this.klotski ? 160 : 220;
        addButton(footer, -buttonX, -390, buttonWidth, 92, this.klotski ? 'Restart' : 'Shuffle', 'ghost', () => this.restart(), { fontSize: 25 });
        if (!this.klotski) {
            const button = addButton(footer, 0, -390, buttonWidth, 92, '', 'ghost', () => this.toggleSwap(), { fontSize: 19 });
            this.swapLabel = button.getComponentInChildren(Label);
            this.refreshSwaps();
        }
        addButton(footer, buttonX, -390, buttonWidth, 92, 'Hint · Watch Ad', 'primary', () => this.showRewardAd(), { fontSize: this.klotski ? 23 : 19 });
        addText(
            footer,
            this.klotski ? 'Slide block 1 through the exit on the right' : 'Tap or drag toward the gap to slide tiles in a line',
            0, -470, 21, 0x8C80B4, { width: 660 }, 240,
        );
        addText(footer, `3 stars: ${this.level.stars3} moves or fewer`, 0, -512, 21, C.gold, { width: 600 }, 255);
        addText(footer, `2 stars: ${this.level.stars2} moves or fewer · 1 star: Finish the level`, 0, -546, 17, 0xB7A9D9, { width: 600 }, 235);
        this.hintText = addText(footer, '', 0, -588, 21, C.gold, { width: 660, bold: true });
    }

    private refreshSwaps(): void {
        if (!this.swapLabel) return;
        const count = revisit.swaps + Number(this.swapAvailable);
        setText(this.swapLabel, count ? `Swap · ${count} left` : 'Swap · Watch Ad');
    }

    private toggleSwap(): void {
        if (this.tutorial || this.klotski || !this.built || this.locked || this.won || this.finished) return;
        this.cancelBoardGesture();
        if (this.swapMode) {
            this.cancelSwap();
            return;
        }
        if (!this.swapAvailable && !revisit.swaps) {
            this.showRewardAd('swap');
            return;
        }
        this.clearHint();
        this.swapMode = true;
        Sound.play('tap');
        if (this.hintText) setText(this.hintText, 'Pick two tiles to swap. Tap Swap again to cancel.');
    }

    private cancelSwap(): void {
        if (!this.swapMode) return;
        this.swapMode = false;
        this.swapSelectedValue = 0;
        if (this.swapMarker) this.swapMarker.destroy();
        this.swapMarker = null;
        if (this.hintText) setText(this.hintText, '');
    }

    private selectSwapTile(value: number): void {
        if (!this.swapMode || this.klotski || this.locked || this.won || this.finished || !this.tiles.has(value)) return;
        if (this.swapSelectedValue > 0 && this.swapSelectedValue !== value) {
            this.swapTiles(this.swapSelectedValue, value);
            return;
        }
        if (this.swapMarker) this.swapMarker.destroy();
        this.swapMarker = null;
        this.swapSelectedValue = this.swapSelectedValue === value ? 0 : value;
        if (this.swapSelectedValue > 0 && this.board) {
            this.swapMarker = makeNode(this.board, 'SwapSelection', 0, 0, this.boardW, this.boardH);
            this.drawHintMarker(this.swapMarker, value, '');
        }
        if (this.hintText) setText(this.hintText, this.swapSelectedValue > 0
            ? `Tile ${value} selected. Pick another tile.`
            : 'Pick two tiles to swap. Tap Swap again to cancel.');
    }

    private swapTiles(first: number, second: number): void {
        if (!this.swapMode || this.klotski || this.locked || this.won || this.finished || first === second || first <= 0 || second <= 0) return;
        const firstIndex = this.values.indexOf(first);
        const secondIndex = this.values.indexOf(second);
        if (firstIndex < 0 || secondIndex < 0) return;
        if (!this.swapAvailable && !revisit.spendSwap()) {
            this.cancelSwap();
            if (this.hintText) setText(this.hintText, 'Could not save your swap. Try again.');
            return;
        }
        this.swapAvailable = false;
        this.refreshSwaps();
        this.cancelSwap();
        this.clearHint();
        this.values[firstIndex] = second;
        this.values[secondIndex] = first;
        this.tileHintRoute.advance(this.values);
        this.moves++;
        this.locked = true;
        if (!this.started) {
            this.started = true;
            this.running = true;
        }
        this.refreshMoves();
        Sound.play('slide');
        for (const [value, index] of [[first, secondIndex], [second, firstIndex]]) {
            const tile = this.tiles.get(value)!;
            Tween.stopAllByTarget(tile.root);
            tween(tile.root).to(0.2, { position: this.cellPosition(index) }, { easing: 'quadInOut' }).start();
        }
        this.scheduleOnce(() => {
            if (this.finished) return;
            this.paintLook(first, secondIndex === this.solutionIndex(first));
            this.paintLook(second, firstIndex === this.solutionIndex(second));
            this.locked = false;
            if (this.solvedFrom(this.values)) this.onWin();
        }, 0.21);
    }

    private showRewardAd(reward: 'hint' | 'swap' = 'hint'): void {
        if (this.tutorial || !this.built || this.locked || this.won || this.finished || this.adLayer) return;
        if (reward === 'swap' && this.klotski) return;
        this.cancelSwap();
        this.cancelBoardGesture();
        this.adWasRunning = this.running;
        this.running = false;
        this.locked = true;
        this.adResult = null;
        this.adReward = reward;
        this.pendingHint = reward === 'hint' && !this.klotski ? this.tileHintRoute.next(this.level.cols) : null;
        this.hintSearch = reward === 'hint' && this.klotski ? findKlotskiHint(this.level, Array.from(this.blocks.values())) : null;
        const layer = makeNode(this.node, 'RewardAd', 0, 0, FW, FH);
        this.adLayer = layer;
        layer.addComponent(BlockInputEvents);
        const shade = layer.addComponent(Graphics);
        shade.fillColor = rgba(0x030109, 225);
        shade.rect(-FW / 2, -FH / 2, FW, FH);
        shade.fill();
        const status = addText(layer, 'Loading video ad…', 0, 36, 28, C.gold, { width: 540, bold: true });
        const cancel = addButton(layer, 0, -64, 260, 64, 'Cancel', 'ghost', () => this.closeRewardAd(false), { fontSize: 22 });
        this.cancelAd = showRewardedVideo(result => {
            this.adResult = result;
            cancel.active = false;
            if (result === 'completed' && this.hintSearch) setText(status, 'Finding a hint…');
        });
    }

    private closeRewardAd(reward: boolean): void {
        const layer = this.adLayer;
        if (!layer) return;
        const hint = this.pendingHint;
        this.adLayer = null;
        this.cancelAd?.();
        this.cancelAd = undefined;
        this.adResult = null;
        this.hintSearch = null;
        this.pendingHint = null;
        killTweens(layer);
        layer.destroy();
        this.locked = this.won || this.finished;
        this.running = this.adWasRunning && !this.appHidden && !this.locked;
        this.adWasRunning = false;
        if (reward && !this.locked) {
            if (this.adReward === 'swap') {
                this.swapAvailable = true;
                this.refreshSwaps();
                this.toggleSwap();
            } else if (hint) this.showMoveHint(hint);
            else if (this.hintText) setText(this.hintText, 'No hint available. Try again later.');
        }
    }

    private showMoveHint(hint: MoveHint): void {
        this.clearHint();
        if (!this.board) return;
        this.hintMarker = makeNode(this.board, 'MoveHint', 0, 0, this.boardW, this.boardH);
        if (hint.swapWith !== undefined) {
            this.drawHintMarker(this.hintMarker, hint.value, '↔');
            this.drawHintMarker(this.hintMarker, hint.swapWith, '↔');
            if (this.hintText) setText(this.hintText, `Use Swap to switch tiles ${hint.value} and ${hint.swapWith}.`);
            return;
        }
        const arrow = hint.dx > 0 ? '→' : hint.dx < 0 ? '←' : hint.dy > 0 ? '↓' : '↑';
        this.drawHintMarker(this.hintMarker, hint.value, arrow);
        const direction = hint.dx > 0 ? 'right' : hint.dx < 0 ? 'left' : hint.dy > 0 ? 'down' : 'up';
        const block = this.klotski ? this.blocks.get(hint.value) : null;
        const exiting = block?.id === 1 && hint.dx === 1 && block.x + block.w === this.level.cols && block.y === this.level.exitRow;
        if (this.hintText) setText(this.hintText, exiting ? 'Drag block 1 out to the right.' : `Move ${this.klotski ? 'block' : 'tile'} ${hint.value} one space ${direction}.`);
    }

    private drawHintMarker(parent: Node, value: number, arrow: string): void {
        const block = this.klotski ? this.blocks.get(value) : null;
        const entry = block || this.tiles.get(value);
        if (!entry) return;
        const width = block ? block.wPx : this.tilePx;
        const height = block ? block.hPx : this.tilePx;
        const position = entry.root.position;
        const marker = makeNode(parent, 'Highlight', position.x, position.y, width + 12, height + 12);
        const g = marker.addComponent(Graphics);
        g.strokeColor = rgba(C.gold, 255);
        g.lineWidth = 5;
        g.roundRect(-width / 2 - 5, -height / 2 - 5, width + 10, height + 10, 20);
        g.stroke();
        if (arrow) addText(marker, arrow, 0, height / 2 - 24, 32, C.gold, { width: 64, bold: true });
    }

    private clearHint(): void {
        if (this.hintMarker) {
            this.hintMarker.destroy();
            this.hintMarker = null;
        }
        if (this.hintText) setText(this.hintText, '');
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
        return new Vec3(
            (p.x + (p.w - this.level.cols) / 2) * this.step,
            ((this.level.rows - p.h) / 2 - p.y) * this.step,
            0,
        );
    }

    private paintBlockLook(p: KlotskiBlock): void {
        const g = p.art.getComponent(Graphics);
        if (!g) return;
        g.clear();
        paintBlock(g, p.wPx, p.hPx, p.id, false, this.blocks.size);
        if (p.id === 1) {
            g.strokeColor = rgba(C.gold, 255);
            g.lineWidth = 3;
            g.roundRect(-p.wPx / 2 + 2, -p.hPx / 2 + 2, p.wPx - 4, p.hPx - 4, Math.min(p.wPx, p.hPx) * 0.2);
            g.stroke();
        }
    }

    private writeBlockCells(p: KlotskiBlock): void {
        for (let r = p.y; r < p.y + p.h; r++) {
            for (let c = p.x; c < Math.min(p.x + p.w, this.level.cols); c++) {
                this.occupancy[r * this.level.cols + c] = p.id;
            }
        }
    }

    private clearBlockCells(p: KlotskiBlock): void {
        for (let r = p.y; r < p.y + p.h; r++) {
            for (let c = p.x; c < Math.min(p.x + p.w, this.level.cols); c++) {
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

    private canMoveBlock(p: KlotskiBlock, dx: number, dy: number, allowExit = true): boolean {
        const nx = p.x + dx;
        const ny = p.y + dy;
        if (nx < 0 || ny < 0 || ny + p.h > this.level.rows) return false;
        if (nx + p.w > this.level.cols) {
            if (!allowExit || p.id !== 1 || dy !== 0 || ny !== this.level.exitRow || nx > this.level.cols) return false;
        }
        for (let r = ny; r < ny + p.h; r++) {
            for (let c = nx; c < Math.min(nx + p.w, this.level.cols); c++) {
                const index = r * this.level.cols + c;
                if (this.level.blocked.indexOf(index) >= 0) return false;
                const v = this.occupancy[index];
                if (v !== 0 && v !== p.id) return false;
            }
        }
        return true;
    }

    private blockTravelLimit(p: KlotskiBlock, dx: number, dy: number): number {
        if (Math.abs(dx) + Math.abs(dy) !== 1) return 0;
        let steps = 0;
        // Check every intermediate position so a long drag cannot jump over an obstacle.
        while (this.canMoveBlock(p, dx * (steps + 1), dy * (steps + 1))) steps++;
        return steps;
    }

    private applyBlockMove(p: KlotskiBlock, dx: number, dy: number): void {
        this.clearBlockCells(p);
        p.x += dx;
        p.y += dy;
        this.writeBlockCells(p);
    }

    private isKlotskiSolved(): boolean {
        const goal = this.blocks.get(1);
        return !!goal && goal.y === this.level.exitRow && goal.x >= this.level.cols;
    }

    private legalDirections(p: KlotskiBlock): Array<[number, number]> {
        const dirs: Array<[number, number]> = [];
        if (this.canMoveBlock(p, 1, 0)) dirs.push([1, 0]);
        if (this.canMoveBlock(p, -1, 0)) dirs.push([-1, 0]);
        if (this.canMoveBlock(p, 0, 1)) dirs.push([0, 1]);
        if (this.canMoveBlock(p, 0, -1)) dirs.push([0, -1]);
        return dirs;
    }

    private placeBlock(p: KlotskiBlock, animate: boolean, delay: number): void {
        p.root.setPosition(this.blockCenter(p));
        this.paintBlockLook(p);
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
        this.resetKlotskiState();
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
            this.moveBlock(p, dirs[0][0], dirs[0][1]);
        } else {
            this.nudgeBlock(p);
            Sound.play('nope');
        }
    }

    private moveBlock(p: KlotskiBlock, dx: number, dy: number, steps = 1): void {
        if (this.locked || this.won) return;
        if (steps < 1 || !Number.isInteger(steps) || steps > this.blockTravelLimit(p, dx, dy)) {
            this.nudgeBlock(p);
            Sound.play('nope');
            return;
        }
        const exiting = p.id === 1 && p.x + dx * steps + p.w > this.level.cols;
        this.clearHint();
        if (exiting) steps = this.level.cols - p.x;
        this.applyBlockMove(p, dx * steps, dy * steps);
        this.moves += steps;
        this.locked = true;
        if (!this.started) {
            this.started = true;
            this.running = true;
        }
        this.refreshMoves();
        Sound.play('slide');
        if (exiting) tween(p.glow).to(0.18, { opacity: 0 }).start();
        Tween.stopAllByTarget(p.root);
        tween(p.root)
            .to(exiting ? 0.2 : 0.14, { position: this.blockCenter(p) }, { easing: 'quadOut' })
            .call(() => this.finishBlockMove(p))
            .start();
    }

    private finishBlockMove(p: KlotskiBlock): void {
        this.paintBlockLook(p);
        this.locked = false;
        if (this.advanceTutorial()) return;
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
            this.resetKlotskiState();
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
            const hintStates = [vals.slice()];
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
                hintStates.push(vals.slice());
            }
            let inPlace = 0;
            for (let v = 1; v <= this.tileCount; v++) {
                if (vals[this.cells[v - 1]] === v) inPlace++;
            }
            last = vals;
            this.tileHintRoute.reset(hintStates);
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

    private tileLine(from: number): number[] {
        const gap = this.emptyIndex;
        const cols = this.level.cols;
        const sameRow = Math.floor(from / cols) === Math.floor(gap / cols);
        if (from < 0 || from === gap || (!sameRow && from % cols !== gap % cols)) return [];
        const stride = Math.sign(gap - from) * (sameRow ? 1 : cols);
        const line: number[] = [];
        for (let index = from; index !== gap; index += stride) {
            if (this.values[index] <= 0) return [];
            line.push(index);
        }
        return line;
    }

    private handleTileTap(value: number): void {
        if (this.locked || this.won) return;
        const from = this.values.indexOf(value);
        if (from < 0) return;
        if (!this.tileLine(from).length) {
            this.nudge(value);
            Sound.play('nope');
            return;
        }
        this.slideLine(from, this.emptyIndex);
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

    private slideLine(from: number, gap: number, together = false): void {
        this.clearHint();
        const delta = from - gap;
        const sameRow = Math.floor(from / this.level.cols) === Math.floor(gap / this.level.cols);
        const unit = sameRow ? 1 : this.level.cols;
        const count = Math.abs(delta) / unit;
        const dir = delta > 0 ? 1 : -1;
        const snapshot = this.values.slice();
        const hintState = snapshot.slice();
        const moved: Array<{ value: number; from: number; to: number }> = [];

        for (let k = 1; k <= count; k++) {
            const index = gap + dir * unit * k;
            const value = snapshot[index];
            const target = gap + dir * unit * (k - 1);
            moved.push({ value, from: index, to: target });
            this.values[target] = value;
            hintState[target] = value;
            hintState[index] = 0;
            this.tileHintRoute.advance(hintState);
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
            const delay = together ? 0 : k * 0.05;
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
            if (!this.advanceTutorial() && this.solvedFrom(this.values)) this.onWin();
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
        if (this.appHidden) return;
        if (this.tutorialSearch) {
            const result = this.tutorialSearch.next();
            if (result.done) {
                this.tutorialSearch = null;
                this.tutorialHint = result.value;
                if (this.tutorial && result.value) {
                    this.showMoveHint(result.value);
                    this.tutorial.show('Klotski: Clear a Path',
                        `Drag block ${result.value.value} ${this.tutorialDirection(result.value)}.\nClear a path for block 1 to reach the right exit.`, () => this.finishTutorial());
                } else if (this.tutorial) {
                    this.tutorialStep = 1;
                    this.showTutorialStep();
                }
            }
        }
        if (this.tutorial) return;
        if (this.adLayer) {
            // Native video may close before Cocos resumes. Settle on a foreground frame.
            if (this.adResult && this.adResult !== 'completed') {
                const skipped = this.adResult === 'skipped';
                this.closeRewardAd(false);
                if (this.hintText) setText(this.hintText, skipped ? 'Watch the full ad to earn the reward.' : 'Ad unavailable. Try again later.');
                return;
            }
            if (this.hintSearch) {
                const result = this.hintSearch.next();
                if (result.done) {
                    this.pendingHint = result.value;
                    this.hintSearch = null;
                }
            }
            if (this.adResult === 'completed' && !this.hintSearch) this.closeRewardAd(true);
            return;
        }
        if (!this.built || this.won || !this.running) return;
        this.elapsed += dt * 1000;
        const sec = Math.floor(this.elapsed / 1000);
        if (sec !== this.lastShownSecond) {
            this.lastShownSecond = sec;
            this.refreshTime();
        }
    }

    private restart(): void {
        if (this.tutorial || (this.locked && !this.won)) return;
        this.swapAvailable = false;
        this.refreshSwaps();
        this.cancelSwap();
        this.clearHint();
        this.cancelBoardGesture();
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

        addText(card, finalLevel ? 'All Levels Clear!' : `Level ${this.level.id} Complete!`, 0, 258, finalLevel ? 56 : 52, 0xFFF7EC, { bold: true, width: 600, shadow: true });
        addText(card, `3★ ≤ ${this.level.stars3} moves · 2★ ≤ ${this.level.stars2} moves`, 0, 96, 21, 0xB7A9D9, { width: 520 }, 235);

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
            ['Time', formatTime(timeMs), -132, 0xD8CCF5],
            ['Moves', String(this.moves), 132, 0xFFFFFF],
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
            addText(ribbon, 'New Best!', 0, 1, 23, 0x4A2600, { bold: true, width: 160 });
            ribbon.angle = -9;
        }

        if (finalLevel) {
            addButton(card, 0, -100, 500, 100, 'Play Again', 'primary', () => this.restart(), { fontSize: 34, icon: 'refresh', textOffsetX: 22 });
            addButton(card, 0, -214, 460, 82, 'Levels', 'ghost', () => this.leave(), { fontSize: 28 });
        } else {
            addButton(card, 0, -100, 500, 100, 'Next Level', 'primary', () => {
                this.callbacks.onNext(this.level.id + 1);
            }, { fontSize: 34, icon: 'play', textOffsetX: 22 });
            addButton(card, -118, -214, 220, 82, 'Play Again', 'ghost', () => this.restart(), { fontSize: 26 });
            addButton(card, 118, -214, 220, 82, 'Levels', 'ghost', () => this.leave(), { fontSize: 26 });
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
        this.tutorialSearch = null;
        this.cancelSwap();
        this.closeRewardAd(false);
        this.cancelBoardGesture();
        this.finished = true;
        Sound.play('back');
        this.running = false;
        this.callbacks.onExit();
    }

    onEnable(): void {
        this.unsubscribeSwaps = revisit.subscribe(() => this.refreshSwaps());
        this.refreshSwaps();
        game.on(Game.EVENT_HIDE, this.onAppHide, this);
        game.on(Game.EVENT_SHOW, this.onAppShow, this);
    }

    onDisable(): void {
        this.unsubscribeSwaps?.();
        this.cancelSwap();
        this.closeRewardAd(false);
        this.cancelBoardGesture();
        game.off(Game.EVENT_HIDE, this.onAppHide, this);
        game.off(Game.EVENT_SHOW, this.onAppShow, this);
    }

    private onAppHide(): void {
        this.cancelSwap();
        this.appHidden = true;
        this.cancelBoardGesture();
        if (this.running && !this.won) {
            this.wasRunning = true;
            this.running = false;
        }
    }

    private onAppShow(): void {
        this.appHidden = false;
        if (this.wasRunning && !this.won && !this.winLayer) {
            this.wasRunning = false;
            this.running = true;
        }
    }

    onDestroy(): void {
        this.tutorialSearch = null;
        this.hintSearch = null;
        game.off(Game.EVENT_HIDE, this.onAppHide, this);
        game.off(Game.EVENT_SHOW, this.onAppShow, this);
    }
}
