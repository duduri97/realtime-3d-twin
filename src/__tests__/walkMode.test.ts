import { describe, expect, it } from 'vitest';
import {
  PITCH_LIMIT,
  RUN_SPEED,
  WALK_BOUND,
  WALK_SPEED,
  NodeGrid,
  clampPitch,
  clampToBounds,
  lookPoint,
  walkKeyFor,
  walkStart,
  walkStep,
  walkVelocity,
  yawToward,
  type WalkKey,
} from '../walkMode';

const keys = (...k: WalkKey[]) => new Set<WalkKey>(k);

describe('walk mode', () => {
  it('maps WASD, arrows and Shift', () => {
    expect(walkKeyFor('KeyW')).toBe('f');
    expect(walkKeyFor('ArrowLeft')).toBe('l');
    expect(walkKeyFor('ShiftRight')).toBe('run');
    expect(walkKeyFor('KeyQ')).toBeNull();
  });

  it('walks forward along the view and sideways to the right', () => {
    const [fx, fz] = walkVelocity(keys('f'), 0);
    expect(fx).toBeCloseTo(0, 6);
    expect(fz).toBeCloseTo(-WALK_SPEED, 6);
    const [rx, rz] = walkVelocity(keys('r'), 0);
    expect(rx).toBeCloseTo(WALK_SPEED, 6);
    expect(rz).toBeCloseTo(0, 6);
  });

  it('keeps diagonal speed the same and runs faster with Shift', () => {
    const [dx, dz] = walkVelocity(keys('f', 'r'), 0.7);
    expect(Math.hypot(dx, dz)).toBeCloseTo(WALK_SPEED, 6);
    const [rx, rz] = walkVelocity(keys('f', 'run'), 0.7);
    expect(Math.hypot(rx, rz)).toBeCloseTo(RUN_SPEED, 6);
    expect(walkVelocity(keys('f', 'b'), 0)).toEqual([0, 0]);
  });

  it('turns the view toward a point and looks along it', () => {
    const yaw = yawToward({ x: 0, z: 0 }, { x: 10, z: 0 });
    const [lx, ly, lz] = lookPoint(0, 1, 0, yaw, 0);
    expect(lx).toBeCloseTo(1, 6);
    expect(ly).toBeCloseTo(1, 6);
    expect(lz).toBeCloseTo(0, 6);
  });

  it('stays on the ground grid and limits looking up and down', () => {
    expect(clampToBounds(500, -500)).toEqual([WALK_BOUND, -WALK_BOUND]);
    expect(clampPitch(3)).toBe(PITCH_LIMIT);
    expect(clampPitch(-3)).toBe(-PITCH_LIMIT);
  });

  it('stops at an equipment box and slides along it', () => {
    const grid = new NodeGrid([{ x: 0, z: 0 }]);
    expect(grid.blocked(0, 0.9)).toBe(true);
    expect(grid.blocked(0, 1.2)).toBe(false);
    // Straight at it: stops in front.
    let [x, z] = [0.2, 3];
    for (let i = 0; i < 60; i++) [x, z] = walkStep(x, z, 0, -WALK_SPEED, 1 / 60, grid);
    expect(z).toBeGreaterThan(1);
    expect(z).toBeLessThan(1.2);
    // Pushing diagonally into it: still slides sideways.
    const before = x;
    for (let i = 0; i < 10; i++) [x, z] = walkStep(x, z, WALK_SPEED, -WALK_SPEED, 1 / 60, grid);
    expect(x).toBeGreaterThan(before + 0.5);
  });

  it('starts outside the field, looking into it', () => {
    const pts = [{ x: -10, z: -10 }, { x: 10, z: 20 }];
    const s = walkStart(pts);
    expect(s).toEqual({ x: 0, z: 25, yaw: 0 });
    expect(new NodeGrid(pts).blocked(s.x, s.z)).toBe(false);
  });
});
