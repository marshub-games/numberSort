import {
    Color,
    EventTouch,
    Graphics,
    Label,
    Layers,
    Node,
    Tween,
    UIOpacity,
    UITransform,
    Vec2,
    Vec3,
    tween,
} from 'cc';
import { Sound } from './Sfx';

export const FW = 720;
export const FH = 1280;

export const C = {
    ink: 0x07030F,
    text: 0xF4EEFF,
    textDim: 0xA99DD0,
    textFaint: 0x736A97,
    violet: 0x7A4DFF,
    cyan: 0x39D8E0,
    magenta: 0xFF4D8D,
    coral: 0xFF8A63,
    gold: 0xFFD36A,
};

export function rgba(hex: number, alpha = 255): Color {
    return new Color((hex >> 16) & 255, (hex >> 8) & 255, hex & 255, alpha);
}

export function withAlpha(color: Color, alpha: number): Color {
    return new Color(color.r, color.g, color.b, alpha);
}

export function hsl(h: number, s: number, l: number, a = 255): Color {
    h = ((h % 360) + 360) % 360;
    const S = s / 100;
    const L = l / 100;
    const c = (1 - Math.abs(2 * L - 1)) * S;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = L - c / 2;
    let r = 0;
    let g = 0;
    let b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return new Color(Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255), a);
}

export function lerpHex(a: number, b: number, t: number): number {
    const ar = (a >> 16) & 255;
    const ag = (a >> 8) & 255;
    const ab = a & 255;
    const br = (b >> 16) & 255;
    const bg = (b >> 8) & 255;
    const bb = b & 255;
    const r = Math.round(ar + (br - ar) * t);
    const g = Math.round(ag + (bg - ag) * t);
    const bch = Math.round(ab + (bb - ab) * t);
    return (r << 16) | (g << 8) | bch;
}

export function tileHue(value: number, maxValue = 15): number {
    return 341 - ((value - 1) / Math.max(1, maxValue - 1)) * 141;
}

export function makeNode(parent: Node, name: string, x = 0, y = 0, w = 0, h = 0): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    n.addComponent(UITransform).setContentSize(w, h);
    parent.addChild(n);
    n.setPosition(x, y, 0);
    return n;
}

export function uiSize(node: Node): UITransform {
    return node.getComponent(UITransform)!;
}

export function opacityOf(node: Node, value = 255): UIOpacity {
    let op = node.getComponent(UIOpacity);
    if (!op) op = node.addComponent(UIOpacity);
    op.opacity = value;
    return op;
}

export function killTweens(root: Node): void {
    if (!root || !root.isValid) return;
    Tween.stopAllByTarget(root);
    const children = root.children;
    if (!children) return;
    for (let i = children.length - 1; i >= 0; i--) {
        const child = children[i];
        if (child && child.isValid) killTweens(child);
    }
}

export interface TextOpts {
    bold?: boolean;
    width?: number;
    height?: number;
    align?: 'left' | 'center' | 'right';
    spacing?: number;
    shadow?: boolean;
    outline?: boolean;
    wrap?: boolean;
    lineHeight?: number;
}

export function addText(
    parent: Node,
    value: string,
    x: number,
    y: number,
    size: number,
    hex: number,
    opts: TextOpts = {},
    alpha = 255,
): Label {
    const w = opts.width ?? Math.max(size * 8, 220);
    const h = opts.height ?? Math.round(size * 1.6);
    const n = makeNode(parent, 'Text', x, y, w, h);
    const l = n.addComponent(Label);
    l.string = value;
    l.fontSize = size;
    l.lineHeight = opts.lineHeight ?? Math.round(size * 1.35);
    l.useSystemFont = true;
    l.fontFamily = 'Arial';
    l.isBold = opts.bold ?? false;
    l.horizontalAlign = opts.align === 'left'
        ? Label.HorizontalAlign.LEFT
        : opts.align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER;
    l.verticalAlign = Label.VerticalAlign.CENTER;
    l.color = rgba(hex, alpha);
    l.spacingX = opts.spacing ?? 0;
    l.enableWrapText = !!opts.wrap;
    l.overflow = opts.wrap ? Label.Overflow.CLAMP : Label.Overflow.SHRINK;
    if (opts.shadow) {
        l.enableShadow = true;
        l.shadowColor = rgba(0x05010C, 140);
        l.shadowOffset = new Vec2(0, -4);
        l.shadowBlur = 8;
    }
    if (opts.outline) {
        l.enableOutline = true;
        l.outlineColor = rgba(0x140826, 160);
        l.outlineWidth = 2;
    }
    return l;
}

export function setText(label: Label, value: string): void {
    if (label.string !== value) label.string = value;
}

export function graphicsNode(parent: Node, name: string, x = 0, y = 0, w = 0, h = 0): { node: Node; g: Graphics } {
    const n = makeNode(parent, name, x, y, w, h);
    return { node: n, g: n.addComponent(Graphics) };
}

export function glowNode(parent: Node, x: number, y: number, radius: number, hex: number, strength = 1): Node {
    const n = makeNode(parent, 'Glow', x, y, radius * 2, radius * 2);
    const g = n.addComponent(Graphics);
    const steps = 16;
    const a = Math.min(9, Math.round(3.4 * strength));
    for (let i = steps; i >= 1; i--) {
        g.fillColor = rgba(hex, a);
        g.circle(0, 0, radius * (i / steps));
        g.fill();
    }
    return n;
}

export function addGlass(
    parent: Node,
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    fillAlpha = 10,
    strokeAlpha = 26,
    shadow = true,
): Node {
    const n = makeNode(parent, 'Glass', x, y, w, h);
    const g = n.addComponent(Graphics);
    if (shadow) {
        g.fillColor = rgba(0x02010A, 45);
        g.roundRect(-w / 2 + 2, -h / 2 - 10, w, h, radius);
        g.fill();
    }
    g.fillColor = rgba(0xFFFFFF, fillAlpha);
    g.roundRect(-w / 2, -h / 2, w, h, radius);
    g.fill();
    g.fillColor = rgba(0xFFFFFF, 5);
    g.roundRect(-w / 2 + 4, 2, w - 8, h / 2 - 6, Math.max(6, radius - 4));
    g.fill();
    g.strokeColor = rgba(0xFFFFFF, strokeAlpha);
    g.lineWidth = 1.5;
    g.roundRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, radius - 1);
    g.stroke();
    return n;
}

export type IconName = 'play' | 'back' | 'refresh' | 'sound' | 'mute' | 'close' | 'star' | 'lock';

export function drawIcon(g: Graphics, icon: IconName, color: Color, s = 1): void {
    g.strokeColor = color;
    g.fillColor = color;
    const lw = 3.6 * s;
    switch (icon) {
        case 'play': {
            g.moveTo(-7 * s, -11.5 * s);
            g.lineTo(13 * s, 0);
            g.lineTo(-7 * s, 11.5 * s);
            g.close();
            g.fill();
            break;
        }
        case 'back': {
            g.moveTo(4.5 * s, -11 * s);
            g.lineTo(-6 * s, 0);
            g.lineTo(4.5 * s, 11 * s);
            g.lineWidth = 4.6 * s;
            g.stroke();
            break;
        }
        case 'close': {
            g.moveTo(-9 * s, -9 * s);
            g.lineTo(9 * s, 9 * s);
            g.moveTo(9 * s, -9 * s);
            g.lineTo(-9 * s, 9 * s);
            g.lineWidth = 4.2 * s;
            g.stroke();
            break;
        }
        case 'refresh': {
            g.moveTo(11.5 * s, 1.5 * s);
            g.arc(0, 0, 11.5 * s, 0.13, 4.6, false);
            g.lineWidth = lw;
            g.stroke();
            g.moveTo(13.5 * s, 9 * s);
            g.lineTo(12 * s, 0.5 * s);
            g.lineTo(4.5 * s, 5 * s);
            g.close();
            g.fill();
            break;
        }
        case 'sound':
        case 'mute': {
            g.moveTo(-10 * s, -4.5 * s);
            g.lineTo(-4.5 * s, -4.5 * s);
            g.lineTo(2 * s, -10.5 * s);
            g.lineTo(2 * s, 10.5 * s);
            g.lineTo(-4.5 * s, 4.5 * s);
            g.lineTo(-10 * s, 4.5 * s);
            g.close();
            g.fill();
            if (icon === 'sound') {
                g.lineWidth = 2.6 * s;
                g.arc(2 * s, 0, 5.5 * s, -0.75, 0.75, false);
                g.stroke();
                g.arc(2 * s, 0, 9.5 * s, -0.75, 0.75, false);
                g.stroke();
            } else {
                g.lineWidth = 3.2 * s;
                g.moveTo(5.5 * s, -5 * s);
                g.lineTo(12.5 * s, 5 * s);
                g.moveTo(12.5 * s, -5 * s);
                g.lineTo(5.5 * s, 5 * s);
                g.stroke();
            }
            break;
        }
        case 'star': {
            const pts: Vec2[] = [];
            for (let i = 0; i < 10; i++) {
                const r = i % 2 === 0 ? 11 * s : 4.6 * s;
                const a = Math.PI / 2 + (i * Math.PI) / 5;
                pts.push(new Vec2(Math.cos(a) * r, Math.sin(a) * r));
            }
            g.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
            g.close();
            g.fill();
            break;
        }
        case 'lock': {
            g.strokeColor = color;
            g.lineWidth = 2.4 * s;
            g.circle(0, 3.5 * s, 5.5 * s);
            g.stroke();
            g.fillColor = color;
            g.roundRect(-7.5 * s, -9 * s, 15 * s, 12 * s, 3 * s);
            g.fill();
            g.fillColor = rgba(0x1B1033);
            g.circle(0, -3 * s, 1.7 * s);
            g.fill();
            break;
        }
    }
}

export interface ButtonOpts {
    icon?: IconName;
    iconColor?: number;
    fontSize?: number;
    textOffsetX?: number;
    bold?: boolean;
}

export type ButtonStyle = 'primary' | 'ghost' | 'gold';

function paintButton(g: Graphics, w: number, h: number, radius: number, style: ButtonStyle): void {
    if (style === 'primary') {
        g.strokeColor = rgba(0xFF4D8D, 42);
        g.lineWidth = 20;
        g.roundRect(-w / 2 - 9, -h / 2 - 12, w + 18, h + 18, radius + 9);
        g.stroke();
        g.fillColor = rgba(0x4E0728, 90);
        g.roundRect(-w / 2 + 2, -h / 2 - 12, w, h, radius);
        g.fill();
        g.fillColor = rgba(0xC12A63, 255);
        g.roundRect(-w / 2, -h / 2, w, h, radius);
        g.fill();
        g.fillColor = rgba(0xF5476F, 255);
        g.roundRect(-w / 2 + 3, -h / 2 + 3, w - 6, h * 0.72, Math.max(6, radius - 3));
        g.fill();
        g.fillColor = rgba(0xFF8B6B, 255);
        g.roundRect(-w / 2 + 7, -h / 2 + h * 0.44, w - 14, h * 0.53, Math.max(6, radius - 7));
        g.fill();
        g.fillColor = rgba(0xFFFFFF, 38);
        g.roundRect(-w / 2 + 13, -h / 2 + 10, w - 26, h * 0.22, 12);
        g.fill();
        g.strokeColor = rgba(0xFFFFFF, 70);
        g.lineWidth = 2;
        g.roundRect(-w / 2 + 1.5, -h / 2 + 1.5, w - 3, h - 3, radius - 1);
        g.stroke();
    } else if (style === 'gold') {
        g.strokeColor = rgba(0xFFC34D, 60);
        g.lineWidth = 16;
        g.roundRect(-w / 2 - 7, -h / 2 - 9, w + 14, h + 14, radius + 7);
        g.stroke();
        g.fillColor = rgba(0x6B3E05, 80);
        g.roundRect(-w / 2 + 2, -h / 2 - 10, w, h, radius);
        g.fill();
        g.fillColor = rgba(0xEAA22A, 255);
        g.roundRect(-w / 2, -h / 2, w, h, radius);
        g.fill();
        g.fillColor = rgba(0xFFD25C, 255);
        g.roundRect(-w / 2 + 4, 0, w - 8, h / 2 - 3, Math.max(6, radius - 4));
        g.fill();
    } else {
        g.fillColor = rgba(0x02010A, 50);
        g.roundRect(-w / 2 + 2, -h / 2 - 9, w, h, radius);
        g.fill();
        g.fillColor = rgba(0xFFFFFF, 9);
        g.roundRect(-w / 2, -h / 2, w, h, radius);
        g.fill();
        g.fillColor = rgba(0xFFFFFF, 6);
        g.roundRect(-w / 2 + 4, 2, w - 8, h / 2 - 6, Math.max(6, radius - 4));
        g.fill();
        g.strokeColor = rgba(0xFFFFFF, 30);
        g.lineWidth = 1.5;
        g.roundRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, radius - 1);
        g.stroke();
    }
}

export function addButton(
    parent: Node,
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    style: ButtonStyle,
    onTap: () => void,
    opts: ButtonOpts = {},
): Node {
    const radius = Math.min(h * 0.34, w * 0.34);
    const n = makeNode(parent, 'Button', x, y, w, h);
    const g = n.addComponent(Graphics);
    paintButton(g, w, h, radius, style);

    const textColor = style === 'gold' ? 0x4A2600 : 0xFFFFFF;
    const iconHex = opts.iconColor ?? (style === 'gold' ? 0x4A2600 : 0xFFFFFF);
    if (opts.icon) {
        const isz = Math.round(h * 0.42);
        const iconNode = makeNode(n, 'Icon', -w / 2 + Math.max(isz * 0.75, 44), 0, isz, isz);
        const ig = iconNode.addComponent(Graphics);
        drawIcon(ig, opts.icon, rgba(iconHex), Math.max(0.8, isz / 40));
    }
    const label = addText(
        n,
        title,
        opts.textOffsetX ?? (opts.icon ? 22 : 0),
        0,
        opts.fontSize ?? Math.round(h * 0.34),
        textColor,
        { bold: opts.bold ?? true, width: w - (opts.icon ? 90 : 24), shadow: style === 'primary' },
    );

    let pressed = false;
    n.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
        e.propagationStopped = true;
        pressed = true;
        Tween.stopAllByTarget(n);
        tween(n).to(0.07, { scale: new Vec3(0.94, 0.94, 1) }).start();
    });
    const release = (fire: boolean) => {
        if (!pressed) return;
        pressed = false;
        Tween.stopAllByTarget(n);
        tween(n).to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        if (fire) {
            Sound.play('tap');
            onTap();
        }
        Tween.stopAllByTarget(label.node);
    };
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        release(true);
    });
    n.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => {
        e.propagationStopped = true;
        release(false);
    });
    return n;
}

function paintRoundButton(g: Graphics, diameter: number): void {
    g.fillColor = rgba(0x02010A, 50);
    g.circle(0, -8, diameter / 2);
    g.fill();
    g.fillColor = rgba(0xFFFFFF, 12);
    g.circle(0, 0, diameter / 2);
    g.fill();
    g.fillColor = rgba(0xFFFFFF, 6);
    g.circle(0, diameter * 0.12, diameter * 0.44);
    g.fill();
    g.strokeColor = rgba(0xFFFFFF, 38);
    g.lineWidth = 1.5;
    g.circle(0, 0, diameter / 2 - 1);
    g.stroke();
}

function bindRoundButtonPress(n: Node, onTap: () => void): void {
    let pressed = false;
    n.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
        e.propagationStopped = true;
        pressed = true;
        Tween.stopAllByTarget(n);
        tween(n).to(0.07, { scale: new Vec3(0.92, 0.92, 1) }).start();
    });
    const release = (fire: boolean) => {
        if (!pressed) return;
        pressed = false;
        Tween.stopAllByTarget(n);
        tween(n).to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        if (fire) {
            Sound.play('tap');
            onTap();
        }
    };
    n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        release(true);
    });
    n.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => {
        e.propagationStopped = true;
        release(false);
    });
}

export function addCircleButton(
    parent: Node,
    x: number,
    y: number,
    diameter: number,
    icon: IconName,
    onTap: () => void,
    iconScale = 1,
): Node {
    const n = makeNode(parent, 'RoundButton', x, y, diameter, diameter);
    paintRoundButton(n.addComponent(Graphics), diameter);
    const ig = makeNode(n, 'Icon', 0, 0, 40, 40).addComponent(Graphics);
    drawIcon(ig, icon, rgba(0xF2ECFF), iconScale);
    bindRoundButtonPress(n, onTap);
    return n;
}

export function addCircleTextButton(
    parent: Node,
    x: number,
    y: number,
    diameter: number,
    text: string,
    onTap: () => void,
    fontSize?: number,
): Node {
    const n = makeNode(parent, 'RoundTextButton', x, y, diameter, diameter);
    paintRoundButton(n.addComponent(Graphics), diameter);
    addText(n, text, 0, -2, fontSize ?? Math.round(diameter * 0.5), 0xF7F1FF, {
        bold: true,
        width: diameter,
        height: diameter,
        shadow: true,
    });
    bindRoundButtonPress(n, onTap);
    return n;
}

interface TileTones {
    glow: Color;
    rim: Color;
    bottom: Color;
    body: Color;
    cap: Color;
    top: Color;
}

function tones(value: number, maxValue: number): TileTones {
    const h = tileHue(value, maxValue);
    return {
        glow: hsl(h, 96, 66),
        rim: hsl(h, 66, 26),
        bottom: hsl(h, 64, 38),
        body: hsl(h, 74, 50),
        cap: hsl(h, 86, 62),
        top: hsl(h, 92, 71),
    };
}

export function paintTile(g: Graphics, size: number, value: number, placed: boolean, maxValue = 15): void {
    const s = size;
    const r = size * 0.23;
    const t = tones(value, maxValue);

    if (placed) {
        g.strokeColor = withAlpha(t.glow, 80);
        g.lineWidth = 5;
        g.roundRect(-s / 2 - 2, -s / 2 - 2, s + 4, s + 4, r + 2);
        g.stroke();
    }

    const shadows: Array<[number, number]> = [[-15, 14], [-10, 18], [-5, 24]];
    for (let i = 0; i < shadows.length; i++) {
        g.fillColor = new Color(3, 1, 12, shadows[i][1]);
        g.roundRect(-s / 2 + 2, -s / 2 + shadows[i][0], s, s, r);
        g.fill();
    }

    g.fillColor = t.rim;
    g.roundRect(-s / 2, -s / 2, s, s, r);
    g.fill();
    g.fillColor = t.bottom;
    g.roundRect(-s / 2 + 3, -s / 2 + 3, s - 6, s - 6, r - 2);
    g.fill();
    g.fillColor = t.body;
    g.roundRect(-s / 2 + 4, -s / 2 + 4, s - 8, s * 0.60, r - 3);
    g.fill();
    g.fillColor = t.cap;
    g.roundRect(-s / 2 + 7, -s / 2 + s * 0.34, s - 14, s * 0.48, r - 5);
    g.fill();
    g.fillColor = t.top;
    g.roundRect(-s / 2 + 10, -s / 2 + s * 0.57, s - 20, s * 0.28, r - 7);
    g.fill();
    g.fillColor = rgba(0xFFFFFF, 34);
    g.roundRect(-s / 2 + 15, s / 2 - 12 - s * 0.16, s - 30, s * 0.16, s * 0.08);
    g.fill();

    g.strokeColor = rgba(0xFFFFFF, placed ? 155 : 92);
    g.lineWidth = 2;
    g.roundRect(-s / 2 + 1.5, -s / 2 + 1.5, s - 3, s - 3, r - 1);
    g.stroke();
    g.strokeColor = new Color(0, 0, 0, 60);
    g.lineWidth = 3;
    g.roundRect(-s / 2 + 6, -s / 2 + 6, s - 12, s - 12, r - 5);
    g.stroke();
}

export function addTileNumber(parent: Node, value: number, size: number): Label {
    const two = value >= 10;
    return addText(
        parent,
        String(value),
        0,
        -1,
        Math.round(size * (two ? 0.38 : 0.46)),
        0xFFFAF0,
        { bold: true, width: size, height: size, shadow: true, outline: true },
    );
}

export function paintBlock(g: Graphics, w: number, h: number, value: number, placed: boolean, maxValue = 15): void {
    const s = Math.min(w, h);
    const r = s * 0.2;
    const base = hsl(tileHue(value, maxValue), 52, 53);

    g.fillColor = new Color(3, 1, 12, 40);
    g.roundRect(-w / 2 + 2, -h / 2 - 7, w, h, r);
    g.fill();

    g.fillColor = base;
    g.roundRect(-w / 2, -h / 2, w, h, r);
    g.fill();

    g.strokeColor = rgba(0xFFFFFF, placed ? 115 : 48);
    g.lineWidth = placed ? 2.2 : 1.4;
    g.roundRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, Math.max(3, r - 1));
    g.stroke();
}

export function addBlockNumber(parent: Node, value: number, w: number, h: number): Label {
    const two = value >= 10;
    const base = Math.min(w, h);
    return addText(
        parent,
        String(value),
        0,
        -1,
        Math.round(base * (two ? 0.34 : 0.42)),
        0xFFFAF0,
        { bold: true, width: w, height: h, shadow: true, outline: true },
    );
}

export function addStar(parent: Node, x: number, y: number, size: number, filled: boolean, hex = C.gold, alpha = 255): Node {
    const n = makeNode(parent, 'StarIcon', x, y, size, size);
    const g = n.addComponent(Graphics);
    const outer = size / 2;
    const inner = size * 0.22;
    const pts: Vec2[] = [];
    for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = Math.PI / 2 + (i * Math.PI) / 5;
        pts.push(new Vec2(Math.cos(a) * r, Math.sin(a) * r));
    }
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.close();
    if (filled) {
        g.fillColor = rgba(hex, alpha);
        g.fill();
        g.strokeColor = rgba(0xFFFFFF, Math.min(255, alpha * 0.5));
        g.lineWidth = 1.2;
        g.stroke();
    } else {
        g.strokeColor = rgba(hex, Math.round(alpha * 0.5));
        g.lineWidth = 2;
        g.stroke();
    }
    return n;
}

export function paintWell(g: Graphics, size: number, x: number, y: number): void {
    const r = size * 0.22;
    g.fillColor = rgba(0x04020E, 110);
    g.roundRect(x - size / 2, y - size / 2, size, size, r);
    g.fill();
    g.fillColor = rgba(0x000000, 55);
    g.roundRect(x - size / 2 + 6, y + size / 2 - 15, size - 12, 10, 5);
    g.fill();
    g.strokeColor = rgba(0xFFFFFF, 20);
    g.lineWidth = 1.5;
    g.roundRect(x - size / 2 + 1, y - size / 2 + 1, size - 2, size - 2, r - 1);
    g.stroke();
    g.fillColor = rgba(0xFFFFFF, 42);
    g.circle(x, y, 2.6);
    g.fill();
}

export function addSparkle(parent: Node, x: number, y: number, size: number, hex: number, alpha = 200): Node {
    const n = makeNode(parent, 'Sparkle', x, y, size, size);
    const g = n.addComponent(Graphics);
    g.fillColor = rgba(hex, alpha);
    g.moveTo(0, size / 2);
    g.lineTo(size * 0.14, size * 0.14);
    g.lineTo(size / 2, 0);
    g.lineTo(size * 0.14, -size * 0.14);
    g.lineTo(0, -size / 2);
    g.lineTo(-size * 0.14, -size * 0.14);
    g.lineTo(-size / 2, 0);
    g.lineTo(-size * 0.14, size * 0.14);
    g.close();
    g.fill();
    return n;
}

export function formatTime(ms: number): string {
    const total = Math.min(99 * 60 + 59, Math.floor(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}
