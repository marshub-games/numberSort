// node --experimental-strip-types --test tools/check_revisit.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { RevisitRewards } from '../assets/scripts/RevisitRewards.ts';

const sidebar = { canReceiveReward: true, rewardScene: 'REVISIT_EDUCATION' };
const desktop = { canReceiveReward: true, rewardScene: 'ADD_TO_DESKTOP' };
const fortnight = 14 * 86400000;

function setup(t) {
    const db = new Map([['numbersort.progress.v1', 'existing']]);
    const storage = { getItem: k => db.get(k), setItem: (k, v) => db.set(k, v) };
    const wallet = new RevisitRewards(storage);
    const queries = [], reports = [];
    const sdk = {
        canIUse: () => true,
        getRevisitMissionReward: cb => queries.push(cb),
        reportMissionRewardGranted: (...args) => reports.push(args),
    };
    globalThis.TTMinis = { game: sdk };
    t.after(() => { wallet.hide(); delete globalThis.TTMinis; });
    function claim(mission, target = wallet) {
        target.show();
        queries.at(-1).success(mission);
    }
    return { sdk, db, wallet, storage, queries, reports, claim };
}

test('no SDK, unsupported API, invalid scene or non-boolean eligibility', t => {
    const { sdk, wallet, queries, reports, claim } = setup(t);
    sdk.canIUse = () => false;
    wallet.show();
    assert.equal(queries.length, 0);
    sdk.canIUse = () => true;
    claim({ ...sidebar, canReceiveReward: 1 });
    claim({ ...sidebar, canReceiveReward: false });
    claim({ ...sidebar, rewardScene: 'OTHER', scene: sidebar.rewardScene });
    delete globalThis.TTMinis;
    wallet.show();
    assert.equal(wallet.swaps, 0);
    assert.equal(reports.length, 0);
});

test('overlapping shows and duplicate callbacks grant once and refresh active views', t => {
    const { wallet, queries, reports, claim } = setup(t);
    const counts = [];
    const off = wallet.subscribe(() => counts.push(wallet.swaps));
    wallet.show();
    claim(sidebar);
    queries[0].success(desktop);
    assert.equal(queries.length, 1);
    claim(sidebar);
    claim(desktop);
    assert.equal(wallet.spendSwap(), true);
    off();
    assert.equal(wallet.spendSwap(), true);
    assert.equal(wallet.spendSwap(), false);
    assert.deepEqual(counts, [1, 2, 1]);
    assert.deepEqual(reports, [[], []]);
});

test('relaunch retains balance and both receipts after spending, preserves progress', t => {
    const { storage, db, reports, claim } = setup(t);
    claim(desktop);
    claim(sidebar);
    const restart = new RevisitRewards(storage);
    assert.equal(restart.swaps, 2);
    assert.ok(restart.spendSwap());
    const again = new RevisitRewards(storage);
    claim(desktop, again);
    claim(sidebar, again);
    assert.equal(again.swaps, 1);
    assert.equal(reports.length, 2);
    assert.equal(db.get('numbersort.progress.v1'), 'existing');
});

test('sidebar rolling 14-day boundary, clock rollback and permanent desktop receipt', t => {
    const { wallet, claim, reports } = setup(t);
    let now = 10000;
    t.mock.method(Date, 'now', () => now);
    claim(desktop);
    claim(sidebar);
    now--;
    claim(sidebar);
    now += fortnight;
    claim(sidebar);
    assert.equal(wallet.swaps, 2);
    now++;
    claim(sidebar);
    claim(sidebar);
    claim(desktop);
    assert.equal(wallet.swaps, 3);
    assert.equal(reports.length, 3);
});

test('hide, timeout and SDK failure discard stale callbacks without blocking retry', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { wallet, queries, claim, reports } = setup(t);
    wallet.show();
    wallet.hide();
    wallet.show();
    queries[0].success(sidebar);
    t.mock.timers.tick(10001);
    queries[1].success(sidebar);
    wallet.show();
    queries[2].fail();
    queries[2].success(sidebar);
    assert.equal(wallet.swaps, 0);
    claim(sidebar);
    assert.equal(wallet.swaps, 1);
    assert.equal(reports.length, 1);
});

test('failed or silently dropped saves do not report; failed spend preserves balance', t => {
    const { wallet, storage, claim, reports } = setup(t);
    const write = storage.setItem;
    storage.setItem = () => { throw Error('quota'); };
    claim(desktop);
    storage.setItem = () => {};
    claim(sidebar);
    assert.equal(wallet.swaps, 0);
    assert.equal(reports.length, 0);
    storage.setItem = write;
    claim(desktop);
    storage.setItem = () => {};
    assert.equal(wallet.spendSwap(), false);
    assert.equal(wallet.swaps, 1);
    assert.equal(reports.length, 1);
});

test('unreadable receipts are not overwritten, unavailable reporting does not undo grants', t => {
    const { wallet, storage, sdk, claim, reports } = setup(t);
    const read = storage.getItem;
    storage.getItem = () => '{';
    claim(sidebar);
    storage.getItem = read;
    assert.equal(wallet.swaps, 0);
    sdk.canIUse = name => name === 'getRevisitMissionReward';
    claim(sidebar);
    sdk.canIUse = () => true;
    claim(sidebar);
    assert.equal(wallet.swaps, 1);
    assert.equal(reports.length, 0);
});
