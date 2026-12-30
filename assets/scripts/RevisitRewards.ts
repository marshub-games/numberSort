interface Mission {
    canReceiveReward: boolean;
    rewardScene: string;
}
interface MiniGame {
    canIUse(name: string): boolean;
    getRevisitMissionReward(options: { success(result: Mission): void; fail(): void }): void;
    reportMissionRewardGranted(): void;
}
declare const TTMinis: { game: MiniGame } | undefined;

const KEY = 'numbersort.revisit.local.v1';
const COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;
interface Wallet {
    swaps: number;
    sidebarAt: number | null;
    desktopClaimed: boolean;
}

export class RevisitRewards {
    private storage: Pick<Storage, 'getItem' | 'setItem'>;
    private cancel: (() => void) | null = null;
    private listeners = new Set<() => void>();

    constructor(storage: Pick<Storage, 'getItem' | 'setItem'>) {
        this.storage = storage;
    }

    private read(): Wallet | null {
        try {
            const raw = this.storage.getItem(KEY);
            if (raw == null || raw === '') return { swaps: 0, sidebarAt: null, desktopClaimed: false };
            const w = JSON.parse(raw);
            if (Number.isSafeInteger(w.swaps) && w.swaps >= 0 && typeof w.desktopClaimed === 'boolean'
                && (w.sidebarAt === null || (Number.isSafeInteger(w.sidebarAt) && w.sidebarAt >= 0))) return w;
        } catch { /* Do not replace unreadable receipts with an empty wallet. */ }
        return null;
    }

    private save(wallet: Wallet): boolean {
        try {
            const raw = JSON.stringify(wallet);
            this.storage.setItem(KEY, raw);
            if (this.storage.getItem(KEY) !== raw) return false;
        } catch { return false; }
        this.listeners.forEach(refresh => refresh());
        return true;
    }

    subscribe(refresh: () => void): () => void {
        this.listeners.add(refresh);
        return () => this.listeners.delete(refresh);
    }

    get swaps(): number { return this.read()?.swaps ?? 0; }

    spendSwap(): boolean {
        const wallet = this.read();
        if (!wallet || !wallet.swaps) return false;
        wallet.swaps--;
        return this.save(wallet);
    }

    private grant(result: Mission): boolean {
        if (result?.canReceiveReward !== true) return false;
        const wallet = this.read();
        if (!wallet || wallet.swaps >= Number.MAX_SAFE_INTEGER) return false;
        switch (result.rewardScene) {
            case 'REVISIT_EDUCATION': {
                const now = Date.now();
                if (wallet.sidebarAt !== null && now - wallet.sidebarAt < COOLDOWN_MS) return false;
                wallet.sidebarAt = now;
                break;
            }
            case 'ADD_TO_DESKTOP':
                if (wallet.desktopClaimed) return false;
                wallet.desktopClaimed = true;
                break;
            default: return false;
        }
        wallet.swaps++;
        return this.save(wallet);
    }

    hide(): void { this.cancel?.(); }

    show(): void {
        if (this.cancel) return;
        try {
            const sdk = typeof TTMinis !== 'undefined' && TTMinis?.game;
            if (!sdk || !sdk.canIUse('getRevisitMissionReward')) return;
            const finish = () => {
                if (this.cancel !== finish) return false;
                this.cancel = null;
                clearTimeout(timer);
                return true;
            };
            const timer = setTimeout(finish, 10000);
            this.cancel = finish;
            sdk.getRevisitMissionReward({
                fail: finish,
                success: result => {
                    if (!finish() || !this.grant(result)) return;
                    try {
                        if (sdk.canIUse('reportMissionRewardGranted')) sdk.reportMissionRewardGranted();
                    } catch { /* A failed toast must not replay a persisted reward. */ }
                },
            });
        } catch { this.hide(); }
    }
}
