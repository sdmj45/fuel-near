// Hand-off to the driver's navigation app: the page itself does not do turn-by-turn.

export const NAV_APPS = { google: 'Google Maps', waze: 'Waze', apple: 'Apple Plans' } as const;
export type NavApp = keyof typeof NAV_APPS;

/** Only Google Maps links can carry a stop; the others are sent to one place at a time. */
export const canStop = (app: NavApp) => app === 'google';

/** Places are "lat,lon". `from` empty means where the driver is. */
export function navUrl(app: NavApp, to: string, from = '', stop = ''): string {
  if (app === 'waze')
    return `https://waze.com/ul?${new URLSearchParams({ ll: to, navigate: 'yes' })}`;
  if (app === 'apple') {
    const q = new URLSearchParams({ daddr: to, dirflg: 'd' });
    if (from) q.set('saddr', from);
    return `https://maps.apple.com/?${q}`;
  }
  const q = new URLSearchParams({ api: '1', destination: to, travelmode: 'driving' });
  if (from) q.set('origin', from);
  if (stop) q.set('waypoints', stop);
  return `https://www.google.com/maps/dir/?${q}`;
}
