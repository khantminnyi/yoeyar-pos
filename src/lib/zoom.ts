// 8 inch tablets showed everything too big at 100%. each device keeps its own size in a cookie,
// set from the login screen. the server picks it so next's own viewport tag never fights it
export const ZOOM_KEY = "yy-zoom";
export const ZOOMS = [0.7, 0.8, 0.9, 1, 1.1];
const TABLET = 0.8;

// android tablets say Android but not Mobile, phones say both
export function zoomFor(saved: string | undefined, ua: string | null) {
  const z = Number(saved);
  if (ZOOMS.includes(z)) return z;
  return ua && /Android/.test(ua) && !/Mobile/.test(ua) ? TABLET : 1;
}

const tags = () => document.querySelectorAll<HTMLMetaElement>('meta[name="viewport"]');

export function currentZoom() {
  const z = Number(/initial-scale=([\d.]+)/.exec(tags()[0]?.content ?? "")?.[1]);
  return z > 0 ? z : 1;
}

export function setZoom(z: number) {
  document.cookie = `${ZOOM_KEY}=${z}; path=/; max-age=${5 * 365 * 86400}; samesite=lax`;
  // right away on this page too, the next one gets it from the server
  for (const m of tags()) m.content = `width=device-width, initial-scale=${z}, minimum-scale=${z}, maximum-scale=${z}, user-scalable=no`;
}
