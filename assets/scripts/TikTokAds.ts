export const TIKTOK_CONFIG = {
    clientKey: 'mgbrb8sg5m4g2kcr',
    rewardedVideoId: 'ad7725010461921429525',
} as const;

type Close = (result?: { isEnded?: boolean }) => void;
interface RewardedVideo {
    onClose(callback: Close): void;
    offClose?(callback: Close): void;
    onError(callback: () => void): void;
    offError?(callback: () => void): void;
    show(): Promise<void> | void;
}
declare const TTMinis: { game?: {
    createRewardedVideoAd(options: { adUnitId: string }): RewardedVideo;
} } | undefined;

export type AdResult = 'completed' | 'skipped' | 'unavailable';

export function showRewardedVideo(done: (result: AdResult) => void): () => void {
    let ad: RewardedVideo | undefined;
    let active = true;
    const finish = (result?: AdResult) => {
        if (!active) return;
        active = false;
        clearTimeout(timeout);
        try {
            ad?.offClose?.(close);
            ad?.offError?.(fail);
        } catch { /* Some clients release the instance on close. */ }
        if (result) done(result);
    };
    const close: Close = result => finish(result?.isEnded === true ? 'completed' : 'skipped');
    const fail = () => finish('unavailable');
    const timeout = setTimeout(fail, 180000);
    try {
        const game = typeof TTMinis !== 'undefined' && TTMinis?.game;
        if (!game || typeof game.createRewardedVideoAd !== 'function') {
            fail();
        } else {
            ad = game.createRewardedVideoAd({ adUnitId: TIKTOK_CONFIG.rewardedVideoId });
            ad.onClose(close);
            ad.onError(fail);
            if (active) Promise.resolve(ad.show()).catch(fail);
        }
    } catch { fail(); }
    return () => finish();
}
