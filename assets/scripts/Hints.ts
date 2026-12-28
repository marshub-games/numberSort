import { LevelConfig } from './Levels';

export interface MoveHint {
    value: number;
    dx: number;
    dy: number;
    swapWith?: number;
}

export interface HintBlock {
    id: number;
    x: number;
    y: number;
    w: number;
    h: number;
}

// Keep a loop-free, known solution for rectangular and irregular number boards.
export class TileHintRoute {
    private states: number[][] = [];

    reset(shuffleStates: number[][]): void {
        this.states = [];
        for (const state of shuffleStates) {
            const index = this.states.findIndex((entry) => entry.join(',') === state.join(','));
            if (index >= 0) this.states.length = index + 1;
            else this.states.push(state.slice());
        }
        this.states.reverse();
    }

    advance(state: number[]): void {
        const key = state.join(',');
        const index = this.states.findIndex((entry) => entry.join(',') === key);
        if (index >= 0) this.states.splice(0, index);
        else this.states.unshift(state.slice());
    }

    next(cols: number): MoveHint | null {
        if (this.states.length < 2) return null;
        const current = this.states[0];
        const gap = current.indexOf(0);
        const from = this.states[1].indexOf(0);
        if (gap === from) {
            const changed = current.filter((value, index) => value !== this.states[1][index]);
            if (changed.length !== 2) return null;
            return { value: changed[0], swapWith: changed[1], dx: 0, dy: 0 };
        }
        return {
            value: current[from],
            dx: gap % cols - from % cols,
            dy: Math.floor(gap / cols) - Math.floor(from / cols),
        };
    }
}

// Yield regularly so searching never blocks the ad animation or close button.
export function* findKlotskiHint(level: LevelConfig, blocks: HintBlock[]): Generator<void, MoveHint | null, void> {
    const goalIndex = blocks.findIndex((block) => block.id === 1);
    if (goalIndex < 0) return null;
    const groups = new Map<string, number[]>();
    blocks.forEach((block, index) => {
        if (block.id === 1) return;
        const key = `${block.w},${block.h}`;
        const group = groups.get(key) || [];
        group.push(index);
        groups.set(key, group);
    });
    const keyOf = (positions: number[]) => [
        positions[goalIndex],
        ...Array.from(groups.values(), (group) => group.map((index) => positions[index]).sort((a, b) => a - b).join(',')),
    ].join('|');
    const positions = blocks.map((block) => block.y * level.cols + block.x);
    const queue: Array<{ positions: number[]; first: MoveHint | null }> = [{ positions, first: null }];
    const visited = new Set<string>([keyOf(positions)]);
    const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let head = 0; head < queue.length; head++) {
        if (head % 128 === 0) yield;
        const state = queue[head];
        const goal = state.positions[goalIndex];
        if (goal % level.cols === level.cols - blocks[goalIndex].w && Math.floor(goal / level.cols) === level.exitRow) {
            return state.first || { value: 1, dx: 1, dy: 0 };
        }
        const occupied = new Array<number>(level.cols * level.rows).fill(-1);
        for (const wall of level.blocked) occupied[wall] = -2;
        blocks.forEach((block, index) => {
            const x = state.positions[index] % level.cols;
            const y = Math.floor(state.positions[index] / level.cols);
            for (let row = y; row < y + block.h; row++) {
                for (let col = x; col < x + block.w; col++) occupied[row * level.cols + col] = index;
            }
        });
        for (let index = 0; index < blocks.length; index++) {
            const block = blocks[index];
            for (const [dx, dy] of directions) {
                const x = state.positions[index] % level.cols + dx;
                const y = Math.floor(state.positions[index] / level.cols) + dy;
                if (x < 0 || y < 0 || x + block.w > level.cols || y + block.h > level.rows) continue;
                let clear = true;
                for (let row = y; row < y + block.h; row++) {
                    for (let col = x; col < x + block.w; col++) {
                        const owner = occupied[row * level.cols + col];
                        if (owner !== -1 && owner !== index) clear = false;
                    }
                }
                if (!clear) continue;
                const next = state.positions.slice();
                next[index] = y * level.cols + x;
                const key = keyOf(next);
                if (visited.has(key)) continue;
                visited.add(key);
                queue.push({ positions: next, first: state.first || { value: block.id, dx, dy } });
            }
        }
    }
    return null;
}
