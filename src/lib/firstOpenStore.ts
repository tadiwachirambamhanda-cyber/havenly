// The first-open answers kept on this phone (AsyncStorage): a signed-out visitor's answers, and each account's
// kind of place. Nothing here is ever sent anywhere. Every read and write is guarded: a storage error, or a
// read slower than two seconds, counts as "done" so nobody is held on the launch screen or in the steps.
import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  FIRST_OPEN_KEY, accountKindKey, parseKind, parseStored, serializeStored, type FirstOpenAnswers, type KindChoice, type StoredFirstOpen,
} from './firstOpen';

const READ_TIMEOUT_MS = 2000;

interface State {
  loaded: boolean;
  visitor: StoredFirstOpen;
  // Kind of place per account id, as loaded so far.
  kinds: Record<string, KindChoice | undefined>;
}

let state: State = { loaded: false, visitor: { done: false, answers: {} }, kinds: {} };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const update = (patch: Partial<State>) => { state = { ...state, ...patch }; emit(); };

function withTimeout<T>(p: Promise<T>, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), READ_TIMEOUT_MS);
    p.then((v) => { clearTimeout(timer); resolve(v); }, () => { clearTimeout(timer); resolve(fallback); });
  });
}

// A sentinel the fallback returns, so a failed or slow read is told apart from "nothing stored".
const FAILED = '\u0000failed';

let loading: Promise<void> | null = null;
export function loadFirstOpen(): Promise<void> {
  if (!loading) {
    loading = withTimeout(AsyncStorage.getItem(FIRST_OPEN_KEY), FAILED).then((text) => {
      const visitor = text === FAILED ? { done: true, answers: {} } : parseStored(text);
      update({ loaded: true, visitor });
    });
  }
  return loading;
}

async function write(key: string, value: string | null): Promise<void> {
  try {
    if (value == null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, value);
  } catch {
    // The answers still apply for this visit; they are just not remembered next time.
  }
}

// A signed-out visitor finished (or skipped) the steps.
export async function saveVisitorAnswers(answers: FirstOpenAnswers): Promise<void> {
  const visitor: StoredFirstOpen = { done: true, answers };
  update({ visitor });
  await write(FIRST_OPEN_KEY, serializeStored(visitor));
}

// After the answers moved into an account: keep "done" so the steps are not asked again, drop the copy.
export async function clearVisitorAnswers(): Promise<void> {
  const visitor: StoredFirstOpen = { done: true, answers: {} };
  update({ visitor });
  await write(FIRST_OPEN_KEY, serializeStored(visitor));
}

export async function loadAccountKind(userId: string): Promise<KindChoice | undefined> {
  if (userId in state.kinds) return state.kinds[userId];
  const text = await withTimeout(AsyncStorage.getItem(accountKindKey(userId)), null);
  const kind = parseKind(text);
  update({ kinds: { ...state.kinds, [userId]: kind } });
  return kind;
}

export async function saveAccountKind(userId: string, kind: KindChoice | undefined): Promise<void> {
  update({ kinds: { ...state.kinds, [userId]: kind } });
  await write(accountKindKey(userId), kind ?? null);
}

export function getFirstOpen(): State {
  return state;
}

// Re-renders when the answers change (a visitor edits them; an account saves its kind).
const subscribe = (l: () => void) => {
  listeners.add(l);
  if (!state.loaded) loadFirstOpen();
  return () => { listeners.delete(l); };
};

export function useFirstOpen(): State {
  return useSyncExternalStore(subscribe, getFirstOpen, getFirstOpen);
}

// The kind of place saved on this phone for an account (loaded on first use).
export function useAccountKind(userId: string | null | undefined): KindChoice | undefined {
  const s = useFirstOpen();
  useEffect(() => {
    if (userId && !(userId in getFirstOpen().kinds)) loadAccountKind(userId);
  }, [userId]);
  return userId ? s.kinds[userId] : undefined;
}
