import {
    _decorator, BlockInputEvents, Color, Component, Graphics, Label, Node, Tween, UIOpacity, Vec3, tween,
} from 'cc';
import { Sound } from './Sfx';
import { saveMuted, saveVolume } from './Store';
import { LEVEL_COUNT } from './Levels';
import {
    C, addButton, addCircleButton, addCircleTextButton, addGlass, addSparkle, addText, drawIcon,
    glowNode, makeNode, opacityOf, paintTile, addTileNumber, rgba,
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
    private soundIconNode: Node | null = null;
    private volumeLabel: Label | null = null;
    private helpModal: Node | null = null;
    private time = 0;
    private built = false;

    build(onPlay: () => void): void {
        this.onPlay = onPlay;
        this.buildDecor();
        this.buildLogo();
        this.buildHero();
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
        const badge = addGlass(this.node, 0, 566, 286, 50, 25, 12, 30);
        addSparkle(badge, -96, 0, 17, C.gold, 220);
        addText(badge, '益 智 · 拼 图', 12, 0, 21, 0xD9CBFF, { bold: true, width: 190, spacing: 2 }, 235);
        addSparkle(badge, 102, 2, 13, C.violet, 220);

        const accent = addText(this.node, '数字排序', 0, 437, 100, 0x8B3DFF, { bold: true, width: 680 });
        opacityOf(accent.node, 220);
        const title = addText(this.node, '数字排序', 0, 451, 100, 0xFFFAF3, { bold: true, width: 680, shadow: true });
        title.node.setScale(1.001, 1.001, 1);

        addText(this.node, 'NUMBER SORT', 0, 378, 26, 0xB8A7EC, { width: 600, spacing: 12, bold: true }, 235);

        const line = makeNode(this.node, 'LogoLine', 0, 338, 190, 14);
        const g = line.addComponent(Graphics);
        for (let i = 0; i < 10; i++) {
            const t = i / 9;
            g.fillColor = new Color(
                Math.round(255 + (52 - 255) * t),
                Math.round(120 + (216 - 120) * t),
                Math.round(160 + (224 - 160) * t),
                Math.round(220 * Math.sin(Math.PI * Math.min(1, t * 1.3))),
            );
            g.roundRect(-95 + i * 19, -3, 14, 6, 3);
            g.fill();
        }
    }

    private buildHero(): void {
        glowNode(this.node, 0, 204, 330, 0x7A4DFF, 1.0);
        glowNode(this.node, -158, 156, 140, 0xFF7B54, 0.7);
        glowNode(this.node, 178, 246, 150, 0x2FD3C8, 0.55);

        const tiles: Array<[number, number, number, number]> = [
            [-172, 200, 146, 9],
            [2, 226, 158, -7],
            [178, 197, 140, 12],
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

        addSparkle(this.node, -262, 282, 24, 0xFFE9A3, 210);
        addSparkle(this.node, 262, 130, 17, 0xFFFFFF, 180);
        addSparkle(this.node, 100, 312, 13, 0xFFD36A, 170);
        addSparkle(this.node, -96, 90, 19, 0x9FE9FF, 130);
    }

    private buildActions(): void {
        const soundButton = addCircleButton(this.node, -300, 600, 80, 'sound', () => this.toggleSound(), 1.15);
        this.soundIconNode = soundButton.getChildByName('Icon');
        this.refreshSound();

        const volumeButton = addCircleTextButton(this.node, 300, 600, 80,
            `${Math.round(Sound.volume * 100)}%`, () => {
                const steps = [0.25, 0.5, 0.75, 1];
                const next = steps.find((value) => value > Sound.volume + 0.01) ?? steps[0];
                Sound.setVolume(next);
                saveVolume(next);
                if (this.volumeLabel) this.volumeLabel.string = `${Math.round(next * 100)}%`;
                Sound.play('tap');
            }, 20);
        this.volumeLabel = volumeButton.getComponentInChildren(Label);
        addText(this.node, '音量', 300, 542, 18, 0xA99DD0, { width: 90 });

        addCircleTextButton(this.node, -300, 500, 80, '?', () => this.openHelp(), 40);

        addButton(this.node, 0, -380, 600, 124, '选择关卡', 'primary', () => {
            if (this.onPlay) this.onPlay();
        }, { fontSize: 42 });
    }

    private buildFooter(): void {
        addText(this.node, `点击进入关卡，挑战 ${LEVEL_COUNT} 张滑动地图`, 0, -492, 24, 0x8A80B0, { width: 640 });
        addText(this.node, `NUMBER SORT  ·  ${LEVEL_COUNT} LEVELS`, 0, -590, 17, 0x5D5480, { width: 500, spacing: 3 }, 220);
    }

    private refreshSound(): void {
        if (!this.soundIconNode) return;
        const g = this.soundIconNode.getComponent(Graphics);
        if (!g) return;
        g.clear();
        drawIcon(g, Sound.muted ? 'mute' : 'sound', rgba(0xF2ECFF), 1.15);
    }

    private toggleSound(): void {
        Sound.setMuted(!Sound.muted);
        saveMuted(Sound.muted);
        this.refreshSound();
        if (!Sound.muted) Sound.play('tap');
    }

    private openHelp(): void {
        if (this.helpModal) return;
        Sound.play('open');
        Sound.setDucked(true);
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

        glowNode(modal, 0, 0, 390, 0x6A34FF, 1.0);

        const card = makeNode(modal, 'Card', 0, 0, 640, 640);
        const cg = card.addComponent(Graphics);
        cg.fillColor = rgba(0x010006, 90);
        cg.roundRect(-316, -334, 640, 640, 46);
        cg.fill();
        cg.fillColor = rgba(0x1B0F34, 250);
        cg.roundRect(-320, -320, 640, 640, 46);
        cg.fill();
        cg.fillColor = rgba(0xFFFFFF, 9);
        cg.roundRect(-312, 40, 624, 260, 40);
        cg.fill();
        cg.strokeColor = rgba(0xFFFFFF, 46);
        cg.lineWidth = 2;
        cg.roundRect(-318, -318, 636, 636, 45);
        cg.stroke();
        card.setScale(0.9, 0.9, 1);

        addText(card, '怎么玩', 0, 238, 48, 0xFFF9F0, { bold: true, width: 440, shadow: true });
        addText(card, '三个小规则，轻松上手', 0, 186, 22, 0xA69AC9, { width: 460 });

        const rows: Array<[number, string]> = [
            [96, '点击或拖动方块，将它滑入旁边的空位。'],
            [0, '小方块可连续滑动；1×2 / 2×2 大块一次滑一格。'],
            [-96, '把所有数字从小到大排好，留出空格，\n就算通关！'],
        ];
        const hues = [C.coral, C.cyan, C.magenta];
        for (let i = 0; i < rows.length; i++) {
            const y = rows[i][0];
            const badge = makeNode(card, 'Step', -264, y, 52, 52);
            const bg = badge.addComponent(Graphics);
            bg.fillColor = rgba(hues[i], 255);
            bg.circle(0, 0, 26);
            bg.fill();
            bg.strokeColor = rgba(0xFFFFFF, 90);
            bg.lineWidth = 1.5;
            bg.circle(0, 0, 24);
            bg.stroke();
            addText(badge, String(i + 1), 0, 0, 27, 0xFFFFFF, { bold: true, width: 52, height: 52, shadow: true });
            addText(card, rows[i][1], 26, y, 22, 0xDCD2F4, {
                width: 440, align: 'left', wrap: true, lineHeight: 32, height: 92,
            });
        }
        addButton(card, 0, -240, 400, 94, '知道啦', 'primary', () => this.closeHelp(), { fontSize: 31 });
        addCircleButton(card, 274, 266, 60, 'close', () => this.closeHelp(), 0.9);
        addSparkle(card, -276, 266, 18, C.gold, 190);

        tween(op).to(0.2, { opacity: 255 }).start();
        tween(card).to(0.38, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }

    private closeHelp(): void {
        if (!this.helpModal) return;
        const modal = this.helpModal;
        this.helpModal = null;
        const op = modal.getComponent(UIOpacity);
        Sound.play('close');
        Sound.setDucked(false);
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
        this.refreshSound();
    }

    onDestroy(): void {
        if (this.helpModal && this.helpModal.isValid) this.helpModal.destroy();
        Tween.stopAllByTarget(this.node);
        this.helpModal = null;
    }
}
