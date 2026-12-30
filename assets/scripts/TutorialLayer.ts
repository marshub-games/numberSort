import { _decorator, BlockInputEvents, Component, Node } from 'cc';
import { C, addButton, addGlass, addText } from './UIKit';

const { ccclass } = _decorator;

// GameLayer owns the real board and input; this panel explains the current step.
@ccclass('TutorialLayer')
export class TutorialLayer extends Component {
    private panel: Node | null = null;

    show(title: string, instruction: string, onSkip: () => void, onContinue?: () => void): void {
        if (this.panel) {
            this.panel.active = false;
            this.panel.destroy();
        }
        const panel = addGlass(this.node, 0, -480, 676, 280, 28, 24, 40);
        this.panel = panel;
        panel.addComponent(BlockInputEvents);
        addText(panel, title, 0, 100, 27, C.gold, { width: 620, bold: true });
        addText(panel, instruction, 0, 18, 22, 0xF2ECFF, { width: 620, height: 110, wrap: true, lineHeight: 30 });
        const once = (action: () => void) => () => {
            if (!panel.activeInHierarchy) return;
            panel.active = false;
            action();
        };
        if (onContinue) {
            addButton(panel, 0, -93, 410, 64, 'Start Playing', 'primary', once(onContinue), { fontSize: 24 });
        } else {
            addButton(panel, 0, -93, 230, 64, 'Skip Tutorial', 'ghost', once(onSkip), { fontSize: 22 });
        }
    }
}
