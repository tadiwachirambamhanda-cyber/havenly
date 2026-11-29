// Which one-time tips this phone has seen (AsyncStorage, one key per tip). Nothing here is sent anywhere.
// Same guard as firstOpenStore.ts: a storage error, or a read slower than two seconds, counts as "done",
// so a tip is simply not shown rather than shown again and again.
import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TIP_DONE_VALUE, TIP_IDS, canShowTip, parseTipDone, tipKey, type TipId, type TipStatus } from './tips';

const READ_TIMEOUT_MS = 2000;

type State = Record<TipId, TipStatus>;

let state: State = { community: 'loading', saved: 'loading', split: 'loading' };
// Tips claimed during this visit and not dismissed yet (in memory only).
let visible: ReadonlySet<TipId> = new Set();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const allDone = (): State => ({ community: 'done', saved: 'done', split: 'done' });

let loading: Promise<void> | null = null;
export function loadTips(): Promise<void> {
  if (!loading) {
    loading = new Promise<void>((resolve) => {
      let settled = false;
      const finish = (next: State) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        state = next;
        emit();
        resolve();
      };
      const timer = setTimeout(() => finish(allDone()), READ_TIMEOUT_MS);
      AsyncStorage.multiGet(TIP_IDS.map(tipKey)).then(
        (pairs) => {
          const byKey = new Map(pairs);
          finish(Object.fromEntries(TIP_IDS.map((id) => [id, parseTipDone(byKey.get(tipKey(id))) ? 'done' : 'new'])) as State);
        },
        () => finish(allDone()),
      );
    });
  }
  return loading;
}

// Resolves true exactly once per phone: the tip is marked done in memory at once (so it is never claimed
// twice), then on the phone; only when that write went through is it shown. If the write fails, the tip is
// simply not shown, so it can never show on every visit. Seeing it once is enough; the ✕ only hides it sooner.
export async function claimTip(id: TipId): Promise<boolean> {
  if (!canShowTip(state[id])) return false;
  state = { ...state, [id]: 'done' };
  emit();
  try {
    await AsyncStorage.setItem(tipKey(id), TIP_DONE_VALUE);
  } catch {
    return false;
  }
  visible = new Set([...visible, id]);
  emit();
  return true;
}

// The ✕: hides the tip for the rest of this visit (it is already done on the phone).
export function dismissTip(id: TipId): void {
  if (!visible.has(id)) return;
  const next = new Set(visible);
  next.delete(id);
  visible = next;
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  loadTips();
  return () => { listeners.delete(l); };
};
const getStatus = () => state;
const getVisible = () => visible;

export function useTipStatus(id: TipId): TipStatus {
  return useSyncExternalStore(subscribe, getStatus, getStatus)[id];
}

// Whether a claimed tip is still on screen this visit (until its ✕).
export function useTipVisible(id: TipId): boolean {
  return useSyncExternalStore(subscribe, getVisible, getVisible).has(id);
}

// For a tip shown when a screen opens: claims it the first time `when` is true and the phone has answered
// that it is new. Returns whether to show it now.
export function useTipOnOpen(id: TipId, when: boolean): boolean {
  const status = useTipStatus(id);
  const shown = useTipVisible(id);
  useEffect(() => {
    if (when && canShowTip(status)) void claimTip(id);
  }, [id, when, status]);
  return when && shown;
}
