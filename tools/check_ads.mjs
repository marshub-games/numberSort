import test from 'node:test';
import assert from 'node:assert/strict';
import { showRewardedVideo, TIKTOK_CONFIG } from '../assets/scripts/TikTokAds.ts';

function play(t, show = () => Promise.resolve()) {
    const results = [];
    const ad = {
        show,
        onClose(fn) { this.close = fn; },
        onError(fn) { this.error = fn; },
        offClose(fn) { this.removed = fn === this.close; },
        offError(fn) { this.removedError = fn === this.error; },
    };
    globalThis.TTMinis = { game: { createRewardedVideoAd(options) { ad.options = options; return ad; } } };
    const cancel = showRewardedVideo(result => results.push(result));
    t.after(() => { cancel(); delete globalThis.TTMinis; });
    return { ad, results, cancel };
}

test('correct placement; show alone does not grant; completion settles once', async t => {
    const { ad, results } = play(t);
    assert.equal(TIKTOK_CONFIG.clientKey, 'mgbrb8sg5m4g2kcr');
    assert.deepEqual(ad.options, { adUnitId: 'ad7725010461921429525' });
    await Promise.resolve();
    assert.deepEqual(results, []);
    ad.close({ isEnded: true });
    ad.close({ isEnded: true });
    ad.error();
    assert.deepEqual(results, ['completed']);
    assert.ok(ad.removed && ad.removedError);
});

test('only boolean true is a completion', t => {
    for (const value of [undefined, { isEnded: false }, { isEnded: 1 }]) {
        const { ad, results } = play(t);
        ad.close(value);
        assert.deepEqual(results, ['skipped']);
    }
});

test('unsupported SDK, native error, thrown or rejected show', async t => {
    const unsupported = [];
    showRewardedVideo(r => unsupported.push(r));
    assert.deepEqual(unsupported, ['unavailable']);
    const { ad, results } = play(t);
    ad.error();
    ad.close({ isEnded: true });
    assert.deepEqual(results, ['unavailable']);
    for (const show of [() => { throw Error(); }, () => Promise.reject(Error())]) {
        const attempt = play(t, show);
        await Promise.resolve();
        assert.deepEqual(attempt.results, ['unavailable']);
    }
});

test('scene exit and timeout ignore late completion', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const first = play(t);
    first.cancel();
    first.ad.close({ isEnded: true });
    assert.deepEqual(first.results, []);
    const second = play(t);
    t.mock.timers.tick(180001);
    second.ad.close({ isEnded: true });
    assert.deepEqual(second.results, ['unavailable']);
});
