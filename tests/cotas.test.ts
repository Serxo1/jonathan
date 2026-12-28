import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cotasGuardadas, janelasDoAgy, janelasDoClaude, restanteDe, usadoAgora } from '../core/cotas.ts';

test('Claude: cada janela com uso e renovação; plano sem 5 h mostra só a semanal', () => {
  const j = janelasDoClaude({ seven_day_opus: { utilization: 0.5, resetsAt: 30 }, seven_day: { utilization: 0.15, resetsAt: 20 }, five_hour: { utilization: 0.2, resetsAt: 10 }, x: { status: 'allowed' } });
  assert.deepEqual(j, [{ id: '5h', usado: 0.2, renovaEm: 10_000 }, { id: 'semanal', usado: 0.15, renovaEm: 20_000 }, { id: 'seven_day_opus', usado: 0.5, nome: 'Semanal, só Opus', renovaEm: 30_000 }]);
  assert.deepEqual(janelasDoClaude({ seven_day: { utilization: 0.4 } }), [{ id: 'semanal', usado: 0.4 }]);
  assert.deepEqual(janelasDoClaude(undefined), []);
});
test('Antigravity: converte o que resta em uso', () => {
  const [a, b] = janelasDoAgy([{ window: 'weekly', remaining_fraction: 0.75, reset_time: '2030-01-02T00:00:00Z' }, { window: '5h', remaining_fraction: 0, reset_time: 'x' }]);
  assert.deepEqual([a, b], [{ id: '5h', usado: 1 }, { id: 'semanal', usado: 0.25, renovaEm: Date.parse('2030-01-02T00:00:00Z') }]);
});
test('janela que já renovou conta como zero, e um arquivo estranho não atrapalha', () => {
  assert.equal(usadoAgora({ id: '5h', usado: 0.9, renovaEm: 5 }, 10), 0);
  assert.equal(restanteDe([{ id: '5h', usado: 0.9, renovaEm: 5 }, { id: 'semanal', usado: 0.25, renovaEm: 50 }], 10), 0.75);
  assert.deepEqual(cotasGuardadas([{ grupo: 'claude', janelas: [{ id: '5h', usado: 0.9, renovaEm: 5 }, { id: 'z', usado: 'a' }], esgotadaAte: 5 }, { grupo: 1 }, null], 10), [{ grupo: 'claude', janelas: [{ id: '5h', usado: 0.9, renovaEm: 5 }], restante: 1 }]);
  assert.deepEqual(cotasGuardadas({}), []);
});
