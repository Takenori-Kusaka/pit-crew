// The delivery zone of an area. What the zones mean: docs/zones.md
const REMOTE_AREAS = ['沖縄', '離島', '山間部'];

export const ZONES = ['standard', 'remote'];

export function normalizeZone(area) {
  return REMOTE_AREAS.includes(area) ? 'remote' : 'standard';
}
