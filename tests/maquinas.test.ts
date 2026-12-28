import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerTailscale, listarMaquinas } from '../core/maquinas.ts';

test('tailscale: só computadores da própria pessoa, ligados primeiro', () => {
  const p = (x: object) => ({ ID: 'x', UserID: 1, OS: 'linux', Online: true, TailscaleIPs: ['100.1.2.3', 'fd7a::1'], ...x });
  const l = lerTailscale({ Self: { UserID: 1 }, Peer: {
    a: p({ ID: 'a', HostName: 'desligada', Online: false }), b: p({ ID: 'b', HostName: 'vps', sshHostKeys: ['k'] }), c: p({ ID: 'c', HostName: 'celular', OS: 'iOS' }),
    d: p({ ID: 'd', HostName: 'de-outro', UserID: 2 }), e: p({ ID: 'e', HostName: 'servidor', UserID: 9, Tags: ['tag:srv'] }), f: p({ ID: 'f', HostName: 'mau\u0007nome', OS: 'windows' }), g: null,
  } });
  assert.deepEqual(l.map((x) => [x.maquina.nome, x.maquina.sistema, x.maquina.ssh, x.ip]), [['maunome', 'Windows', undefined, '100.1.2.3'], ['servidor', 'Linux', undefined, '100.1.2.3'], ['vps', 'Linux', true, '100.1.2.3'], ['desligada', 'Linux', undefined, '100.1.2.3']]);
  assert.deepEqual(lerTailscale(null), []);
});
test('tailscale ausente ou com erro: sobra este computador', async () => {
  assert.deepEqual([(await listarMaquinas(null)).tailscale, (await listarMaquinas('/usr/bin/false')).tailscale], ['ausente', 'desligado']);
});
