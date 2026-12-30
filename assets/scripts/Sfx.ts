import { assetManager, AudioClip, AudioSource, Node, resources } from 'cc';

export type SfxName = 'tap' | 'slide' | 'place' | 'nope' | 'win' | 'start' | 'back'
    | 'page' | 'open' | 'close' | 'shuffle' | 'pickup' | 'star' | 'record';
export type MusicName = 'home' | 'levels' | 'game' | 'victory';
interface MusicChannel {
    source: AudioSource;
    name: MusicName | null;
    gain: number;
    target: number;
}

class SfxEngine {
    muted = false;
    volume = 0.75;
    private root: Node | null = null;
    private clips = new Map<string, AudioClip>();
    private music: MusicChannel[] = [];
    private voices: AudioSource[] = [];
    private voiceIndex = 0;
    private requested: MusicName = 'home';
    private hidden = false;
    private ducked = false;
    private ready = false;
    private loadingMusic = false;
    private generation = 0;
    private lastPlayed = new Map<SfxName, number>();

    initialize(parent: Node): void {
        this.dispose();
        this.root = new Node('Audio');
        parent.addChild(this.root);
        this.hidden = false;
        this.ducked = false;
        const makeSource = (): AudioSource => {
            const node = new Node('AudioChannel');
            this.root!.addChild(node);
            const source = node.addComponent(AudioSource);
            source.playOnAwake = false;
            return source;
        };
        for (let i = 0; i < 2; i++) {
            const source = makeSource();
            source.loop = true;
            source.volume = 0;
            this.music.push({ source, name: null, gain: 0, target: 0 });
        }
        for (let i = 0; i < 8; i++) this.voices.push(makeSource());
        const generation = this.generation;
        resources.loadDir('audio', AudioClip, (error, clips) => {
            if (generation !== this.generation || !this.root?.isValid) return;
            if (error) {
                console.warn('[Audio] Could not load audio resources:', error.message);
                return;
            }
            for (const clip of clips) this.clips.set(clip.name, clip);
            this.ready = true;
        });
    }

    setMuted(value: boolean): void {
        this.muted = value;
        this.applyPause();
    }

    setVolume(value: number): void {
        if (!Number.isFinite(value)) return;
        this.volume = Math.max(0, Math.min(1, value));
        this.applyPause();
        for (const channel of this.music) this.applyMusicVolume(channel);
        for (const voice of this.voices) voice.volume = this.volume * 0.8;
    }

    setHidden(value: boolean): void {
        this.hidden = value;
        this.applyPause();
    }

    setDucked(value: boolean): void { this.ducked = value; }

    playMusic(name: MusicName): void {
        this.requested = name;
        this.ducked = false;
        this.syncMusic();
    }

    private get paused(): boolean { return this.muted || this.hidden || this.volume === 0; }

    private applyPause(): void {
        if (this.paused) {
            for (const channel of this.music) {
                channel.source.volume = 0;
                channel.source.pause();
            }
            for (const voice of this.voices) voice.stop();
        } else {
            this.syncMusic();
        }
    }

    private loadMusic(): void {
        if (this.loadingMusic) return;
        this.loadingMusic = true;
        const generation = this.generation;
        const current = () => generation === this.generation && this.root?.isValid;
        assetManager.loadBundle('music', (error, bundle) => {
            if (!current()) return;
            if (error || !bundle) {
                this.loadingMusic = false;
                console.warn('[Audio] Music bundle unavailable', error?.message);
                return;
            }
            bundle.loadDir('', AudioClip, (err, clips) => {
                if (!current()) return;
                this.loadingMusic = false;
                if (err) {
                    console.warn('[Audio] Music clips unavailable', err.message);
                    return;
                }
                for (const clip of clips) this.clips.set(clip.name, clip);
                if (this.clips.has('music-' + this.requested)) this.syncMusic();
            });
        });
    }

    private syncMusic(): void {
        if (!this.root?.isValid || this.paused) return;
        const clip = this.clips.get('music-' + this.requested);
        if (!clip) return this.loadMusic();
        let active = this.music.find((channel) => channel.name === this.requested);
        if (!active) {
            active = this.music.reduce((a, b) => a.gain <= b.gain ? a : b);
            active.source.stop();
            active.gain = 0;
            active.source.volume = 0;
            active.source.clip = clip;
            active.name = this.requested;
            active.source.play();
        } else if (active.target === 0 || !active.source.playing) {
            this.applyMusicVolume(active);
            active.source.play();
        }
        for (const channel of this.music) {
            channel.target = channel === active ? 1 : 0;
            if (channel !== active && channel.gain === 0) channel.source.stop();
        }
    }

    private applyMusicVolume(channel: MusicChannel): void {
        // Keep music below interaction feedback and leave room for the victory fanfare.
        const mix = channel.name === 'victory' ? 0.32 : 0.45;
        channel.source.volume = this.paused ? 0
            : channel.gain * this.volume * mix * (this.ducked ? 0.45 : 1);
    }

    update(dt: number): void {
        if (this.paused) return;
        const step = Math.min(dt, 0.1) / 0.7;
        for (const channel of this.music) {
            const delta = channel.target - channel.gain;
            channel.gain += Math.sign(delta) * Math.min(Math.abs(delta), step);
            this.applyMusicVolume(channel);
            if (channel.gain === 0 && channel.target === 0 && channel.name) {
                channel.source.stop();
                channel.name = null;
            }
        }
    }

    play(name: SfxName): void {
        if (this.paused || !this.ready) return;
        const clip = this.clips.get(name);
        if (!clip) return;
        const now = Date.now();
        // Several tiles can settle in one frame: emit one clear cue per event.
        if (now - (this.lastPlayed.get(name) ?? 0) < 55) return;
        this.lastPlayed.set(name, now);
        const source = this.voices[this.voiceIndex++ % this.voices.length];
        source.stop();
        source.clip = clip;
        source.volume = this.volume * (name === 'pickup' ? 0.35 : 0.8);
        source.play();
    }

    dispose(): void {
        this.generation++;
        for (const channel of this.music) channel.source.stop();
        for (const voice of this.voices) voice.stop();
        if (this.root?.isValid) this.root.destroy();
        this.root = null;
        this.music = [];
        this.voices = [];
        this.clips.clear();
        this.lastPlayed.clear();
        this.voiceIndex = 0;
        this.ready = false;
        this.loadingMusic = false;
    }
}

export const Sound = new SfxEngine();
