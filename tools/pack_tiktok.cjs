// Run after a Cocos 3.8.8 bytedance-mini-game build (MD5 cache off).
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dir = path.resolve(__dirname, '../build/bytedance-mini-game');
const file = name => path.join(dir, name);
const read = name => JSON.parse(fs.readFileSync(file(name), 'utf8'));
const game = read('game.json');
const settings = read('src/settings.json');
const root = 'subpackages/music';
const source = 'assets/music';
const original = fs.existsSync(file(source));
const bundle = original ? source : root;
const config = read(`${bundle}/config.json`);
assert.equal(config.name, 'music');
assert.deepEqual(Object.values(config.paths).map(p => p[0]).sort(),
    ['music-game', 'music-home', 'music-levels', 'music-victory']);
assert(!settings.assets.remoteBundles.includes('music'));
assert(!settings.assets.preloadBundles.some(item => item.bundle === 'music'));
const packages = game.subpackages ?? game.subPackages ?? (game.subpackages = []);
const entry = packages.find(p => p.name === 'music' || p.root.replace(/\/$/, '') === root);
if (entry) {
    assert(entry.name === 'music' && entry.root.replace(/\/$/, '') === root && !entry.independent);
} else packages.push({ name: 'music', root });
if (!settings.assets.subpackages.includes('music')) settings.assets.subpackages.push('music');

// The ByteDance adapter reads subpackages/<bundle>/config.json after platform loading.
if (original) {
    assert(!fs.existsSync(file(root)), 'Conflicting music outputs: run a clean Cocos build');
    assert(fs.existsSync(file(`${source}/index.js`)));
    fs.mkdirSync(file('subpackages'), { recursive: true });
    fs.renameSync(file(source), file(root));
}
if (!fs.existsSync(file(`${root}/game.js`))) {
    fs.renameSync(file(`${root}/index.js`), file(`${root}/game.js`));
}
fs.writeFileSync(file('game.json'), JSON.stringify(game, null, 4));
fs.writeFileSync(file('src/settings.json'), JSON.stringify(settings));
let main = 0, music = 0;
for (const name of fs.readdirSync(dir, { recursive: true })) {
    const stat = fs.statSync(file(name));
    if (!stat.isFile()) continue;
    if (name.startsWith('subpackages' + path.sep + 'music' + path.sep)) music += stat.size;
    else main += stat.size;
}
console.log(`Main: ${main} bytes, music: ${music} bytes`);
assert(main <= 4 * 1024 * 1024, 'Main package exceeds 4 MiB');
assert(main + music <= 30 * 1024 * 1024, 'Total exceeds 30 MiB');
