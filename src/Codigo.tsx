import { Button } from '@astryxdesign/core/Button';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { HStack, Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { BeakerIcon, CloudIcon, CodeBracketSquareIcon, CommandLineIcon, CursorArrowRaysIcon, EyeIcon, FlagIcon, ShieldCheckIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { useEffect, useRef, useState } from 'react';
import type { ConfigProjeto, Retrato, Verificacao } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { Grupo, Linha } from './Linhas.tsx';
import { api } from './util.ts';

const MAXIMO_VERIFICACOES = 20; // o mesmo limite que o motor aplica

/** Tudo é salvo na hora. O que quase ninguém precisa mexer fica em Avançado. */
export function Codigo({ retrato, pedir }: { retrato: Retrato; pedir: Pedir }) {
  const { config, git, roteiros, workspace: { id } } = retrato;
  const [sugestoes, setSugestoes] = useState<Verificacao[]>([]);
  const [comando, setComando] = useState('');
  const [servidor, setServidor] = useState(config.comandoServidor);
  // Fechar a janela com o texto recém-escrito também salva.
  const servidorAgora = useRef(servidor);
  servidorAgora.current = servidor;
  const salvo = useRef(config.comandoServidor);
  salvo.current = config.comandoServidor;
  const salvarServidor = () => { if (servidorAgora.current !== salvo.current) void pedir(api.configurar(id, { comandoServidor: servidorAgora.current })); };
  useEffect(() => salvarServidor, []);
  useEffect(() => { void pedir(api.sugerirVerificacoes(id).then(setSugestoes)); }, [id]);

  const mudar = (novo: Partial<ConfigProjeto>) => void pedir(api.configurar(id, novo));
  const { verificacoes } = config;
  const sozinho = config.autonomia === 'autonomo';
  const novas = sugestoes.filter((s) => !verificacoes.some((v) => v.id === s.id || v.comando.trim() === s.comando.trim()));
  const cabem = MAXIMO_VERIFICACOES - verificacoes.length;
  const acrescentar = () => {
    if (!comando.trim() || cabem <= 0) return;
    mudar({ verificacoes: [...verificacoes, { id: `v-${Date.now().toString(36)}`, nome: comando.trim().slice(0, 80), comando: comando.trim().slice(0, 1000), rede: false, preparo: false, limiteMin: 10 }] });
    setComando('');
  };

  return (
    <Layout height="fill" content={
      <LayoutContent padding={4}>
        <VStack gap={5}>
          <Grupo titulo="Como ele trabalha">
            <Linha icone={SparklesIcon} nome="Autonomia" explica={sozinho ? 'Planeja, constrói, testa e entrega. Só chama se travar.' : 'Espera seu ok em cada decisão, plano e entrega.'}>
              <SegmentedControl label="Autonomia" size="sm" value={config.autonomia} onChange={(v) => void pedir(api.escolherModo(id, v === 'autonomo' ? 'autonomo' : 'acompanhar'))}>
                <SegmentedControlItem value="autonomo" label="Sozinho" /><SegmentedControlItem value="acompanhar" label="Eu aprovo" />
              </SegmentedControl>
            </Linha>
            {sozinho ? (
              <Linha icone={FlagIcon} nome="Quando terminar" explica={config.aoTerminar === 'pr' ? 'Envia o código ao GitHub sem perguntar antes.' : config.aoTerminar === 'esperar' ? 'Deixa pronto e avisa você.' : 'O trabalho aprovado entra direto na sua pasta.'}>
                <Selector label="Quando terminar" isLabelHidden size="sm" width={200} value={config.aoTerminar} onChange={(v) => mudar({ aoTerminar: v === 'pr' || v === 'esperar' ? v : 'juntar' })}
                  options={[{ value: 'juntar', label: 'Juntar no projeto' }, { value: 'pr', label: 'Abrir PR no GitHub' }, { value: 'esperar', label: 'Esperar por mim' }]} />
              </Linha>
            ) : null}
          </Grupo>

          <Grupo titulo="Controle de qualidade">
            <Linha icone={EyeIcon} nome="Revisão por outra IA" explica="Um modelo diferente lê o código antes de ele entrar."><Switch label="Revisão por outra IA" isLabelHidden value={config.revisarCodigo} onChange={(revisarCodigo) => mudar({ revisarCodigo })} /></Linha>
            <Linha icone={CursorArrowRaysIcon} nome="Testar na tela" explica="Um agente usa o projeto em um navegador isolado, como uma pessoa usaria."><Switch label="Testar na tela" isLabelHidden value={config.testarNaTela} onChange={(testarNaTela) => mudar({ testarNaTela })} /></Linha>
            <Linha icone={ShieldCheckIcon} nome="Impedir que erros voltem" explica="Cada erro corrigido pode virar uma regra que o acusa se ele reaparecer."><Switch label="Impedir que erros voltem" isLabelHidden value={config.sugerirTravas} onChange={(sugerirTravas) => mudar({ sugerirTravas })} /></Linha>
          </Grupo>

          <Grupo titulo="Testes que rodam em toda tarefa" fim={novas.length > 1 && cabem >= novas.length ? <Button size="sm" variant="ghost" label="Usar todos" onClick={() => mudar({ verificacoes: [...verificacoes, ...novas] })} /> : null}>
            {!verificacoes.length ? <Linha icone={BeakerIcon} nome={sozinho ? 'Automático' : 'Nenhum escolhido'} explica={sozinho ? 'Ele usa os testes que o projeto já tem. Escolha abaixo só se quiser fixar quais.' : novas.length ? 'Escolha abaixo. Sem testes, o trabalho entra sem ser conferido.' : 'Este projeto ainda não tem testes que eu reconheça.'} /> : null}
            {verificacoes.map((v) => (
              <Linha key={v.id} icone={BeakerIcon} nome={v.nome} explica={[v.comando !== v.nome && v.comando, v.preparo && 'prepara o projeto', v.rede && 'usa internet'].filter(Boolean).join(' · ') || undefined}>
                <Button size="sm" variant="ghost" label="Tirar" aria-label={`Tirar ${v.nome}`} onClick={() => mudar({ verificacoes: verificacoes.filter((x) => x.id !== v.id) })} />
              </Linha>
            ))}
            {novas.map((s) => (
              <Linha key={s.id} icone={CommandLineIcon} nome={s.nome} explica={`Encontrado no projeto${s.rede ? ' · usa internet' : ''}${s.preparo ? ' · prepara o projeto' : ''}`}>
                <Button size="sm" label="Usar" aria-label={`Usar ${s.nome}`} isDisabled={cabem <= 0} onClick={() => mudar({ verificacoes: [...verificacoes, s] })} />
              </Linha>
            ))}
          </Grupo>

          <Grupo titulo="Histórico e GitHub">
            {!git.usa ? (
              <Linha icone={CodeBracketSquareIcon} nome="Sem histórico" explica="Com o Git, cada agente trabalha em uma cópia separada e dá para voltar atrás. Fica só neste Mac.">
                <Button size="sm" variant="primary" label="Ativar" clickAction={async () => { await pedir(api.iniciarGit(id)); }} />
              </Linha>
            ) : (
              <Linha icone={CodeBracketSquareIcon} nome={git.branch ?? 'Sem branch'} explica={!git.temCommits ? 'Ainda não há nenhum ponto salvo. Faça o primeiro commit para os agentes começarem.' : git.limpo === false ? 'Há mudanças suas sem commit, que os agentes não enxergam.' : 'Tudo salvo.'} />
            )}
            <Linha icone={CloudIcon} nome="GitHub" explica={git.github ?? 'Este projeto não está ligado a um repositório.'} />
            {git.github ? <Linha nome="Economizar minutos do Actions" explica="Não roda de novo no GitHub o que já passou aqui. Desligue se o repositório exige esses testes para aceitar um PR."><Switch label="Economizar minutos do Actions" isLabelHidden value={config.economizarActions} onChange={(economizarActions) => mudar({ economizarActions })} /></Linha> : null}
          </Grupo>

          <Collapsible defaultIsOpen={false} trigger={<Text type="label">Avançado</Text>}>
            <VStack gap={5} paddingBlock={2}>
              <Grupo>
                <Linha nome="Tentativas antes de pedir ajuda" explica="Quantas vezes um agente tenta corrigir a mesma tarefa."><NumberInput label="Tentativas" isLabelHidden size="sm" width={110} min={1} max={10} isIntegerOnly hasNumberSteppers value={config.maxRodadas} onChange={(maxRodadas) => mudar({ maxRodadas })} /></Linha>
                <Linha nome="Uma cópia separada por tarefa" explica="Permite vários agentes ao mesmo tempo. Precisa do histórico ativado."><Switch label="Uma cópia separada por tarefa" isLabelHidden value={config.usarGit} onChange={(usarGit) => mudar({ usarGit })} /></Linha>
                <Linha nome="Comando que abre o projeto" explica="Vazio, ele descobre sozinho."><TextInput label="Comando que abre o projeto" isLabelHidden size="sm" width={200} placeholder="npm run dev" value={servidor} onChange={setServidor} onBlur={salvarServidor} onEnter={salvarServidor} /></Linha>
                <Linha nome="Acrescentar um teste" explica="Qualquer comando do terminal. Roda isolado e sem internet.">
                  <TextInput label="Comando do teste" isLabelHidden size="sm" width={200} placeholder="npm run lint" value={comando} onChange={setComando} onEnter={acrescentar} />
                  <Button size="sm" label="Acrescentar" isDisabled={!comando.trim() || cabem <= 0} onClick={acrescentar} />
                </Linha>
              </Grupo>
              {roteiros.length ? (
                <Grupo titulo="Testes na tela guardados">
                  {roteiros.map((r) => <Linha key={r.id} nome={r.titulo}><Button size="sm" variant="ghost" label="Tirar" aria-label={`Tirar ${r.titulo}`} onClick={() => void pedir(api.removerRoteiro(id, r.id))} /></Linha>)}
                </Grupo>
              ) : null}
            </VStack>
          </Collapsible>
          <HStack><Text type="supporting" color="secondary">As mudanças são salvas na hora.</Text></HStack>
        </VStack>
      </LayoutContent>
    } />
  );
}
