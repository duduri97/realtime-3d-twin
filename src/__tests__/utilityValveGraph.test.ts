import { describe, expect, it } from 'vitest';
import { simulatePipeBreak } from '../utilityValveGraph';

describe('UFM utilityValveGraph BFS valve isolation simulator', () => {
  it('isolates trunk junction rupture by closing surrounding 3 valves and marks all 4 downstream buildings impacted', () => {
    const res = simulatePipeBreak('WATER', 'PW-2');
    const valveIds = res.valvesToClose.map((v) => v.id).sort();
    expect(valveIds).toEqual(['V-W1', 'V-W2', 'V-W3']);
    expect(res.impactedBuildings).toHaveLength(4);
    expect(res.safeBuildings).toHaveLength(0);
    expect(res.affectedHouseholds).toBe(850);
  });

  it('isolates northern branch rupture using only V-W2 while keeping southern buildings safely supplied', () => {
    const res = simulatePipeBreak('WATER', 'PW-5');
    expect(res.valvesToClose.map((v) => v.id)).toEqual(['V-W2']);
    expect(res.impactedBuildings.map((b) => b.id).sort()).toEqual(['W-B1', 'W-B2']);
    expect(res.safeBuildings.map((b) => b.id).sort()).toEqual(['W-B3', 'W-B4']);
    expect(res.affectedHouseholds).toBe(300);
  });

  it('supports GAS and POWER underground networks with non-empty emergency checklist', () => {
    const gas = simulatePipeBreak('GAS', 'PG-7');
    expect(gas.valvesToClose.map((v) => v.id)).toEqual(['V-G3']);
    expect(gas.impactedBuildings.map((b) => b.id).sort()).toEqual(['G-B3', 'G-B4']);
    expect(gas.emergencyChecklist.length).toBeGreaterThanOrEqual(4);

    const power = simulatePipeBreak('POWER', 'PP-5');
    expect(power.valvesToClose.map((v) => v.id)).toEqual(['SW-P2']);
    expect(power.impactedBuildings.map((b) => b.id).sort()).toEqual(['P-B1', 'P-B2']);
  });
});
