import {
    _decorator, Component, EventTouch, Graphics, Label, Node, Tween, UIOpacity, Vec3, tween,
} from 'cc';
import { Sound } from './Sfx';
import { LEVELS, LEVEL_COUNT, TIER_COLORS, TIER_NAMES, LevelConfig, tierColor, walkableCells } from './Levels';
import { completedCount, loadProgress, Progress, saveMuted, totalStars } from './Store';
import {
    C, FW, addCircleButton, addGlass, addStar, addText, killTweens, makeNode, opacityOf, rgba, setText,
} from './UIKit';

const { ccclass } = _decorator;

const CARD_W = 116;
const CARD_H = 172;
const STEP_X = 134;
const STEP_Y = 198;
const GRID_CX = -268;
const GRID_CY = 300;

export interface LevelSelectCallbacks {
    onBack: () => void;
    onSelect: (levelId: number) => void;
}

@ccclass('LevelSelectLayer')
export class LevelSelectLayer extends Component {
    private callbacks: LevelSelectCallbacks = { onBack: () => {}, onSelect: () => {} };
    private progress: Progress = { unlocked: 1, records: {} };
    private gridRoot: Node | null = null;
    private currentGlow: Node | null = null;
    private completedValue: Label | null = null;
    private starsValue: Label | null = null;
    private soundIconNode: Node | null = null;
    private barG: Graphics | null = null;
    private toast: Node | null = null;
    private time = 0;
    private built = false;

    build(callbacks: LevelSelectCallbacks): void {
        this.callbacks = callbacks;
        this.buildHeader();
        this.buildProgress();
        this.buildFooter();
        this.built = true;
    }

    private buildHeader(): void {
        addCircleButton(this.node, -292, 570, 74, 'back', () => this.callbacks.onBack(), 1.35);
        addText(this.node, '选择关卡', 0, 576, 34, 0xF2ECFF, { bold: true, width: 460, spacing: 2, shadow: true });
        addText(this.node, `LEVEL SELECT · ${LEVEL_COUNT} 张地图`, 0, 538, 15, 0x877BB0, { width: 460, spacing: 2 }, 225);

        const soundButton = addCircleButton(this.node, 292, 570, 74, 'sound', () => {
            Sound.setMuted(!Sound.muted);
            saveMuted(Sound.muted);
            this.refreshSoundIcon();
            Sound.play('tap');
        }, 1.2);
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

    private buildProgress(): void {
        const pill = addGlass(this.node, 0, 480, 620, 74, 34, 11, 26);
        addText(pill, '已通关', -276, 12, 17, 0x9E92C4, { align: 'left', width: 100 });
        this.completedValue = addText(pill, '0 / 20', -168, 12, 19, 0xFFFFFF, { bold: true, align: 'left', width: 130 });
        addStar(pill, 168, 12, 19, true, C.gold);
        this.starsValue = addText(pill, '0 / 60', 226, 12, 19, C.gold, { bold: true, align: 'left', width: 90 });

        const bar = makeNode(pill, 'Bar', 0, -22, 560, 14);
        this.barG = bar.addComponent(Graphics);
    }

    private drawBar(done: number): void {
        if (!this.barG) return;
        const g = this.barG;
        const w = 560;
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

    private buildFooter(): void {
        for (let i = 0; i < TIER_NAMES.length; i++) {
            const x = -198 + i * 132;
            const dot = makeNode(this.node, 'TierDot', x - 30, -404, 16, 16);
            const dg = dot.addComponent(Graphics);
            dg.fillColor = rgba(TIER_COLORS[i], 230);
            dg.circle(0, 0, 4.6);
            dg.fill();
            dg.strokeColor = rgba(TIER_COLORS[i], 90);
            dg.lineWidth = 3;
            dg.circle(0, 0, 7);
            dg.stroke();
            addText(this.node, TIER_NAMES[i], x + 12, -404, 15, 0x9A90B6, { width: 80 }, 230);
        }
        addText(this.node, '★ 步数越少，星级越高 · 通关解锁下一张地图', 0, -448, 16, 0x756C99, { width: 620 }, 225);
    }

    private buildGrid(animate: boolean): void {
        if (this.gridRoot) {
            killTweens(this.gridRoot);
            this.gridRoot.destroy();
        }
        this.currentGlow = null;
        const root = makeNode(this.node, 'LevelGrid', 0, 0, FW, 1280);
        this.gridRoot = root;
        this.progress = loadProgress();

        for (let i = 0; i < LEVELS.length; i++) {
            const level = LEVELS[i];
            const col = i % 5;
            const row = Math.floor(i / 5);
            const x = GRID_CX + col * STEP_X;
            const y = GRID_CY - row * STEP_Y;
            const record = this.progress.records[String(level.id)];
            const stars = record ? record.stars : 0;
            const locked = level.id > this.progress.unlocked;
            const current = !locked && !record;
            const tier = tierColor(level.tier);

            if (current) {
                const glow = makeNode(root, 'CurrentGlow', x, y, CARD_W + 34, CARD_H + 34);
                const gg = glow.addComponent(Graphics);
                gg.strokeColor = rgba(tier, 110);
                gg.lineWidth = 8;
                gg.roundRect(-(CARD_W + 22) / 2, -(CARD_H + 22) / 2, CARD_W + 22, CARD_H + 22, 32);
                gg.stroke();
                opacityOf(glow, 120);
                this.currentGlow = glow;
            }

            const card = makeNode(root, `Level${level.id}`, x, y, CARD_W, CARD_H);
            this.paintCard(card, level, tier, stars, locked, current);
            this.buildPreview(card, level, tier, locked);
            addStar(card, -25, -62, 16, stars >= 1 && !locked, C.gold, locked ? 170 : 255);
            addStar(card, 0, -62, 16, stars >= 2 && !locked, C.gold, locked ? 170 : 255);
            addStar(card, 25, -62, 16, stars >= 3 && !locked, C.gold, locked ? 170 : 255);

            if (locked) {
                const lock = makeNode(card, 'Lock', 43, 68, 24, 24);
                drawLock(lock.addComponent(Graphics));
            } else if (stars > 0) {
                const badge = makeNode(card, 'Done', 43, 68, 24, 24);
                const bg = badge.addComponent(Graphics);
                bg.fillColor = rgba(tier, 245);
                bg.circle(0, 0, 12);
                bg.fill();
                bg.strokeColor = rgba(0xFFFFFF, 140);
                bg.lineWidth = 1.5;
                bg.circle(0, 0, 11);
                bg.stroke();
                bg.strokeColor = rgba(0xFFFFFF, 235);
                bg.lineWidth = 2.6;
                bg.moveTo(-5, 0);
                bg.lineTo(-1, -4);
                bg.lineTo(6, 4);
                bg.stroke();
            }

            let pressed = false;
            let touchStart = { x: 0, y: 0 };
            card.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
                pressed = true;
                const loc = e.getUILocation();
                touchStart.x = loc.x;
                touchStart.y = loc.y;
                Tween.stopAllByTarget(card);
                tween(card).to(0.07, { scale: new Vec3(0.94, 0.94, 1) }).start();
            });
            const release = (fire: boolean) => {
                if (!pressed) return;
                pressed = false;
                Tween.stopAllByTarget(card);
                tween(card).to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
                if (!fire || !this.built) return;
                if (locked) {
                    Sound.play('nope');
                    this.shake(card);
                    this.showLockedToast(x, y);
                    return;
                }
                Sound.play('tap');
                this.callbacks.onSelect(level.id);
            };
            card.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                const loc = e.getUILocation();
                const dist = Math.max(Math.abs(loc.x - touchStart.x), Math.abs(loc.y - touchStart.y));
                release(dist < 40);
            });
            card.on(Node.EventType.TOUCH_CANCEL, () => release(false));

            if (animate) {
                const op = opacityOf(card, 0);
                card.setScale(0.82, 0.82, 1);
                tween(op).delay(0.06 + i * 0.014).to(0.22, { opacity: 255 }).start();
                tween(card).delay(0.06 + i * 0.014).to(0.4, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
            }
        }

        this.refreshProgress();
    }

    private paintCard(card: Node, level: LevelConfig, tier: number, stars: number, locked: boolean, current: boolean): void {
        const g = card.addComponent(Graphics);
        const r = 26;
        if (current) {
            g.strokeColor = rgba(tier, 70);
            g.lineWidth = 10;
            g.roundRect(-CARD_W / 2 - 5, -CARD_H / 2 - 5, CARD_W + 10, CARD_H + 10, r + 5);
            g.stroke();
        }
        g.fillColor = rgba(0x02010A, 50);
        g.roundRect(-CARD_W / 2 + 2, -CARD_H / 2 - 9, CARD_W, CARD_H, r);
        g.fill();
        g.fillColor = rgba(0xFFFFFF, locked ? 9 : 11);
        g.roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, r);
        g.fill();
        g.fillColor = rgba(0xFFFFFF, locked ? 4 : 6);
        g.roundRect(-CARD_W / 2 + 4, 4, CARD_W - 8, CARD_H / 2 - 8, Math.max(6, r - 4));
        g.fill();
        g.strokeColor = rgba(tier, locked ? 26 : 58);
        g.lineWidth = 1.8;
        g.roundRect(-CARD_W / 2 + 1, -CARD_H / 2 + 1, CARD_W - 2, CARD_H - 2, r - 1);
        g.stroke();

        const numColor = locked ? tier : (stars > 0 ? tier : 0xF4EEFF);
        addText(card, String(level.id), 0, 66, 30, numColor, { bold: true, width: 100, height: 40, shadow: !locked }, locked ? 165 : 255);
    }

    private buildPreview(card: Node, level: LevelConfig, tier: number, locked: boolean): void {
        const cells = walkableCells(level);
        const gap = 2;
        const px = Math.max(8, Math.floor(Math.min(
            (94 - (level.cols - 1) * gap) / level.cols,
            (92 - (level.rows - 1) * gap) / level.rows,
        )));
        const step = px + gap;
        const gridW = level.cols * px + (level.cols - 1) * gap;
        const gridH = level.rows * px + (level.rows - 1) * gap;
        const empty = cells[cells.length - 1];

        const preview = makeNode(card, 'Preview', 0, -2, gridW, gridH);
        const g = preview.addComponent(Graphics);
        for (let i = 0; i < cells.length; i++) {
            const gridIndex = cells[i];
            const col = gridIndex % level.cols;
            const row = Math.floor(gridIndex / level.cols);
            const x = -gridW / 2 + px / 2 + col * step;
            const y = gridH / 2 - px / 2 - row * step;
            g.fillColor = rgba(tier, locked ? 55 : 120);
            g.roundRect(x - px / 2, y - px / 2, px, px, Math.max(2, px * 0.22));
            g.fill();
            g.strokeColor = rgba(0xFFFFFF, locked ? 10 : 18);
            g.lineWidth = 1;
            g.roundRect(x - px / 2, y - px / 2, px, px, Math.max(2, px * 0.22));
            g.stroke();
            if (gridIndex === empty) {
                g.strokeColor = rgba(C.gold, locked ? 55 : 150);
                g.lineWidth = 1.6;
                g.roundRect(x - px / 2, y - px / 2, px, px, Math.max(2, px * 0.22));
                g.stroke();
            }
        }
    }

    private shake(card: Node): void {
        const x = card.position.x;
        Tween.stopAllByTarget(card);
        tween(card)
            .to(0.05, { position: new Vec3(x + 5, card.position.y, 0) })
            .to(0.08, { position: new Vec3(x - 4, card.position.y, 0) })
            .to(0.06, { position: new Vec3(x, card.position.y, 0) })
            .to(0.1, { scale: new Vec3(1, 1, 1) })
            .start();
    }

    private showLockedToast(x: number, y: number): void {
        if (this.toast && this.toast.isValid) {
            killTweens(this.toast);
            this.toast.destroy();
        }
        const toast = makeNode(this.node, 'Toast', x, y + 100, 320, 52);
        this.toast = toast;
        const g = toast.addComponent(Graphics);
        g.fillColor = rgba(0x05020F, 230);
        g.roundRect(-160, -26, 320, 52, 26);
        g.fill();
        g.strokeColor = rgba(0xFFC857, 120);
        g.lineWidth = 1.5;
        g.roundRect(-158, -24, 316, 48, 24);
        g.stroke();
        addText(toast, '完成上一关后解锁', 0, 1, 18, 0xFFE0A0, { width: 280 });
        const op = opacityOf(toast, 0);
        tween(op).to(0.16, { opacity: 255 }).start();
        tween(toast).to(0.5, { position: new Vec3(x, y + 132, 0) }, { easing: 'quadOut' }).start();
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
        this.buildGrid(true);
    }

    private refreshProgress(): void {
        const done = completedCount(this.progress);
        const stars = totalStars(this.progress);
        if (this.completedValue) setText(this.completedValue, `${done} / ${LEVEL_COUNT}`);
        if (this.starsValue) setText(this.starsValue, `${stars} / ${LEVEL_COUNT * 3}`);
        this.drawBar(done);
    }

    update(dt: number): void {
        if (!this.built) return;
        this.time += dt;
        if (this.currentGlow && this.currentGlow.isValid) {
            const op = this.currentGlow.getComponent(UIOpacity);
            if (op) op.opacity = 95 + Math.round(55 * (0.5 + 0.5 * Math.sin(this.time * 2.4)));
        }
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
