/**
 * "걸어서 보기": first-person walking at street level between the equipment boxes.
 * Pure math so it is unit-tested; TwinCanvas owns the input and the camera.
 */
export const WALK_EYE_HEIGHT = 0.9;
/** Equipment boxes are 1.5 wide; the walker is a small circle. */
export const BOX_HALF = 0.75;
export const WALKER_RADIUS = 0.3;
export const WALK_SPEED = 7;
export const RUN_SPEED = 16;
/** Half size of the walkable square (the ground grid is 180 wide). */
export const WALK_BOUND = 88;
export const PITCH_LIMIT = 1.2;

export type WalkKey = 'f' | 'b' | 'l' | 'r' | 'run';

const KEYMAP: Record<string, WalkKey> = {
  KeyW: 'f',
  ArrowUp: 'f',
  KeyS: 'b',
  ArrowDown: 'b',
  KeyA: 'l',
  ArrowLeft: 'l',
  KeyD: 'r',
  ArrowRight: 'r',
  ShiftLeft: 'run',
  ShiftRight: 'run',
};

export function walkKeyFor(code: string): WalkKey | null {
  return KEYMAP[code] ?? null;
}

/** Ground velocity (x, z) for the held keys. yaw 0 looks toward -z, like a default three.js camera. */
export function walkVelocity(keys: ReadonlySet<WalkKey>, yaw: number): [number, number] {
  const f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0);
  const r = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0);
  if (f === 0 && r === 0) return [0, 0];
  const len = Math.hypot(f, r);
  const speed = keys.has('run') ? RUN_SPEED : WALK_SPEED;
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  return [((fx * f + rx * r) / len) * speed, ((fz * f + rz * r) / len) * speed];
}

export function clampToBounds(x: number, z: number): [number, number] {
  return [Math.max(-WALK_BOUND, Math.min(WALK_BOUND, x)), Math.max(-WALK_BOUND, Math.min(WALK_BOUND, z))];
}

/** Yaw that looks from `from` toward `to` on the ground plane. */
export function yawToward(from: { x: number; z: number }, to: { x: number; z: number }): number {
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

/** Point the camera should look at for a yaw/pitch, one unit ahead of the eye. */
export function lookPoint(x: number, y: number, z: number, yaw: number, pitch: number): [number, number, number] {
  const c = Math.cos(pitch);
  return [x - Math.sin(yaw) * c, y + Math.sin(pitch), z - Math.cos(yaw) * c];
}

export function clampPitch(p: number): number {
  return Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, p));
}

/** Uniform grid over the equipment footprints so each step checks only nearby boxes. */
export class NodeGrid {
  private cells = new Map<string, { x: number; z: number }[]>();
  constructor(points: readonly { x: number; z: number }[], private cell = 4) {
    for (const p of points) {
      const key = this.key(p.x, p.z);
      const list = this.cells.get(key);
      if (list) list.push(p);
      else this.cells.set(key, [p]);
    }
  }
  private key(x: number, z: number): string {
    return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
  }
  /** True when a walker at (x, z) would overlap an equipment box. */
  blocked(x: number, z: number): boolean {
    const reach = BOX_HALF + WALKER_RADIUS;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (const p of this.cells.get(this.key(x + i * this.cell, z + j * this.cell)) ?? []) {
          const dx = Math.max(0, Math.abs(x - p.x) - BOX_HALF);
          const dz = Math.max(0, Math.abs(z - p.z) - BOX_HALF);
          if (Math.abs(x - p.x) < reach && Math.abs(z - p.z) < reach && dx * dx + dz * dz < WALKER_RADIUS * WALKER_RADIUS) return true;
        }
      }
    }
    return false;
  }
}

/** One step with sliding: each axis moves only if it stays clear of the boxes and inside the grid. */
export function walkStep(x: number, z: number, vx: number, vz: number, dt: number, grid: NodeGrid): [number, number] {
  let nx = x;
  let nz = z;
  const [cx] = clampToBounds(x + vx * dt, z);
  if (!grid.blocked(cx, nz)) nx = cx;
  const [, cz] = clampToBounds(nx, z + vz * dt);
  if (!grid.blocked(nx, cz)) nz = cz;
  return [nx, nz];
}

/** Where walking starts: just outside the south edge of the equipment field, looking north into it. */
export function walkStart(points: readonly { x: number; z: number }[]): { x: number; z: number; yaw: number } {
  if (points.length === 0) return { x: 0, z: 10, yaw: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    maxZ = Math.max(maxZ, p.z);
  }
  const [x, z] = clampToBounds((minX + maxX) / 2, maxZ + 5);
  return { x, z, yaw: 0 };
}
