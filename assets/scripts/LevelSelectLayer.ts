import {
    _decorator, Component, EventTouch, Graphics, Label, Mask, Node, Tween, UITransform, UIOpacity, Vec3, tween,
} from 'cc';
import { Sound } from './Sfx';
import {
    LEVELS, LEVEL_COUNT, TIER_COLORS, TIER_NAMES, UNLOCK_ALL_LEVELS, LevelConfig,
    isKlotski, levelPieces, levelPieceCount, levelTileCount, tierColor, walkableCells,
} from './Levels';
import { completedCount, loadProgress, Progress, saveMuted, totalStars } from './Store';
import {
    C, addCircleButton, addGlass, addStar, addText, hsl, killTweens, makeNode, opacityOf, rgba, setText, tileHue,
} from './UIKit';

const { ccclass } = _decorator;

const VIEW_W = 700;
const VIEW_H = 640;
const VIEW_CY = 30;
const ROW_W = 640;
const ROW_H = 104;
const ROW_GAP = 16;
const ROW_PAD = 8;
const ROW_STEP = ROW_H + ROW_GAP;

export interface LevelSelectCallbacks {
    onBack: () => void;
    onSelect: (levelId: number) => void;
}

@ccclass('LevelSelectLayer')
export class LevelSelectLayer extends Component {
    private callbacks: LevelSelectCallbacks = { onBack: () => {}, onSelect: () => {} };
    private progress: Progress = { unlocked: 1, records: {} };
    private completedValue: Label | null = null;
    private starsValue: Label | null = null;
    private soundIconNode: Node | null = null;
    private barG: Graphics | null = null;
    private toast: Node | null = null;
    private tabsRoot: Node | null = null;
    private viewport: Node | null = null;
    private content: Node | null = null;

    private pages: LevelConfig[][] = [];
    private pageIndex = 0;
    private switching = false;
    private pageTouchX = 0;
    private pageTouchY = 0;

    private scrollY = 0;
    private scrollMax = 0;
    private scrollTopY = 0;
    private scrollLastY = 0;
    private scrolling = false;

    private built = false;

    build(callbacks: LevelSelectCallbacks): void {
        this.callbacks = callbacks;
        this.pages = [
            LEVELS.filter((level) => !isKlotski(level) && level.blocked.length === 0),
            LEVELS.filter((level) => !isKlotski(level) && level.blocked.length > 0),
            LEVELS.filter(isKlotski),
        ];
        this.node.on(Node.EventType.TOUCH_START, this.onPageTouchStart, this);
        this.node.on(Node.EventType.TOUCH_END, this.onPageTouchEnd, this);
        this.buildHeader();
        this.buildTabs();
        this.buildProgress();
        this.buildViewport();
        this.buildFooter();
        this.built = true;
    }

    private buildHeader(): void {
        addCircleButton(this.node, -300, 590, 80, 'back', () => {
            Sound.play('back');
            this.callbacks.onBack();
        }, 1.35);
        addText(this.node, 'Select Level', 0, 596, 38, 0xF2ECFF, { bold: true, width: 480, spacing: 2, shadow: true });
        addText(this.node, UNLOCK_ALL_LEVELS
            ? `${LEVEL_COUNT} LEVELS · ALL UNLOCKED`
            : `${LEVEL_COUNT} LEVELS`, 0, 554, 16, 0x877BB0, { width: 520, spacing: 2 }, 230);

        const soundButton = addCircleButton(this.node, 300, 590, 80, 'sound', () => {
            Sound.setMuted(!Sound.muted);
            saveMuted(Sound.muted);
            this.refreshSoundIcon();
            Sound.play('tap');
        }, 1.25);
        this.soundIconNode = soundButton.getChildByName('Icon');
        this.refreshSoundIcon();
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

    private buildTabs(): void {
        if (this.tabsRoot) {
            killTweens(this.tabsRoot);
            this.tabsRoot.destroy();
        }
        const container = addGlass(this.node, 0, 500, 610, 60, 30, 10, 26);
        this.tabsRoot = container;
        const names = ['Classic', 'Shapes', 'Klotski'];
        for (let i = 0; i < this.pages.length; i++) {
            const active = i === this.pageIndex;
            const tab = makeNode(container, 'Tab' + i, (i - 1) * 200, 0, 190, 48);
            const g = tab.addComponent(Graphics);
            g.fillColor = rgba(0xFFFFFF, active ? 18 : 4);
            g.roundRect(-95, -24, 190, 48, 24);
            g.fill();
            g.strokeColor = rgba(0xFFFFFF, active ? 58 : 12);
            g.lineWidth = active ? 1.8 : 1.2;
            g.roundRect(-95, -24, 190, 48, 24);
            g.stroke();
            addText(tab, `${names[i]} · ${this.pages[i].length}`, 0, -1, 18, active ? 0xFFF7EC : 0x9E92C4, {
                bold: active,
                width: 180,
                spacing: 1,
            }, active ? 255 : 215);
            let pressed = false;
            let startX = 0;
            let startY = 0;
            tab.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
                e.propagationStopped = true;
                pressed = true;
                const loc = e.getUILocation();
                startX = loc.x;
                startY = loc.y;
                Tween.stopAllByTarget(tab);
                tween(tab).to(0.07, { scale: new Vec3(0.96, 0.96, 1) }).start();
            });
            const release = (fire: boolean) => {
                if (!pressed) return;
                pressed = false;
                Tween.stopAllByTarget(tab);
                tween(tab).to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
                if (!fire || !this.built) return;
                this.switchPage(i, i > this.pageIndex ? 1 : -1);
            };
            tab.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                e.propagationStopped = true;
                const loc = e.getUILocation();
                const dist = Math.max(Math.abs(loc.x - startX), Math.abs(loc.y - startY));
                release(dist < 30);
            });
            tab.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => {
                e.propagationStopped = true;
                release(false);
            });
        }
    }

    private buildProgress(): void {
        const pill = addGlass(this.node, 0, 412, 660, 76, 38, 11, 26);
        addText(pill, 'Cleared', -276, 13, 18, 0x9E92C4, { align: 'left', width: 110 });
        this.completedValue = addText(pill, `0 / ${LEVEL_COUNT}`, -168, 13, 21, 0xFFFFFF, { bold: true, align: 'left', width: 140 });
        addStar(pill, 196, 13, 20, true, C.gold);
        this.starsValue = addText(pill, `0 / ${LEVEL_COUNT * 3}`, 258, 13, 21, C.gold, { bold: true, align: 'left', width: 100 });
        const bar = makeNode(pill, 'Bar', 0, -24, 600, 14);
        this.barG = bar.addComponent(Graphics);
        this.refreshProgress();
    }

    private buildViewport(): void {
        if (this.viewport) {
            killTweens(this.viewport);
            this.viewport.destroy();
        }
        const vp = makeNode(this.node, 'LevelScroll', 0, VIEW_CY, VIEW_W, VIEW_H);
        this.viewport = vp;

        const pane = makeNode(vp, 'Pane', 0, 0, VIEW_W, VIEW_H);
        const pg = pane.addComponent(Graphics);
        pg.fillColor = rgba(0xFFFFFF, 5);
        pg.roundRect(-VIEW_W / 2 + 4, -VIEW_H / 2 + 4, VIEW_W - 8, VIEW_H - 8, 26);
        pg.fill();
        pg.strokeColor = rgba(0xFFFFFF, 15);
        pg.lineWidth = 1.5;
        pg.roundRect(-VIEW_W / 2 + 4, -VIEW_H / 2 + 4, VIEW_W - 8, VIEW_H - 8, 26);
        pg.stroke();

        const mask = vp.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_RECT;

        this.scrollTopY = VIEW_H / 2 - ROW_PAD;
        const content = makeNode(vp, 'LevelContent', 0, this.scrollTopY, VIEW_W, VIEW_H);
        content.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
        this.content = content;

        vp.on(Node.EventType.TOUCH_START, this.onScrollStart, this);
        vp.on(Node.EventType.TOUCH_MOVE, this.onScrollMove, this);
        vp.on(Node.EventType.TOUCH_END, this.onScrollEnd, this);
        vp.on(Node.EventType.TOUCH_CANCEL, this.onScrollEnd, this);

        this.scrollY = 0;
        this.scrollMax = 0;
        this.scrolling = false;
        content.setPosition(0, this.scrollTopY, 0);
    }

    private onScrollStart(e: EventTouch): void {
        if (!this.built) return;
        this.scrollLastY = e.getUILocation().y;
        this.scrolling = false;
    }

    private onScrollMove(e: EventTouch): void {
        if (!this.built) return;
        const y = e.getUILocation().y;
        const dy = y - this.scrollLastY;
        if (!this.scrolling && Math.abs(dy) < 8) {
            this.scrollLastY = y;
            return;
        }
        this.scrolling = true;
        this.scrollLastY = y;
        this.setScroll(this.scrollY + dy);
    }

    private onScrollEnd(): void {
        this.scrolling = false;
    }

    private setScroll(value: number): void {
        if (!this.content) return;
        this.scrollY = Math.max(0, Math.min(this.scrollMax, value));
        this.content.setPosition(0, this.scrollTopY + this.scrollY, 0);
    }

    private buildFooter(): void {
        addText(this.node, 'Scroll for more levels', 0, -318, 16, 0x756C99, { width: 500 }, 220);
        for (let i = 0; i < TIER_NAMES.length; i++) {
            const x = -240 + i * 120;
            const dot = makeNode(this.node, 'TierDot', x - 30, -362, 16, 16);
            const dg = dot.addComponent(Graphics);
            dg.fillColor = rgba(TIER_COLORS[i], 230);
            dg.circle(0, 0, 4.6);
            dg.fill();
            dg.strokeColor = rgba(TIER_COLORS[i], 90);
            dg.lineWidth = 3;
            dg.circle(0, 0, 7);
            dg.stroke();
            addText(this.node, TIER_NAMES[i], x + 12, -362, 16, 0x9A90B6, { width: 80 }, 235);
        }
        addText(this.node, 'Swipe to change pages · Fewer moves earn more stars', 0, -404, 16, 0x756C99, { width: 700 }, 225);
    }

    private onPageTouchStart(e: EventTouch): void {
        const loc = e.getUILocation();
        this.pageTouchX = loc.x;
        this.pageTouchY = loc.y;
    }

    private onPageTouchEnd(e: EventTouch): void {
        if (!this.built || this.switching) return;
        const loc = e.getUILocation();
        const dx = loc.x - this.pageTouchX;
        const dy = loc.y - this.pageTouchY;
        const adx = Math.abs(dx);
        const ady = Math.abs(dy);
        if (adx < 70 || adx < ady * 1.4) return;
        const next = this.pageIndex + (dx < 0 ? 1 : -1);
        if (next < 0 || next >= this.pages.length) return;
        this.switchPage(next, dx < 0 ? 1 : -1);
    }

    private switchPage(index: number, dir = 0): void {
        if (this.switching || index === this.pageIndex || index < 0 || index >= this.pages.length) return;
        Sound.play('page');
        this.pageIndex = index;
        this.switching = true;
        this.buildTabs();
        this.buildList(true);
        if (this.content && dir !== 0) {
            this.content.setPosition(dir * 60, this.content.position.y, 0);
            tween(this.content).to(0.28, { position: new Vec3(0, this.content.position.y, 0) }, { easing: 'quadOut' }).start();
        }
        this.scheduleOnce(() => { this.switching = false; }, 0.3);
    }

    private buildList(animate: boolean): void {
        if (!this.content) return;
        const content = this.content;
        for (const child of content.children.slice()) {
            Tween.stopAllByTarget(child);
            child.removeFromParent();
            child.destroy();
        }
        this.progress = loadProgress();
        const pageLevels = this.pages[this.pageIndex] || [];
        const n = pageLevels.length;
        const contentH = Math.max(VIEW_H, ROW_PAD * 2 + n * ROW_H + Math.max(0, n - 1) * ROW_GAP);
        const ui = content.getComponent(UITransform)!;
        ui.setContentSize(VIEW_W, contentH);

        for (let i = 0; i < pageLevels.length; i++) {
            const level = pageLevels[i];
            const record = this.progress.records[String(level.id)];
            const stars = record ? record.stars : 0;
            const locked = !UNLOCK_ALL_LEVELS && level.id > this.progress.unlocked;
            const current = !locked && !record && level.id === this.progress.unlocked;
            const row = makeNode(
                content,
                `Level${level.id}`,
                0,
                -(ROW_PAD + i * ROW_STEP + ROW_H / 2),
                ROW_W,
                ROW_H,
            );
            this.buildRow(row, level, stars, locked, current);
            if (animate) {
                const op = opacityOf(row, 0);
                row.setScale(0.97, 0.97, 1);
                const delay = Math.min(0.24, i * 0.016);
                tween(op).delay(delay).to(0.2, { opacity: 255 }).start();
                tween(row).delay(delay).to(0.3, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
            }
        }

        this.scrollMax = Math.max(0, contentH - VIEW_H);
        this.setScroll(0);
        this.refreshProgress();
    }

    private buildRow(row: Node, level: LevelConfig, stars: number, locked: boolean, current: boolean): void {
        const tier = tierColor(level.tier);
        const g = row.addComponent(Graphics);
        if (current) {
            g.strokeColor = rgba(tier, 65);
            g.lineWidth = 8;
            g.roundRect(-ROW_W / 2 - 4, -ROW_H / 2 - 4, ROW_W + 8, ROW_H + 8, 30);
            g.stroke();
        }
        g.fillColor = rgba(0x02010A, 45);
        g.roundRect(-ROW_W / 2 + 2, -ROW_H / 2 - 8, ROW_W, ROW_H, 26);
        g.fill();
        g.fillColor = rgba(0xFFFFFF, current ? 12 : (locked ? 5 : 8));
        g.roundRect(-ROW_W / 2, -ROW_H / 2, ROW_W, ROW_H, 26);
        g.fill();
        g.fillColor = rgba(0xFFFFFF, 4);
        g.roundRect(-ROW_W / 2 + 6, 0, ROW_W - 12, ROW_H / 2 - 8, 20);
        g.fill();
        g.strokeColor = rgba(tier, locked ? 20 : (current ? 95 : 45));
        g.lineWidth = current ? 2.2 : 1.4;
        g.roundRect(-ROW_W / 2 + 1, -ROW_H / 2 + 1, ROW_W - 2, ROW_H - 2, 25);
        g.stroke();

        const badge = makeNode(row, 'Badge', -270, 0, 64, 64);
        const bg = badge.addComponent(Graphics);
        bg.fillColor = rgba(tier, locked ? 18 : 52);
        bg.roundRect(-32, -32, 64, 64, 18);
        bg.fill();
        bg.strokeColor = rgba(tier, locked ? 38 : 150);
        bg.lineWidth = 1.6;
        bg.roundRect(-31, -31, 62, 62, 17);
        bg.stroke();
        addText(badge, String(level.id), 0, -1, 30, locked ? 0x8A82A0 : 0xFFF7EC, { bold: true, width: 64, height: 64, shadow: !locked });

        const nameColor = locked ? 0x8A82A0 : (current ? 0xFFF7EC : 0xEFE8FF);
        addText(row, level.name, -105, 18, 24, nameColor, { bold: true, align: 'left', width: 230, shadow: !locked });
        const count = isKlotski(level) ? levelPieceCount(level) : levelTileCount(level);
        addText(row, isKlotski(level) ? 'Slide 1 out to the right' : `${level.cols} × ${level.rows} · ${count} tiles`, -105, -18, 16, locked ? 0x6E6884 : 0x9E92C4, {
            align: 'left', width: 230,
        }, 230);

        this.buildMiniMap(row, level, tier, locked, 72, 0, 88, 80);

        addStar(row, 190, 20, 17, stars >= 1 && !locked, C.gold, locked ? 170 : 255);
        addStar(row, 218, 20, 17, stars >= 2 && !locked, C.gold, locked ? 170 : 255);
        addStar(row, 246, 20, 17, stars >= 3 && !locked, C.gold, locked ? 170 : 255);
        addText(row, `3★ ≤ ${level.stars3} moves`, 218, -18, 15, locked ? 0x8A82A0 : C.gold, { width: 140 });

        if (locked) {
            const lock = makeNode(row, 'Lock', 292, -18, 24, 24);
            drawLock(lock.addComponent(Graphics));
        } else if (stars > 0) {
            const check = makeNode(row, 'Done', 292, -18, 24, 24);
            const cg = check.addComponent(Graphics);
            cg.fillColor = rgba(tier, 235);
            cg.circle(0, 0, 12);
            cg.fill();
            cg.strokeColor = rgba(0xFFFFFF, 235);
            cg.lineWidth = 2.4;
            cg.moveTo(-4.5, 0);
            cg.lineTo(-1, -3.5);
            cg.lineTo(5.5, 3.5);
            cg.stroke();
        }

        let pressed = false;
        let startX = 0;
        let startY = 0;
        row.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
            pressed = true;
            const loc = e.getUILocation();
            startX = loc.x;
            startY = loc.y;
            Tween.stopAllByTarget(row);
            tween(row).to(0.07, { scale: new Vec3(0.985, 0.985, 1) }).start();
        });
        const release = (fire: boolean) => {
            if (!pressed) return;
            pressed = false;
            Tween.stopAllByTarget(row);
            tween(row).to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
            if (!fire || !this.built || this.scrolling) return;
            if (locked) {
                Sound.play('nope');
                this.shake(row);
                this.showLockedToast();
                return;
            }
            Sound.play('tap');
            this.callbacks.onSelect(level.id);
        };
        row.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            const loc = e.getUILocation();
            const dist = Math.max(Math.abs(loc.x - startX), Math.abs(loc.y - startY));
            release(dist < 34);
        });
        row.on(Node.EventType.TOUCH_CANCEL, () => release(false));
    }

    private buildMiniMap(parent: Node, level: LevelConfig, tier: number, locked: boolean, cx: number, cy: number, maxW: number, maxH: number): void {
        const gap = 2;
        const px = Math.max(5, Math.floor(Math.min(
            (maxW - (level.cols - 1) * gap) / level.cols,
            (maxH - (level.rows - 1) * gap) / level.rows,
        )));
        const step = px + gap;
        const gridW = level.cols * px + (level.cols - 1) * gap;
        const gridH = level.rows * px + (level.rows - 1) * gap;
        const preview = makeNode(parent, 'Preview', cx, cy, gridW, gridH);
        const g = preview.addComponent(Graphics);

        if (isKlotski(level)) {
            const layout = level.layout!;
            for (let i = 0; i < layout.length; i++) {
                if (layout[i] !== 0) continue;
                const col = i % level.cols;
                const row = Math.floor(i / level.cols);
                const x = -gridW / 2 + px / 2 + col * step;
                const y = gridH / 2 - px / 2 - row * step;
                g.fillColor = rgba(0x05030F, locked ? 55 : 110);
                g.roundRect(x - px / 2, y - px / 2, px, px, Math.max(2, px * 0.22));
                g.fill();
                g.strokeColor = rgba(C.gold, locked ? 40 : 110);
                g.lineWidth = 1.1;
                g.roundRect(x - px / 2, y - px / 2, px, px, Math.max(2, px * 0.22));
                g.stroke();
            }
            const pieces = levelPieces(level);
            for (let i = 0; i < pieces.length; i++) {
                const p = pieces[i];
                const pw = p.w * px + (p.w - 1) * gap - 2;
                const ph = p.h * px + (p.h - 1) * gap - 2;
                const px0 = -gridW / 2 + px / 2 + (p.x + (p.w - 1) / 2) * step;
                const py0 = gridH / 2 - px / 2 - (p.y + (p.h - 1) / 2) * step;
                g.fillColor = hsl(tileHue(p.id, pieces.length), 56, 55, locked ? 65 : 200);
                g.roundRect(px0 - pw / 2, py0 - ph / 2, pw, ph, Math.max(2, Math.min(pw, ph) * 0.22));
                g.fill();
                g.strokeColor = rgba(0xFFFFFF, locked ? 10 : 30);
                g.lineWidth = 0.8;
                g.roundRect(px0 - pw / 2, py0 - ph / 2, pw, ph, Math.max(2, Math.min(pw, ph) * 0.22));
                g.stroke();
            }
            const goal = pieces.find((p) => p.id === 1)!;
            const exitY = gridH / 2 - (level.exitRow! + goal.h / 2) * step + gap / 2;
            g.strokeColor = rgba(C.gold, locked ? 90 : 255);
            g.lineWidth = 2;
            g.moveTo(gridW / 2 + 2, exitY);
            g.lineTo(gridW / 2 + 9, exitY);
            g.moveTo(gridW / 2 + 5, exitY + 4);
            g.lineTo(gridW / 2 + 9, exitY);
            g.lineTo(gridW / 2 + 5, exitY - 4);
            g.stroke();
            return;
        }

        const cells = walkableCells(level);
        const empty = cells[cells.length - 1];
        for (let i = 0; i < cells.length; i++) {
            const gridIndex = cells[i];
            const col = gridIndex % level.cols;
            const row = Math.floor(gridIndex / level.cols);
            const x = -gridW / 2 + px / 2 + col * step;
            const y = gridH / 2 - px / 2 - row * step;
            g.fillColor = rgba(tier, locked ? 45 : 110);
            g.roundRect(x - px / 2, y - px / 2, px, px, Math.max(2, px * 0.22));
            g.fill();
            g.strokeColor = rgba(0xFFFFFF, locked ? 8 : 16);
            g.lineWidth = 0.8;
            g.roundRect(x - px / 2, y - px / 2, px, px, Math.max(2, px * 0.22));
            g.stroke();
            if (gridIndex === empty) {
                g.strokeColor = rgba(C.gold, locked ? 45 : 130);
                g.lineWidth = 1.2;
                g.roundRect(x - px / 2, y - px / 2, px, px, Math.max(2, px * 0.22));
                g.stroke();
            }
        }
    }

    private shake(node: Node): void {
        const x = node.position.x;
        Tween.stopAllByTarget(node);
        tween(node)
            .to(0.05, { position: new Vec3(x + 6, node.position.y, 0) })
            .to(0.08, { position: new Vec3(x - 5, node.position.y, 0) })
            .to(0.06, { position: new Vec3(x, node.position.y, 0) })
            .start();
    }

    private showLockedToast(): void {
        if (this.toast && this.toast.isValid) {
            killTweens(this.toast);
            this.toast.destroy();
        }
        const toast = makeNode(this.node, 'Toast', 0, -250, 340, 54);
        this.toast = toast;
        const g = toast.addComponent(Graphics);
        g.fillColor = rgba(0x05020F, 230);
        g.roundRect(-170, -27, 340, 54, 27);
        g.fill();
        g.strokeColor = rgba(0xFFC857, 120);
        g.lineWidth = 1.5;
        g.roundRect(-168, -25, 336, 50, 25);
        g.stroke();
        addText(toast, 'Clear the previous level first', 0, 1, 18, 0xFFE0A0, { width: 300 });
        const op = opacityOf(toast, 0);
        tween(op).to(0.16, { opacity: 255 }).start();
        tween(toast).to(0.5, { position: new Vec3(0, -220, 0) }, { easing: 'quadOut' }).start();
        this.scheduleOnce(() => {
            if (!toast.isValid) return;
            tween(op).to(0.22, { opacity: 0 }).start();
            this.scheduleOnce(() => {
                if (toast.isValid) {
                    killTweens(toast);
                    toast.destroy();
                }
                if (this.toast === toast) this.toast = null;
            }, 0.26);
        }, 1.1);
    }

    refresh(): void {
        if (!this.built) return;
        this.refreshSoundIcon();
        this.buildTabs();
        this.buildList(true);
    }

    private drawBar(done: number): void {
        if (!this.barG) return;
        const g = this.barG;
        const w = 600;
        const h = 9;
        const ratio = Math.max(0, Math.min(1, done / LEVEL_COUNT));
        g.clear();
        g.fillColor = rgba(0x000000, 55);
        g.roundRect(-w / 2 - 1, -h / 2 - 1, w + 2, h + 2, 5);
        g.fill();
        g.fillColor = rgba(0xFFFFFF, 22);
        g.roundRect(-w / 2, -h / 2, w, h, 4.5);
        g.fill();
        if (ratio > 0) {
            const fw = Math.max(10, w * ratio);
            g.fillColor = rgba(C.gold, 240);
            g.roundRect(-w / 2, -h / 2, fw, h, 4.5);
            g.fill();
            g.fillColor = rgba(0xFFFFFF, 100);
            g.roundRect(-w / 2 + 2, 1, Math.max(4, fw - 6), h / 2 - 2, 3);
            g.fill();
        }
    }

    private refreshProgress(): void {
        const done = completedCount(this.progress);
        const stars = totalStars(this.progress);
        if (this.completedValue) setText(this.completedValue, `${done} / ${LEVEL_COUNT}`);
        if (this.starsValue) setText(this.starsValue, `${stars} / ${LEVEL_COUNT * 3}`);
        this.drawBar(done);
    }
}

function drawLock(g: Graphics): void {
    g.strokeColor = rgba(0xD4CBE8, 220);
    g.fillColor = rgba(0xD4CBE8, 235);
    g.lineWidth = 2.2;
    g.circle(0, 3, 4.6);
    g.stroke();
    g.roundRect(-6.5, -7, 13, 10.5, 3);
    g.fill();
    g.fillColor = rgba(0x1B1033, 230);
    g.circle(0, -2.4, 1.6);
    g.fill();
}
