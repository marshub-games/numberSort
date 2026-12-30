import { _decorator, Color, Component, Game, Graphics, Node, UIOpacity, Vec3, game, view, tween } from 'cc';
import { GameLayer } from './GameLayer';
import { HomeLayer } from './HomeLayer';
import { LevelSelectLayer } from './LevelSelectLayer';
import { getLevel } from './Levels';
import { Sound } from './Sfx';
import { hasSeenTutorial, loadMuted, loadVolume, resetKlotskiTutorial, revisit } from './Store';
import { FH, FW, glowNode, killTweens, lerpHex, makeNode, opacityOf } from './UIKit';

const { ccclass } = _decorator;

interface DriftOrb {
    node: Node;
    base: Vec3;
    ampX: number;
    ampY: number;
    speed: number;
    phase: number;
}

@ccclass('Main')
export class Main extends Component {
    private stage: Node | null = null;
    private home: Node | null = null;
    private levels: Node | null = null;
    private game: Node | null = null;
    private activeNode: Node | null = null;
    private busy = false;
    private orbs: DriftOrb[] = [];
    private time = 0;

    onLoad(): void {
        Sound.setMuted(loadMuted());
        Sound.setVolume(loadVolume());
        Sound.initialize(this.node);
        game.on(Game.EVENT_HIDE, this.onAppHide, this);
        game.on(Game.EVENT_SHOW, this.onAppShow, this);
        this.buildBackground();
        this.buildStage();
        this.openHome(false);
        if (!hasSeenTutorial()) this.openTutorial();
        revisit.show();
    }

    private buildStage(): void {
        const vis = view.getVisibleSize();
        const scale = Math.min(vis.height / FH, vis.width / FW);
        const stage = makeNode(this.node, 'Stage', 0, 0, FW, FH);
        stage.setScale(scale, scale, 1);
        this.stage = stage;
    }

    private buildBackground(): void {
        const vis = view.getVisibleSize();
        const bg = makeNode(this.node, 'Backdrop', 0, 0, vis.width, vis.height);
        bg.setSiblingIndex(0);
        const g = bg.addComponent(Graphics);

        const W = Math.max(1400, vis.width + 800);
        const H = Math.max(2200, vis.height + 900);
        const steps = 34;
        const stops: Array<[number, number]> = [
            [0, 0x04020C],
            [0.28, 0x0A0619],
            [0.58, 0x12082C],
            [0.82, 0x1D0F3D],
            [1, 0x2A1349],
        ];
        const sample = (t: number): number => {
            for (let i = 1; i < stops.length; i++) {
                if (t <= stops[i][0]) {
                    const a = stops[i - 1];
                    const b = stops[i];
                    const k = (t - a[0]) / (b[0] - a[0]);
                    return lerpHex(a[1], b[1], k);
                }
            }
            return stops[stops.length - 1][1];
        };
        const bandH = H / steps;
        for (let i = 0; i < steps; i++) {
            const t = i / (steps - 1);
            const c = sample(t);
            g.fillColor = new Color((c >> 16) & 255, (c >> 8) & 255, c & 255, 255);
            g.rect(-W / 2, -H / 2 + i * bandH, W, bandH + 1.5);
            g.fill();
        }

        const orbDefs: Array<[number, number, number, number, number, number, number]> = [
            [-268, 486, 350, 0x6A34FF, 1.15, 0.3, 0.4],
            [312, 342, 300, 0x2D7CF0, 0.75, 0.34, 0.5],
            [-338, -408, 380, 0xFF3D7D, 0.7, 0.27, 0.36],
            [264, -566, 330, 0x7B3BE8, 0.85, 0.36, 0.44],
            [24, 54, 430, 0x35126F, 0.9, 0.22, 0.3],
            [10, -660, 300, 0x1FB7C9, 0.4, 0.4, 0.5],
        ];
        for (let i = 0; i < orbDefs.length; i++) {
            const [x, y, radius, hex, strength] = orbDefs[i];
            const orb = glowNode(bg, x, y, radius, hex, strength);
            const phase = i * 1.7;
            this.orbs.push({
                node: orb,
                base: new Vec3(x, y, 0),
                ampX: 16 + (i % 3) * 8,
                ampY: 22 + (i % 2) * 10,
                speed: 0.18 + i * 0.03,
                phase,
            });
        }

        const stars = makeNode(bg, 'Stars', 0, 0, 0, 0);
        const sg = stars.addComponent(Graphics);
        const starCount = 70;
        for (let i = 0; i < starCount; i++) {
            const x = Math.random() * W - W / 2;
            const y = Math.random() * H - H / 2;
            const r = 0.9 + Math.random() * 1.8;
            const a = 24 + Math.floor(Math.random() * 80);
            sg.fillColor = new Color(233, 224, 255, a);
            sg.circle(x, y, r);
            sg.fill();
        }
        for (let i = 0; i < 7; i++) {
            const x = Math.random() * vis.width - vis.width / 2;
            const y = Math.random() * vis.height - vis.height / 2;
            sg.fillColor = new Color(255, 242, 203, 150);
            sg.moveTo(x, y + 5);
            sg.lineTo(x + 1.4, y + 1.4);
            sg.lineTo(x + 5, y);
            sg.lineTo(x + 1.4, y - 1.4);
            sg.lineTo(x, y - 5);
            sg.lineTo(x - 1.4, y - 1.4);
            sg.lineTo(x - 5, y);
            sg.lineTo(x - 1.4, y + 1.4);
            sg.close();
            sg.fill();
        }

        const dust = makeNode(bg, 'Dust', 0, 0, 0, 0);
        for (let i = 0; i < 7; i++) {
            const x = (Math.random() - 0.5) * Math.min(vis.width, 760);
            const y = (Math.random() - 0.5) * Math.min(vis.height, 1200);
            const d = makeNode(dust, 'Mote', x, y, 10, 10);
            const dg = d.addComponent(Graphics);
            dg.fillColor = new Color(243, 235, 255, 90);
            dg.circle(0, 0, 1.8 + Math.random() * 1.4);
            dg.fill();
            const op = opacityOf(d, 30 + Math.floor(Math.random() * 40));
            const drift = 50 + Math.random() * 60;
            const dur = 5 + Math.random() * 4;
            tween(d)
                .to(dur, { position: new Vec3(x + 14, y + drift, 0) }, { easing: 'sineInOut' })
                .to(dur, { position: new Vec3(x, y, 0) }, { easing: 'sineInOut' })
                .union()
                .repeatForever()
                .start();
            tween(op).to(dur * 0.7, { opacity: 80 }).to(dur * 0.7, { opacity: 24 }).union().repeatForever().start();
        }
    }

    private ensureHome(): Node {
        if (!this.stage) throw new Error('stage missing');
        if (!this.home) {
            const node = makeNode(this.stage, 'Home', 0, 0, FW, FH);
            const layer = node.addComponent(HomeLayer);
            layer.build(() => this.openLevels(), () => this.openTutorial());
            this.home = node;
        }
        return this.home;
    }

    private openTutorial(): void {
        if (!this.stage || this.busy) return;
        resetKlotskiTutorial();
        this.openGame(1, true);
    }

    private ensureLevels(): Node {
        if (!this.stage) throw new Error('stage missing');
        if (!this.levels) {
            const node = makeNode(this.stage, 'Levels', 0, 0, FW, FH);
            const layer = node.addComponent(LevelSelectLayer);
            layer.build({
                onBack: () => this.openHome(),
                onSelect: (id) => this.openGame(id),
            });
            this.levels = node;
        }
        return this.levels;
    }

    private openHome(animated = true): void {
        if (!this.stage || (animated && this.busy)) return;
        Sound.playMusic('home');
        if (animated) this.setBusy();
        const home = this.ensureHome();
        const layer = home.getComponent(HomeLayer);
        if (layer) layer.refresh();
        if (animated) {
            this.transitionTo(home);
        } else {
            home.active = true;
            home.setScale(1, 1, 1);
            opacityOf(home, 255);
            this.activeNode = home;
        }
    }

    private openLevels(): void {
        if (!this.stage || this.busy) return;
        Sound.playMusic('levels');
        if (this.activeNode === this.home) Sound.play('page');
        this.setBusy();
        const levels = this.ensureLevels();
        this.transitionTo(levels);
        const layer = levels.getComponent(LevelSelectLayer);
        if (layer) layer.refresh();
    }

    private openGame(levelId: number, tutorial = false): void {
        if (!this.stage || this.busy) return;
        this.setBusy();
        Sound.playMusic('game');
        Sound.play('start');
        const node = makeNode(this.stage, 'Game', 0, 0, FW, FH);
        const layer = node.addComponent(GameLayer);
        layer.build(getLevel(levelId), {
            onExit: () => this.openLevels(),
            onNext: (id) => this.openGame(id),
        }, tutorial || !hasSeenTutorial(!!getLevel(levelId).layout));
        this.game = node;
        this.transitionTo(node);
    }

    private setBusy(): void {
        this.busy = true;
        this.scheduleOnce(() => { this.busy = false; }, 0.32);
    }

    private transitionTo(target: Node): void {
        const old = this.activeNode;
        if (old && old !== target) {
            const op = old.getComponent(UIOpacity) ?? opacityOf(old, 255);
            tween(op).to(0.2, { opacity: 0 }).start();
            tween(old).to(0.22, { scale: new Vec3(0.96, 0.96, 1) }, { easing: 'quadIn' }).start();
            this.scheduleOnce(() => {
                if (!old.isValid) return;
                killTweens(old);
                if (old === this.home || old === this.levels) {
                    old.active = false;
                    old.setScale(1, 1, 1);
                    opacityOf(old, 255);
                } else {
                    old.destroy();
                    if (this.game === old) this.game = null;
                }
            }, 0.24);
        }

        target.active = true;
        target.setScale(0.96, 0.96, 1);
        const op = opacityOf(target, 0);
        tween(op).to(0.26, { opacity: 255 }).start();
        tween(target).to(0.38, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        this.activeNode = target;
    }

    update(dt: number): void {
        Sound.update(dt);
        this.time += dt;
        if (this.orbs.length === 0) return;
        const t = this.time;
        for (let i = 0; i < this.orbs.length; i++) {
            const o = this.orbs[i];
            if (!o.node.isValid) continue;
            o.node.setPosition(
                o.base.x + Math.sin(t * o.speed + o.phase) * o.ampX,
                o.base.y + Math.cos(t * o.speed * 0.83 + o.phase * 1.2) * o.ampY,
                0,
            );
        }
    }

    private onAppHide(): void { revisit.hide(); Sound.setHidden(true); }

    private onAppShow(): void { Sound.setHidden(false); revisit.show(); }

    onDestroy(): void {
        revisit.hide();
        game.off(Game.EVENT_HIDE, this.onAppHide, this);
        game.off(Game.EVENT_SHOW, this.onAppShow, this);
        Sound.dispose();
    }
}
