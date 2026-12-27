import { Button } from '@astryxdesign/core/Button';
import { DropdownMenu, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { HStack } from '@astryxdesign/core/Layout';
import { StatusDot, type StatusDotVariant } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Toolbar } from '@astryxdesign/core/Toolbar';
import { CodeBracketIcon, FolderOpenIcon } from '@heroicons/react/24/outline';
import type { ComponentProps } from 'react';
import type { Retrato } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { ESPACO_CONTROLES, IconePainel } from './Janela.tsx';
import { api } from './util.ts';

const Resumo = (p: ComponentProps<'svg'>) => <IconePainel lado="direita" {...p} />;

const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** O que está acontecendo no projeto, do mais ao menos urgente. */
export function situacao(r: Retrato): { cor: StatusDotVariant; texto: string; vivo?: boolean } {
  const { tarefas, planos, missao } = r.estado;
  const rodando = tarefas.filter((t) => t.status === 'rodando').length;
  const travadas = tarefas.filter((t) => t.status === 'atencao' && !t.resgatando).length;
  if (r.fazendo) return { cor: 'accent', texto: r.fazendo, vivo: true };
  if (r.arquitetoPensando) return { cor: 'accent', texto: 'Arquiteto pensando', vivo: true };
  const resgatadas = tarefas.filter((t) => t.resgatando);
  if (resgatadas.length) return { cor: 'accent', texto: `Procurando uma saída para ${resgatadas.map((t) => t.id).join(', ')}`, vivo: true };
  if (rodando) return { cor: 'accent', texto: `${contar(rodando, 'agente trabalhando', 'agentes trabalhando')}${r.maquina?.esperando ? `, ${r.maquina.esperando} esperando vaga` : ''}`, vivo: true };
  if (r.brainstormPensando || r.equipePensando) return { cor: 'accent', texto: r.equipePensando ? 'Montando a equipe' : 'Facilitador pensando', vivo: true };
  if (travadas) return { cor: 'warning', texto: contar(travadas, 'tarefa precisa de você', 'tarefas precisam de você') };
  if (missao?.situacao === 'parada') return { cor: 'warning', texto: 'Esperando você' };
  if (planos?.some((p) => p.estado === 'pronto')) return { cor: 'warning', texto: 'Plano pronto para entregar' };
  if (parado(r)) return { cor: 'neutral', texto: 'Pausado' };
  return { cor: 'success', texto: 'Pronto' };
}

/** Há trabalho esperando a fila andar. */
const parado = ({ estado: e }: Retrato) => e.pausado && (e.missao?.situacao === 'executando' || e.tarefas.some((t) => t.status === 'aguardando'));

export function Topo({ titulo, retrato, pedir, editores, semLateral, painel, alternarPainel }: { titulo: string; retrato: Retrato; pedir: Pedir; editores: string[]; semLateral: boolean; painel?: boolean; alternarPainel: () => void }) {
  const s = situacao(retrato);
  const { id } = retrato.workspace;
  return (
    <Toolbar
      label="Projeto" size="sm" dividers={['bottom']} className="arrastar topo"
      startContent={
        <HStack gap={3} vAlign="center" style={semLateral ? { marginInlineStart: ESPACO_CONTROLES - 12 } : undefined}>
          <Heading level={1} type="display-3" style={{ font: 'inherit', fontWeight: 600 }}>{titulo}</Heading>
          <HStack gap={2} vAlign="center" role="status"><StatusDot variant={s.cor} label="" isPulsing={s.vivo} /><Text type="supporting" color="secondary" maxLines={1}>{s.texto}</Text></HStack>
          {parado(retrato) ? <Button size="sm" label="Continuar" onClick={() => void pedir(api.pausar(id, false))} /> : null}
          {retrato.fazendo || retrato.estado.tarefas.some((t) => t.resgatando) ? <Button size="sm" variant="ghost" label="Parar" onClick={() => void pedir(api.pararConversa(id))} /> : null}
        </HStack>
      }
      endContent={
        <HStack gap={1} vAlign="center">
          <DropdownMenu hasChevron={false} button={{ label: 'Abrir pasta', isIconOnly: true, tooltip: 'Abrir pasta', size: 'sm', variant: 'ghost', icon: <Icon icon={FolderOpenIcon} size="sm" /> }} alignment="end">
            <DropdownMenuItem icon={FolderOpenIcon} label="Mostrar no Finder" onClick={() => void pedir(api.abrirPasta(id))} />
            {editores.map((e) => <DropdownMenuItem key={e} icon={CodeBracketIcon} label={`Abrir no ${e}`} onClick={() => void pedir(api.abrirPasta(id, e))} />)}
          </DropdownMenu>
          {painel === undefined ? null : <IconButton size="sm" variant="ghost" aria-pressed={painel} label={painel ? 'Esconder resumo do projeto' : 'Mostrar resumo do projeto'} tooltip={painel ? 'Esconder resumo' : 'Mostrar resumo'} icon={<Icon icon={Resumo} size="sm" />} onClick={alternarPainel} />}
        </HStack>
      }
    />
  );
}
