type SfxName = 'tap' | 'slide' | 'place' | 'nope' | 'win' | 'start' | 'back';

class SfxEngine {
    muted = false;

    private ctx: any = null;
    private failed = false;

    setMuted(value: boolean): void {
        this.muted = value;
    }

    private ensure(): any {
        if (typeof window === 'undefined' || this.failed) return null;
        if (!this.ctx) {
            const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
            if (!Ctor) {
                this.failed = true;
                return null;
            }
            try {
                this.ctx = new Ctor();
            } catch (e) {
                this.failed = true;
                return null;
            }
        }
        if (this.ctx.state === 'suspended') {
            try { this.ctx.resume(); } catch (e) { /* ignore */ }
        }
        return this.ctx;
    }

    private tone(freq: number, dur: number, type: string, vol: number, delay = 0, glideTo?: number): void {
        const ctx = this.ensure();
        if (!ctx) return;
        try {
            const t0 = ctx.currentTime + delay;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, t0);
            if (glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), t0 + dur);
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + dur + 0.03);
        } catch (e) { /* ignore */ }
    }

    play(name: SfxName): void {
        if (this.muted) return;
        switch (name) {
            case 'tap':
                this.tone(640, 0.06, 'sine', 0.03);
                this.tone(980, 0.05, 'sine', 0.018, 0.012);
                break;
            case 'slide':
                this.tone(300, 0.11, 'triangle', 0.026, 0, 190);
                break;
            case 'place':
                this.tone(880, 0.09, 'sine', 0.03);
                this.tone(1320, 0.13, 'sine', 0.024, 0.06);
                break;
            case 'nope':
                this.tone(170, 0.08, 'square', 0.016, 0, 130);
                break;
            case 'start':
                this.tone(523, 0.16, 'sine', 0.03, 0);
                this.tone(659, 0.16, 'sine', 0.028, 0.07);
                this.tone(784, 0.2, 'sine', 0.03, 0.14);
                break;
            case 'win': {
                const notes = [523, 659, 784, 1046, 1318];
                for (let i = 0; i < notes.length; i++) {
                    this.tone(notes[i], 0.34, 'sine', 0.032, i * 0.1);
                    this.tone(notes[i] * 2, 0.2, 'triangle', 0.012, i * 0.1);
                }
                break;
            }
            case 'back':
                this.tone(520, 0.09, 'triangle', 0.026, 0, 320);
                break;
        }
    }
}

export const Sound = new SfxEngine();
