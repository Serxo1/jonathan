import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { List, ListItem } from '@astryxdesign/core/List';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useState } from 'react';
import type { Plano, Retrato, Tarefa } from '../core/tipos.ts';
import type { IrPara, Pedir } from './App.tsx';
import { DialogoDiferenca } from './Diferenca.tsx';
import { espera, Faixa, passo, Rosto } from './Quadro.tsx';
import { STATUS } from './util.ts';
import { Vivo } from './Vivo.tsx';

const situacao = (t: Tarefa, todas: Tarefa[]) => (t.resgatando ? 'O arquiteto procura uma saída' : t.naFila ? 'Esperando vaga no computador' : passo(t) ?? espera(t, todas) ?? STATUS[t.status].nome);

/** O plano aprovado vira o próprio andamento: quem faz o quê, agora, sem sair da conversa. */
export function Andamento({ plano, retrato, pedir, irPara }: { plano: Plano & { criadas?: string[] }; retrato: Retrato; pedir: Pedir; irPara: IrPara }) {
  const { estado, workspace } = retrato;
  const [diferenca, setDiferenca] = useState<{ alvo: { plano: string } | { tarefa: string }; titulo: string } | null>(null);
  const tarefas = estado.tarefas.filter((t) => plano.criadas?.includes(t.id));
  const curso = estado.planos?.find((p) => p.id === tarefas.find((t) => t.plano)?.plano);
  const aberto = curso && (curso.estado === 'andamento' || curso.estado === 'pronto');
  const feitas = tarefas.filter((t) => t.status === 'concluida').length;
  return (
    <Card>
      <VStack gap={3}>
        <HStack gap={3} vAlign="start" hAlign="between">
          <Heading level={4}>{plano.objetivo}</Heading>
          <Button size="sm" style={{ flexShrink: 0 }} variant="ghost" label="Ver quadro" onClick={() => irPara('quadro')} />
        </HStack>
        <List hasDividers density="compact" edge="outset">
          {tarefas.map((t) => (
            <ListItem key={t.id} startContent={<Rosto t={t} tamanho={26} />} label={<Text>{t.titulo}</Text>}
              description={<Text type="supporting" color="secondary" maxLines={2}>{t.status === 'atencao' && t.motivo && !t.resgatando ? t.motivo : situacao(t, estado.tarefas)}</Text>}
              onClick={() => irPara('quadro', t.id)} />
          ))}
        </List>
        {tarefas.map((t) => <Vivo key={t.id} projeto={workspace.id} tarefa={t.id} />)}
        {aberto ? <Faixa semTitulo p={curso} retrato={retrato} pedir={pedir} verMudancas={(alvo, titulo) => setDiferenca({ alvo, titulo })} aoEntregar={() => {}} />
          : curso?.pr && /^https:\/\//.test(curso.pr) ? <Link href={curso.pr} isExternalLink newTabLabel="(abre no navegador)">Ver o PR no GitHub</Link>
          : <Text type="supporting" color="secondary">{curso?.estado === 'entregue' ? 'Entregue.' : curso?.estado === 'descartado' ? 'Descartado.' : `${feitas} de ${tarefas.length} prontas.`}</Text>}
        {!aberto && curso?.problema ? <Text type="supporting" color="secondary">{curso.problema}</Text> : null}
      </VStack>
      {diferenca ? <DialogoDiferenca id={workspace.id} alvo={diferenca.alvo} titulo={diferenca.titulo} aberto fechar={() => setDiferenca(null)} /> : null}
    </Card>
  );
}
