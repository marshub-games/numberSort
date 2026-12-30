// Regression checks for the controller's asynchronous loading and lifecycle.
// Run: node tools/check_audio.cjs <path-to-typescript-package>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require(process.argv[2] || 'typescript');
const root = path.resolve(__dirname, '..');
const pending = [];
const bundles = [];
const tracks = [];
const bundle = { loadDir: (_dir, _type, callback) => tracks.push(callback) };
class AudioSource {
    playing = false;
    volume = 1;
    play() { this.playing = true; }
    stop() { this.playing = false; }
    pause() { this.playing = false; }
}
class Node {
    isValid = true;
    children = [];
    addChild(child) { this.children.push(child); }
    addComponent(Type) { return new Type(); }
    destroy() { this.isValid = false; }
}
const output = ts.transpileModule(fs.readFileSync(path.join(root, 'assets/scripts/Sfx.ts'), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;
const moduleExports = {};
vm.runInNewContext(output, {
    exports: moduleExports, console, Date,
    require: () => ({ AudioClip: class {}, AudioSource, Node,
        assetManager: { loadBundle: (name, callback) => { assert.equal(name, 'music'); bundles.push(callback); } },
        resources: { loadDir: (_dir, _type, callback) => pending.push(callback) } }),
});
const Sound = moduleExports.Sound;
const names = fs.readdirSync(path.join(root, 'assets/resources/audio'))
    .filter((file) => file.endsWith('.wav')).map((file) => path.basename(file, '.wav'));
const clips = names.map((name) => ({ name }));
const musicDir = path.join(root, 'assets/music');
const files = fs.readdirSync(musicDir);
assert(!files.some(file => file.endsWith('.wav')), 'Keep WAV masters outside the build');
const music = files.filter(file => file.endsWith('.mp3'))
    .map(file => ({ name: path.basename(file, '.mp3') }));
assert.equal(music.length, 4);
assert(!names.some(name => name.startsWith('music-')));
names.push(...music.map(clip => clip.name));
const settle = () => { for (let i = 0; i < 12; i++) Sound.update(0.1); };
const active = () => Sound.music.filter((channel) => channel.target === 1);

Sound.initialize(new Node());
Sound.playMusic('levels');
Sound.playMusic('game');
pending.shift()(null, clips);
assert.equal(bundles.length, 1);
Sound.play('tap');
assert.ok(Sound.voices.some(voice => voice.playing));
bundles.shift()(Error('mock offline'));
Sound.playMusic('game');
bundles.shift()(null, bundle);
tracks.shift()(Error('mock decode failure'));
Sound.playMusic('levels');
bundles.shift()(null, bundle);
Sound.playMusic('game');
assert.equal(bundles.length, 0);
tracks.shift()(null, music);
settle();
assert.equal(active()[0].name, 'game', 'loading must honor the most recent scene');
assert.equal(active()[0].source.playing, true);
assert.ok(active()[0].source.volume > 0);
Sound.playMusic('victory');
assert.equal(Sound.music.filter((channel) => channel.source.playing).length, 2,
    'both tracks should play during the crossfade');
settle();
assert.equal(Sound.music.filter((channel) => channel.source.playing).length, 1);
assert.equal(active()[0].name, 'victory');
Sound.play('win');
Sound.setMuted(true);
assert.ok(Sound.voices.every((voice) => !voice.playing));
assert.ok(Sound.music.every((channel) => !channel.source.playing && channel.source.volume === 0));
Sound.playMusic('levels');
Sound.play('tap');
assert.ok(Sound.voices.every((voice) => !voice.playing));
Sound.setMuted(false);
settle();
assert.equal(active()[0].name, 'levels');
Sound.setHidden(true);
Sound.setMuted(true);
Sound.setHidden(false);
assert.ok(Sound.music.every((channel) => !channel.source.playing), 'foreground must respect mute');
Sound.setMuted(false);
Sound.setHidden(true);
Sound.playMusic('home');
Sound.setHidden(false);
settle();
assert.equal(active()[0].name, 'home');
Sound.setVolume(0);
assert.ok(Sound.music.every((channel) => !channel.source.playing));
Sound.setVolume(0.5);
settle();
assert.equal(active()[0].source.playing, true);
const normal = active()[0].source.volume;
Sound.setDucked(true);
Sound.update(0.1);
assert.ok(active()[0].source.volume < normal);
Sound.setDucked(false);
Sound.update(0.1);
assert.equal(active()[0].source.volume, normal);
Sound.setVolume(NaN);
assert.equal(Sound.volume, 0.5);
Sound.initialize(new Node());
const stale = pending.shift();
Sound.playMusic('home');
bundles.shift()(null, bundle);
Sound.initialize(new Node());
tracks.shift()(null, music);
assert.equal(Sound.clips.size, 0);
stale(null, clips);
assert.equal(Sound.ready, false, 'callbacks from a disposed scene must be ignored');
pending.shift()(null, clips);
assert.equal(Sound.ready, true);
Sound.dispose();
assert.equal(Sound.music.length, 0);
assert.equal(Sound.voices.length, 0);
for (const file of fs.readdirSync(path.join(root, 'assets/scripts')).filter((file) => file.endsWith('.ts'))) {
    const source = fs.readFileSync(path.join(root, 'assets/scripts', file), 'utf8');
    for (const match of source.matchAll(/Sound\.(play|playMusic)\('([^']+)'\)/g)) {
        const name = (match[1] === 'playMusic' ? 'music-' : '') + match[2];
        assert.ok(names.includes(name), `${file} references missing audio ${name}`);
    }
}
console.log('Audio checks passed: loading races, crossfades, mute, background, volume, ducking, disposal, asset references.');
