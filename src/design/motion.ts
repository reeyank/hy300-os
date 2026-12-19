import type { Transition, Variants } from 'motion/react';

/**
 * Motion for art direction v2 ("Throw"). Mirrors the CSS tokens in tokens.css.
 * Rules: D-pad focus moves never animate. Animate only what answers an action (press, open, confirm) or marks a
 * real change, and only transform/opacity. Enter with ease-out; exits are faster than entrances.
 * Reduced motion goes straight to the end state (use reducedVariants).
 */
export const ease = {
  /** strong ease-out: entrances, presses, anything answering an action */
  standard: [0.23, 1, 0.32, 1] as const,
  /** drawer curve: sheets and side panels */
  emphasized: [0.32, 0.72, 0, 1] as const,
  /** exits: same curve, shorter duration */
  exit: [0.23, 1, 0.32, 1] as const,
  /** on-screen movement (an item moving in a list during rearrange) */
  move: [0.77, 0, 0.175, 1] as const,
};

/** seconds; matches --dur-1..4 and --dur-boot */
export const dur = { fast: 0.09, base: 0.16, slow: 0.24, slower: 0.4, boot: 0.9 };

/** For drag-like or interruptible moves only. No bounce: this is a dark room, not a toy. */
export const spring: Transition = { type: 'spring', stiffness: 520, damping: 46, mass: 1 };

/** Screen change: a short crossfade. No slide; the wall does not move, only what is lit changes. */
export const screenVariants: Variants = {
  initial: { opacity: 0 },
  enter: { opacity: 1, transition: { duration: dur.base, ease: ease.standard } },
  exit: { opacity: 0, transition: { duration: dur.fast, ease: ease.exit } },
};

/** Kept for compatibility: a quiet fade with a capped, non-uniform stagger. Use once per screen at most. */
export const riseIn: Variants = {
  initial: { opacity: 0 },
  enter: (i: number = 0) => ({
    opacity: 1,
    transition: { duration: dur.slow, ease: ease.standard, delay: Math.min(i, 8) * 0.03 + (i > 0 ? 0.02 : 0) },
  }),
};

/** Boot reveal ("lamp warm-up"): the Signal plane lights first, then the words. Opacity only, total <= 1.2 s. */
export const lampWarm: Variants = {
  initial: { opacity: 0 },
  enter: (step: number = 0) => ({
    opacity: 1,
    transition: { duration: step === 0 ? 0.6 : 0.36, ease: ease.standard, delay: step === 0 ? 0 : 0.28 + step * 0.08 },
  }),
};

export const reducedVariants: Variants = {
  initial: { opacity: 0 },
  enter: { opacity: 1, transition: { duration: 0 } },
  exit: { opacity: 0, transition: { duration: 0 } },
};
