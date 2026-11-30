import { DEMO_CHANNEL } from './demoClient';

// Picks the demo client or the real client on every property access. While
// `isDemo()` is true the real client is never touched: not for reads, writes,
// Realtime, Auth or Storage. This is the single point that keeps guest mode
// away from the database, and it is covered by tests with a real client that
// fails if it is used.
export function createSwitchingClient<T extends object>(real: T, demo: object, isDemo: () => boolean): T {
  return new Proxy(real, {
    get(_target, prop) {
      // A live-updates channel opened during the demo is a demo stub. Screens close it when they unmount,
      // which can happen after the demo has ended: it must go back to the demo client, because the real
      // client's removeChannel calls methods the stub does not have (it threw "undefined is not a function").
      if (prop === 'removeChannel') {
        return (channel: unknown) => {
          const owner = (isDemoChannel(channel) || isDemo() ? demo : real) as { removeChannel: (c: unknown) => unknown };
          return owner.removeChannel(channel);
        };
      }
      const source = (isDemo() ? demo : real) as Record<PropertyKey, unknown>;
      const value = source[prop];
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(source) : value;
    },
  });
}

function isDemoChannel(channel: unknown): boolean {
  return typeof channel === 'object' && channel !== null && (channel as Record<symbol, unknown>)[DEMO_CHANNEL] === true;
}
