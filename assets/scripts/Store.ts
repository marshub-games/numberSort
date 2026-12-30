import { sys } from 'cc';
import { LEVEL_COUNT, UNLOCK_ALL_LEVELS } from './Levels';
import { RevisitRewards } from './RevisitRewards';

export const revisit = new RevisitRewards(sys.localStorage);

export interface LevelRecord {
    stars: number;
    time: number;
    moves: number;
}

export interface Progress {
    unlocked: number;
    records: Record<string, LevelRecord>;
}

const KEY_PROGRESS = 'numbersort.progress.v1';
const KEY_MUTED = 'numbersort.muted.v1';
const KEY_VOLUME = 'numbersort.volume.v1';
const KEY_TUTORIAL = 'numbersort.tutorial.v1';
const KEY_KLOTSKI_TUTORIAL = 'numbersort.tutorial.klotski.v1';

export function hasSeenTutorial(klotski = false): boolean {
    try {
        return sys.localStorage.getItem(klotski ? KEY_KLOTSKI_TUTORIAL : KEY_TUTORIAL) === '1';
    } catch (e) { /* ignore */ }
    return false;
}

export function saveTutorialSeen(klotski = false): void {
    try {
        sys.localStorage.setItem(klotski ? KEY_KLOTSKI_TUTORIAL : KEY_TUTORIAL, '1');
    } catch (e) { /* ignore */ }
}

export function resetKlotskiTutorial(): void {
    try { sys.localStorage.removeItem(KEY_KLOTSKI_TUTORIAL); } catch (e) { /* ignore */ }
}

export function loadProgress(): Progress {
    try {
        const raw = sys.localStorage.getItem(KEY_PROGRESS);
        if (raw) {
            const data = JSON.parse(raw);
            const unlocked = typeof data.unlocked === 'number' ? data.unlocked : 1;
            const records: Record<string, LevelRecord> = {};
            if (data.records && typeof data.records === 'object') {
                for (const key of Object.keys(data.records)) {
                    const item = data.records[key];
                    if (item && typeof item.stars === 'number' && typeof item.time === 'number' && typeof item.moves === 'number') {
                        records[key] = { stars: item.stars, time: item.time, moves: item.moves };
                    }
                }
            }
            return { unlocked: Math.max(1, Math.min(LEVEL_COUNT, unlocked)), records };
        }
    } catch (e) { /* ignore */ }
    return { unlocked: 1, records: {} };
}

export function saveProgress(progress: Progress): void {
    try {
        sys.localStorage.setItem(KEY_PROGRESS, JSON.stringify(progress));
    } catch (e) { /* ignore */ }
}

export function completeLevel(
    levelId: number,
    stars: number,
    time: number,
    moves: number,
    totalLevels = LEVEL_COUNT,
): { progress: Progress; isBest: boolean } {
    const progress = loadProgress();
    const key = String(levelId);
    const previous = progress.records[key];
    const isBest = !previous
        || stars > previous.stars
        || (stars === previous.stars && time < previous.time);
    if (isBest) {
        progress.records[key] = { stars, time, moves };
    }
    if (!UNLOCK_ALL_LEVELS) {
        progress.unlocked = Math.max(progress.unlocked, Math.min(totalLevels, levelId + 1));
    }
    saveProgress(progress);
    return { progress, isBest };
}

export function completedCount(progress: Progress): number {
    return Object.keys(progress.records).length;
}

export function totalStars(progress: Progress): number {
    let sum = 0;
    for (const key of Object.keys(progress.records)) sum += progress.records[key].stars;
    return sum;
}

export function levelRecord(levelId: number): LevelRecord | null {
    const progress = loadProgress();
    return progress.records[String(levelId)] ?? null;
}

export function loadMuted(): boolean {
    try {
        return sys.localStorage.getItem(KEY_MUTED) === '1';
    } catch (e) { /* ignore */ }
    return false;
}

export function saveMuted(muted: boolean): void {
    try {
        sys.localStorage.setItem(KEY_MUTED, muted ? '1' : '0');
    } catch (e) { /* ignore */ }
}

export function loadVolume(): number {
    try {
        const raw = sys.localStorage.getItem(KEY_VOLUME);
        if (raw !== null) {
            const value = Number(raw);
            if (Number.isFinite(value)) return Math.max(0, Math.min(1, value));
        }
    } catch (e) { /* ignore */ }
    return 0.75;
}

export function saveVolume(volume: number): void {
    try {
        sys.localStorage.setItem(KEY_VOLUME, String(Math.max(0, Math.min(1, volume))));
    } catch (e) { /* ignore */ }
}
