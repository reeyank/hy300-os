/**
 * The wall behind every screen. Art direction v2 ("Throw"): the wall stays unlit, so this paints nothing and runs no
 * canvas loop on any route. The stage is already true black; Ambient owns the only continuous animation on the device.
 * Kept as a component so the shell's mount point stays stable.
 */
export function AmbientBackground() {
  return null;
}
