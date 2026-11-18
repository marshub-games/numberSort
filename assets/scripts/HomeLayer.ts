import {
    _decorator, BlockInputEvents, Color, Component, Graphics, Label, Node, Tween, UIOpacity, Vec3, tween,
} from 'cc';
import { Sound } from './Sfx';
import { completedCount, loadProgress, saveMuted } from './Store';
import { LEVEL_COUNT } from './Levels';
import {
    C, addButton, addCircleButton, addGlass, addSparkle, addText, glowNode, makeNode,
    opacityOf, paintTile, addTileNumber, rgba,
} from './UIKit';

const { ccclass } = _decorator;

interface FloatTile {
    node: Node;
    baseY: number;
    baseAngle: number;
    phase: number;
    amp: number;
    speed: number;
}

interface Drifter {
    node: Node;
    baseX: number;
    baseY: number;
    baseAngle: number;
    phase: number;
}

@ccclass('HomeLayer')
export class HomeLayer extends Component {
    private onPlay: (() => void) | null = null;
    private floaters: FloatTile[] = [];
    private drifters: Drifter[] = [];
    private progressValue: Label | null = null;
    private soundIconNode: Node | null = null;
    private soundLabel: Label | null = null;
    private helpModal: Node | null = null;
    private time = 0;
    private built = false;

    build(onPlay: () => void): void {
        this.onPlay = onPlay;
        this.buildDecor();
        this.buildLogo();
        this.buildHero();
        this.buildBest();
        this.buildActions();
        this.buildFooter();
        this.built = true;
    }

    private buildDecor(): void {
        const decor = makeNode(this.node, 'Decor', 0, 0, 0, 0);
        const spots: Array<[number, number, number, number, number]> = [
            [-330, 470, 74, 6, 0.5], [322, 520, 56, 12, 0.9], [286, -356, 70, 9, 1.4],
            [-302, -236, 58, 14, 2.1], [354, 96, 62, 5, 2.6], [-350, 58, 52, 11, 3.1],
            [256, 300, 46, 7, 3.7], [-214, 640, 52, 9, 4.2], [170, 660, 44, 12, 4.8],
            [366, -520, 78, 8, 5.4], [-346, -598, 64, 6, 5.9], [40, -636, 48, 10, 6.4],
        ];
        for (let i = 0; i < spots.length; i++) {
            const [x, y, size, angle, phase] = spots[i];
            const value = ((i * 5 + 3) % 15) + 1;
            const n = makeNode(decor, 'Float' + i, x, y, size, size);
            const g = n.addComponent(Graphics);
            paintTile(g, size, value, false);
            addTileNumber(n, value, size);
            opacityOf(n, 34);
            n.angle = angle;
            this.drifters.push({ node: n, baseX: x, baseY: y, baseAngle: angle, phase });
        }
    }

    private buildLogo(): void {
        const badge = addGlass(this.node, 0, 556, 250, 46, 23, 12, 30);
        addSparkle(badge, -84, 0, 16, C.gold, 220);
        addText(badge, '益 智 · 拼 图', 12, 0, 20, 0xD9CBFF, { bold: true, width: 170, spacing: 2 }, 230);
        addSparkle(badge, 90, 2, 12, C.violet, 220);

        const accent = addText(this.node, '数字排序', 0, 435, 94, 0x8B3DFF, { bold: true, width: 640 });
        opacityOf(accent.node, 220);
        const title = addText(this.node, '数字排序', 0, 449, 94, 0xFFFAF3, { bold: true, width: 640, shadow: true });
        title.node.setScale(1.001, 1.001, 1);

        addText(this.node, 'NUMBER SORT', 0, 378, 24, 0xB8A7EC, { width: 560, spacing: 12, bold: true }, 235);

        const line = makeNode(this.node, 'LogoLine', 0, 340, 170, 14);
        const g = line.addComponent(Graphics);
        for (let i = 0; i < 10; i++) {
            const t = i / 9;
            g.fillColor = new Color(
                Math.round(255 + (52 - 255) * t),
                Math.round(120 + (216 - 120) * t),
                Math.round(160 + (224 - 160) * t),
                Math.round(220 * Math.sin(Math.PI * Math.min(1, t * 1.3))),
            );
            g.roundRect(-85 + i * 17, -3, 13, 6, 3);
            g.fill();
        }
    }

    private buildHero(): void {
        glowNode(this.node, 0, 196, 300, 0x7A4DFF, 1.0);
        glowNode(this.node, -150, 150, 130, 0xFF7B54, 0.7);
        glowNode(this.node, 168, 236, 140, 0x2FD3C8, 0.55);

        const tiles: Array<[number, number, number, number]> = [
            [-162, 194, 138, 9],
            [0, 218, 148, -7],
            [168, 190, 130, 12],
        ];
        for (let i = 0; i < tiles.length; i++) {
            const [x, y, size, angle] = tiles[i];
            const value = [2, 9, 13][i];
            const n = makeNode(this.node, 'Hero' + i, x, y, size, size);
            const g = n.addComponent(Graphics);
            paintTile(g, size, value, false);
            addTileNumber(n, value, size);
            n.angle = angle;
            n.setSiblingIndex(n.parent!.children.length - 1);
            this.floaters.push({ node: n, baseY: y, baseAngle: angle, phase: i * 1.9, amp: 9 + i * 2, speed: 1.1 + i * 0.12 });
        }

        addSparkle(this.node, -246, 268, 22, 0xFFE9A3, 210);
        addSparkle(this.node, 244, 128, 16, 0xFFFFFF, 180);
        addSparkle(this.node, 92, 300, 12, 0xFFD36A, 170);
        addSparkle(this.node, -86, 92, 18, 0x9FE9FF, 130);
    }

    private buildBest(): void {
        const chip = addGlass(this.node, 0, -8, 386, 64, 32, 10, 28);
        const star = makeNode(chip, 'Star', -154, 0, 26, 26);
        const sg = star.addComponent(Graphics);
        sg.fillColor = rgba(C.gold, 235);
        sg.moveTo(0, 12);
        sg.lineTo(3.4, 3.4);
        sg.lineTo(12, 0);
        sg.lineTo(3.4, -3.4);
        sg.lineTo(0, -12);
        sg.lineTo(-3.4, -3.4);
        sg.lineTo(-12, 0);
        sg.lineTo(-3.4, 3.4);
        sg.close();
        sg.fill();
        addText(chip, '闯关进度', -22, 0, 21, 0xB3A6D8, { width: 150, align: 'left' });
        this.progressValue = addText(chip, `0 / ${LEVEL_COUNT}`, 104, 0, 28, C.gold, { bold: true, width: 120, align: 'left' });
        this.refreshProgress();
    }

    private buildActions(): void {
        addButton(this.node, 0, -132, 462, 118, '选择关卡', 'primary', () => {
            if (this.onPlay) this.onPlay();
        }, { icon: 'play', iconColor: 0xFFFFFF, fontSize: 38, textOffsetX: 14 });

        addButton(this.node, -118, -254, 222, 76, '玩法', 'ghost', () => this.openHelp(), { fontSize: 25 });

        const soundButton = addButton(this.node, 118, -254, 222, 76, Sound.muted ? '静音' : '音效', 'ghost', () => this.toggleSound(), { fontSize: 25, icon: 'sound', textOffsetX: 34 });
        this.soundIconNode = soundButton.getChildByName('Icon');
        this.soundLabel = soundButton.getChildByName('Text')?.getComponent(Label) ?? null;
        this.refreshSound();
    }

    private buildFooter(): void {
        addText(this.node, '点击进入关卡，挑战 20 张滑动地图', 0, -360, 22, 0x8A80B0, { width: 600 });
        addText(this.node, 'NUMBER SORT  ·  20 LEVELS', 0, -572, 16, 0x5D5480, { width: 500, spacing: 3 }, 220);
    }

    private refreshProgress(): void {
        if (!this.progressValue) return;
        const done = completedCount(loadProgress());
        this.progressValue.string = `${done} / ${LEVEL_COUNT}`;
    }

    private refreshSound(): void {
        if (!this.soundIconNode || !this.soundLabel) return;
        const g = this.soundIconNode.getComponent(Graphics);
        if (!g) return;
        g.clear();
        const icon = Sound.muted ? 'mute' : 'sound';
        const size = 40;
        g.strokeColor = rgba(0xF2ECFF);
        g.fillColor = rgba(0xF2ECFF);
        const lw = 3.6 * (size / 40);
        g.lineWidth = lw;
        if (icon === 'sound') {
            g.moveTo(-10, -4.5);
            g.lineTo(-4.5, -4.5);
            g.lineTo(2, -10.5);
            g.lineTo(2, 10.5);
            g.lineTo(-4.5, 4.5);
            g.lineTo(-10, 4.5);
            g.close();
            g.fill();
            g.lineWidth = 2.6;
            g.arc(2, 0, 5.5, -0.75, 0.75, false);
            g.stroke();
            g.arc(2, 0, 9.5, -0.75, 0.75, false);
            g.stroke();
        } else {
            g.moveTo(-10, -4.5);
            g.lineTo(-4.5, -4.5);
            g.lineTo(2, -10.5);
            g.lineTo(2, 10.5);
            g.lineTo(-4.5, 4.5);
            g.lineTo(-10, 4.5);
            g.close();
            g.fill();
            g.lineWidth = 3.2;
            g.moveTo(5.5, -5);
            g.lineTo(12.5, 5);
            g.moveTo(12.5, -5);
            g.lineTo(5.5, 5);
            g.stroke();
        }
        this.soundLabel.string = Sound.muted ? '静音' : '音效';
    }

    private toggleSound(): void {
        Sound.setMuted(!Sound.muted);
        saveMuted(Sound.muted);
        this.refreshSound();
        Sound.play('tap');
    }

    private openHelp(): void {
        if (this.helpModal) return;
        Sound.play('tap');
        const modal = makeNode(this.node, 'Help', 0, 0, 720, 1280);
        this.helpModal = modal;
        const op = opacityOf(modal, 0);
        const dimNode = makeNode(modal, 'Dim', 0, 0, 720, 1280);
        const dim = dimNode.addComponent(Graphics);
        dim.fillColor = rgba(0x03010A, 228);
        dim.rect(-1200, -1800, 2400, 3600);
        dim.fill();
        dimNode.on(Node.EventType.TOUCH_END, () => this.closeHelp());
        dimNode.addComponent(BlockInputEvents);

        glowNode(modal, 0, 0, 360, 0x6A34FF, 1.0);

        const card = makeNode(modal, 'Card', 0, 0, 596, 610);
        const cg = card.addComponent(Graphics);
        cg.fillColor = rgba(0x010006, 90);
        cg.roundRect(-294, -320, 596, 610, 44);
        cg.fill();
        cg.fillColor = rgba(0x1B0F34, 250);
        cg.roundRect(-298, -305, 596, 610, 44);
        cg.fill();
        cg.fillColor = rgba(0xFFFFFF, 9);
        cg.roundRect(-292, 40, 584, 250, 38);
        cg.fill();
        cg.strokeColor = rgba(0xFFFFFF, 46);
        cg.lineWidth = 2;
        cg.roundRect(-296, -303, 592, 606, 43);
        cg.stroke();
        card.setScale(0.9, 0.9, 1);

        addText(card, '怎么玩', 0, 226, 44, 0xFFF9F0, { bold: true, width: 400, shadow: true });
        addText(card, '三个小规则，轻松上手', 0, 178, 21, 0xA69AC9, { width: 420 });

        const rows: Array<[number, string]> = [
            [92, '点击空格旁边的方块，它会自动滑入空格。'],
            [0, '贴着空格的整行 / 整列方块都可以连续滑动。'],
            [-92, '把所有数字从小到大排好，留出空格，\n就算通关！'],
        ];
        const hues = [C.coral, C.cyan, C.magenta];
        for (let i = 0; i < rows.length; i++) {
            const y = rows[i][0];
            const badge = makeNode(card, 'Step', -250, y, 46, 46);
            const bg = badge.addComponent(Graphics);
            bg.fillColor = rgba(hues[i], 255);
            bg.circle(0, 0, 23);
            bg.fill();
            bg.strokeColor = rgba(0xFFFFFF, 90);
            bg.lineWidth = 1.5;
            bg.circle(0, 0, 21);
            bg.stroke();
            addText(badge, String(i + 1), 0, 0, 24, 0xFFFFFF, { bold: true, width: 46, height: 46, shadow: true });
            addText(card, rows[i][1], 24, y, 20, 0xDCD2F4, {
                width: 404, align: 'left', wrap: true, lineHeight: 29, height: 84,
            });
        }
        addButton(card, 0, -228, 360, 88, '知道啦', 'primary', () => this.closeHelp(), { fontSize: 28 });
        addCircleButton(card, 252, 252, 56, 'close', () => this.closeHelp(), 0.85);
        addSparkle(card, -256, 252, 18, C.gold, 190);

        tween(op).to(0.2, { opacity: 255 }).start();
        tween(card).to(0.38, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }

    private closeHelp(): void {
        if (!this.helpModal) return;
        const modal = this.helpModal;
        this.helpModal = null;
        const op = modal.getComponent(UIOpacity);
        Sound.play('tap');
        if (op) tween(op).to(0.16, { opacity: 0 }).start();
        this.scheduleOnce(() => {
            if (modal && modal.isValid) modal.destroy();
        }, 0.2);
    }

    update(dt: number): void {
        if (!this.built) return;
        this.time += dt;
        const t = this.time;
        for (let i = 0; i < this.floaters.length; i++) {
            const f = this.floaters[i];
            if (!f.node.isValid) continue;
            const y = f.baseY + Math.sin(t * f.speed + f.phase) * f.amp;
            f.node.setPosition(f.node.position.x, y, 0);
            f.node.angle = f.baseAngle + Math.sin(t * f.speed * 0.8 + f.phase) * 5;
        }
        for (let i = 0; i < this.drifters.length; i++) {
            const d = this.drifters[i];
            if (!d.node.isValid) continue;
            d.node.setPosition(
                d.baseX + Math.sin(t * 0.24 + d.phase) * 16,
                d.baseY + Math.cos(t * 0.3 + d.phase * 1.3) * 20,
                0,
            );
            d.node.angle = d.baseAngle + Math.sin(t * 0.2 + d.phase) * 6;
        }
    }

    refresh(): void {
        this.refreshProgress();
        this.refreshSound();
    }

    onDestroy(): void {
        if (this.helpModal && this.helpModal.isValid) this.helpModal.destroy();
        Tween.stopAllByTarget(this.node);
        this.helpModal = null;
    }
}
