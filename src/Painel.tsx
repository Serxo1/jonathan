import { Divider } from '@astryxdesign/core/Divider';
import { Icon } from '@astryxdesign/core/Icon';
import { LayoutPanel, VStack } from '@astryxdesign/core/Layout';
import { List, ListItem } from '@astryxdesign/core/List';
import { Text } from '@astryxdesign/core/Text';
import { BookOpenIcon, CloudIcon, CodeBracketSquareIcon, ComputerDesktopIcon, CubeTransparentIcon, CurrencyDollarIcon, DocumentTextIcon, FolderIcon, PaintBrushIcon, PhotoIcon, PuzzlePieceIcon, ScaleIcon, ShareIcon, ShieldCheckIcon, WindowIcon } from '@heroicons/react/24/outline';
import type { ReactNode } from 'react';
import type { Artefato, Retrato } from '../core/tipos.ts';
import type { IrPara, Pedir } from './App.tsx';
import { Avatar } from './Avatar.tsx';
import { tokensDe } from '../core/precos.ts';
import { ComGasto, dolares, gastoDoProjeto, tokens } from './Gasto.tsx';
import { responsavel } from './Cursores.tsx';
import { api } from './util.ts';

const DESENHO: Record<Artefato['tipo'], typeof FolderIcon> = { pagina: WindowIcon, documento: DocumentTextIcon, imagem: PhotoIcon, diagrama: ShareIcon };

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <VStack gap={1}><Text type="supporting" color="secondary">{titulo}</Text><List density="compact" edge="outset">{children}</List></VStack>;
}
const linha = (icone: typeof FolderIcon) => <Icon icon={icone} size="sm" color="secondary" />;

/** O projeto em um relance: onde ele está, quem trabalha agora, o que já se sabe e o que saiu. */
export function Painel({ retrato, pedir, irPara }: { retrato: Retrato; pedir: Pedir; irPara: IrPara }) {
  const { workspace, estado, git, skills, memorias, travas, artefatos } = retrato;
  const ativas = estado.tarefas.filter((t) => t.status === 'rodando' || t.resgatando);
  const decisoes = estado.mensagens.flatMap((m) => m.decisoes ?? []).filter((d) => d.estado === 'aceita').length;
  const novas = memorias.filter((m) => !m.aceita).length + travas.filter((t) => !t.aceita).length;
  // Os testes tiram muitas fotos; uma linha basta para elas.
  const pecas = artefatos.filter((a) => a.autor !== 'testador');
  const fotos = artefatos.length - pecas.length;
  const gasto = gastoDoProjeto(estado);
  const conta = (n: number) => <Text type="supporting" color="secondary" hasTabularNumbers>{n}</Text>;
  return (
    <LayoutPanel className="painel" width={272} padding={4} hasDivider label="Resumo do projeto">
      <VStack gap={4}>
        <Bloco titulo="Projeto">
          <ListItem startContent={linha(FolderIcon)} label={<Text maxLines={1}>{workspace.nome}</Text>} onClick={() => void pedir(api.abrirPasta(workspace.id))} />
          <ListItem startContent={linha(CodeBracketSquareIcon)} label={<Text maxLines={1}>{git.usa ? git.branch ?? 'Sem branch' : 'Sem Git'}</Text>} endContent={git.usa && git.limpo === false ? <Text type="supporting" color="secondary">sem commit</Text> : undefined} onClick={() => irPara('ajustes', 'projeto')} />
          <ListItem startContent={linha(CloudIcon)} label={<Text maxLines={1}>{git.github ?? 'Fora do GitHub'}</Text>} onClick={() => irPara('ajustes', 'projeto')} />
          {gasto ? <ListItem startContent={linha(CurrencyDollarIcon)} label={<ComGasto gasto={gasto} estado={estado}><Text maxLines={1} hasTabularNumbers>{`${dolares(gasto.usd)} pela API`}</Text></ComGasto>} endContent={<Text type="supporting" color="secondary" hasTabularNumbers>{tokens(tokensDe(gasto)).replace(' tokens', '')}</Text>} /> : null}
        </Bloco>
        <Divider />
        {ativas.length ? (
          <>
            <Bloco titulo="Trabalhando agora">
              {ativas.map((t) => {
                const quem = responsavel(t);
                return <ListItem key={t.id} startContent={<Avatar nome={quem.nome} familia={quem.familia} humor="trabalhando" tamanho={22} />} label={<Text maxLines={1}>{t.titulo}</Text>} onClick={() => irPara('quadro', t.id)} />;
              })}
            </Bloco>
            <Divider />
          </>
        ) : null}
        {retrato.maquina ? (
          <>
            <Bloco titulo="Máquinas">
              <ListItem startContent={linha(ComputerDesktopIcon)} label="Este Mac" onClick={() => irPara('ajustes', 'maquinas')}
                endContent={<Text type="supporting" color="secondary">{retrato.maquina.agentes + retrato.maquina.verificacoes ? `${retrato.maquina.agentes + retrato.maquina.verificacoes} em uso` : 'livre'}</Text>} />
            </Bloco>
            <Divider />
          </>
        ) : null}
        <Bloco titulo="O que a equipe sabe">
          <ListItem startContent={linha(CubeTransparentIcon)} label="Arquitetura" endContent={estado.arquitetura ? undefined : <Text type="supporting" color="secondary">ainda não</Text>} onClick={() => irPara('arquitetura')} />
          <ListItem startContent={linha(ScaleIcon)} label="Decisões" endContent={conta(decisoes)} onClick={() => irPara('decisoes')} />
          <ListItem startContent={linha(BookOpenIcon)} label="Memória" endContent={novas ? <Text type="supporting" color="accent">{`${novas} para ver`}</Text> : conta(memorias.length)} onClick={() => irPara('ajustes', 'memoria')} />
          <ListItem startContent={linha(ShieldCheckIcon)} label="Travas" endContent={conta(travas.length)} onClick={() => irPara('ajustes', 'memoria')} />
          <ListItem startContent={linha(PuzzlePieceIcon)} label="Skills" endContent={conta(skills.length)} onClick={() => irPara('ajustes', 'equipe')} />
        </Bloco>
        {estado.desenhos?.length ? (
          <>
            <Divider />
            <Bloco titulo="Prancheta">
              {[...estado.desenhos].reverse().slice(0, 4).map((d) => <ListItem key={d.id} startContent={linha(PaintBrushIcon)} label={<Text maxLines={1}>{d.titulo}</Text>} endContent={<Text type="supporting" color="secondary">{d.estado === 'criando' ? 'desenhando' : d.estado === 'aprovado' ? 'aprovado' : ''}</Text>} onClick={() => irPara('prancheta', d.id)} />)}
            </Bloco>
          </>
        ) : null}
        {artefatos.length ? (
          <>
            <Divider />
            <Bloco titulo="Saídas">
              {pecas.slice(0, 6).map((a) => <ListItem key={a.id} startContent={linha(DESENHO[a.tipo])} label={<Text maxLines={1}>{a.titulo}</Text>} onClick={() => irPara('artefatos')} />)}
              {fotos ? <ListItem startContent={linha(PhotoIcon)} label="Fotos dos testes" endContent={conta(fotos)} onClick={() => irPara('artefatos')} /> : null}
              {pecas.length > 6 ? <ListItem label={<Text color="secondary">Ver todas</Text>} endContent={conta(pecas.length)} onClick={() => irPara('artefatos')} /> : null}
            </Bloco>
          </>
        ) : null}
      </VStack>
    </LayoutPanel>
  );
}
