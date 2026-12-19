/**
 * Ambient styles for pickers (Settings › Ambient). Ids are the persisted settings.ambientStyle values and are
 * frozen in the store; names are what you see. Clock is the default look and comes first.
 */
export const AMBIENT_STYLES = [
  { id: 'clock', name: 'Clock', description: 'The time, large and dim, on black' },
  { id: 'aurora', name: 'Projector light', description: 'Dust drifting through a beam of light, with the time' },
  { id: 'gallery', name: 'Film stills', description: 'Quiet scenes in widescreen, a new one every 40 seconds' },
] as const;

export type AmbientStyleId = (typeof AMBIENT_STYLES)[number]['id'];
