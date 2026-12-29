/** Mutable orbit machine shared between the DOM handlers and the 3D frame loop. */

export type OrbitMode = "idle" | "drag" | "inertia" | "snap";

export type OrbitState = {
  /** Current rotation of the system in radians. */
  rotation: number;
  /** Fling velocity in radians per frame (drag release). */
  velocity: number;
  mode: OrbitMode;
  snapFrom: number;
  snapTo: number;
  /** 0..1 progress of the running snap animation. */
  snapT: number;
  /** Rotation the idle auto-spin continues from. */
  idleAnchor: number;
};

export const createOrbitState = (): OrbitState => ({
  rotation: 0,
  velocity: 0,
  mode: "idle",
  snapFrom: 0,
  snapTo: 0,
  snapT: 0,
  idleAnchor: 0,
});
