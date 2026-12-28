import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { HStack, Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { KeyIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import { useEffect, useState } from 'react';
import { acharChave, SITES_CONHECIDOS } from '../core/chaves.ts';
import type { EstadoCofre, PedidoCofre, Retrato, Segredo } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { Grupo, Linha } from './Linhas.tsx';
import { api, horario, pegarTrazida } from './util.ts';

type Aberto = { segredo?: Segredo; pedido?: PedidoCofre; /** Veio da conversa, antes de ser enviado. */ trazida?: { valor: string; guardou: (nome: string) => void } };

/** `alvo`: o pedido que trouxe a pessoa até aqui, já com o formulário preenchido. */
export function Cofre({ retrato, pedir, alvo }: { retrato: Retrato; pedir: Pedir; alvo?: string }) {
  const { workspace, estado } = retrato;
  const [cofre, setCofre] = useState<EstadoCofre | null>(null);
  const pedidos = (estado.pedidosCofre ?? []).filter((p) => p.estado === 'aberto');
  const [aberto, setAberto] = useState<Aberto | null>(() => { const trazida = pegarTrazida(); const pedido = pedidos.find((p) => p.id === alvo); return pedido ? { pedido } : trazida ? { trazida } : null; });
  const dispensados = (estado.pedidosCofre ?? []).filter((p) => p.estado === 'recusado');
  const [tirar, setTirar] = useState<Segredo | null>(null);
  useEffect(() => { void pedir(api.cofre().then(setCofre)); return api.aoMudarCofre(setCofre); }, []);

  if (!cofre) return <VStack padding={4}><Spinner label="Abrindo o cofre" /></VStack>;
  const daqui = cofre.segredos.filter((s) => s.projetos === 'todos' || s.projetos.includes(workspace.id) || s.fechado);
  const outros = cofre.segredos.length - daqui.length;
  return (
    <Layout height="fill" content={
      <LayoutContent padding={4}>
        <VStack gap={5}>
          <Text color="secondary">Guarde aqui as chaves e senhas que os projetos precisam. Os agentes sabem só o nome de cada uma; quem usa o valor é o Jonathan, na hora.</Text>
          {cofre.problema ? <Banner status="error" title="O cofre não abriu" description={cofre.problema} /> : null}
          {aberto ? (
            <Formulario key={aberto.segredo?.id ?? aberto.pedido?.id ?? 'novo'} {...aberto} projeto={workspace} pedir={pedir} fechar={() => setAberto(null)} />
          ) : (
            <>
              {pedidos.length ? (
                <Grupo titulo="Os agentes precisam de">
                  {pedidos.map((p) => (
                    <Linha key={p.id} icone={KeyIcon} nome={p.servico} explica={p.paraQue || p.nome}>
                      <Button size="sm" variant="ghost" label="Seguir sem" aria-label={`Seguir sem ${p.nome}`} onClick={() => void pedir(api.recusarPedido(workspace.id, p.id))} />
                      <Button size="sm" variant="primary" label="Adicionar" aria-label={`Adicionar ${p.nome}`} onClick={() => setAberto({ pedido: p })} />
                    </Linha>
                  ))}
                </Grupo>
              ) : null}
              <Grupo titulo={`Disponíveis em ${workspace.nome}`} fim={<Button size="sm" label="Guardar uma chave" isDisabled={!!cofre.problema} onClick={() => setAberto({})} />}>
                {!daqui.length ? <Linha icone={LockClosedIcon} nome="Nada guardado ainda" explica="Quando um agente precisar de uma chave, ele pede na conversa e você guarda aqui." /> : null}
                {daqui.map((s) => (
                  <Linha key={s.id} icone={KeyIcon} nome={s.servico}
                    explica={[s.nome, s.fechado && 'não abriu neste Mac: cole de novo ou apague', `só para ${s.sites.join(', ')}`, s.projetos === 'todos' && 'todos os projetos', s.ultimoUso ? `usada ${horario(Date.parse(s.ultimoUso.em))}` : 'ainda não usada'].filter(Boolean).join(' · ')}>
                    <Button size="sm" variant="ghost" label="Mudar" aria-label={`Mudar ${s.nome}`} onClick={() => setAberto({ segredo: s })} />
                    <Button size="sm" variant="ghost" label="Apagar" aria-label={`Apagar ${s.nome}`} onClick={() => setTirar(s)} />
                  </Linha>
                ))}
              </Grupo>
              {dispensados.length ? (
                <Grupo titulo="Dispensadas por você">
                  {dispensados.map((p) => (
                    <Linha key={p.id} icone={KeyIcon} nome={p.servico} explica="Os agentes usam um substituto falso nos testes.">
                      <Button size="sm" variant="ghost" label="Deixar pedir de novo" aria-label={`Deixar pedir ${p.nome} de novo`} onClick={() => void pedir(api.reabrirPedido(workspace.id, p.id))} />
                      <Button size="sm" label="Adicionar" aria-label={`Adicionar ${p.nome}`} onClick={() => setAberto({ pedido: p })} />
                    </Linha>
                  ))}
                </Grupo>
              ) : null}
              {outros ? <Text type="supporting" color="secondary">{outros === 1 ? 'Há mais 1 guardada para outro projeto.' : `Há mais ${outros} guardadas para outros projetos.`}</Text> : null}
              <Usos cofre={cofre} projeto={workspace.id} />
            </>
          )}
        </VStack>
        <AlertDialog isOpen={!!tirar} onOpenChange={(v) => { if (!v) setTirar(null); }} title={`Apagar ${tirar?.nome ?? ''}?`}
          description="O valor sai do cofre e não dá para recuperar por aqui. Se a chave não vai mais ser usada, cancele-a também no site do serviço."
          cancelLabel="Voltar" actionLabel="Apagar" onAction={() => { if (tirar) void pedir(api.removerSegredo(tirar.id)); setTirar(null); }} />
      </LayoutContent>
    } />
  );
}

function Usos({ cofre, projeto }: { cofre: EstadoCofre; projeto: string }) {
  const usos = cofre.usos.filter((u) => u.projeto === projeto).slice(-30).reverse();
  if (!usos.length) return null;
  return (
    <Collapsible defaultIsOpen={false} trigger={<Text type="label">Últimos usos</Text>}>
      <VStack paddingBlock={2}>
        <Grupo>{usos.map((u, i) => <Linha key={i} nome={u.nome} explica={[u.destino, u.tarefa, !u.ok && 'o serviço recusou'].filter(Boolean).join(' · ')}><Text type="supporting" color="secondary">{horario(Date.parse(u.em))}</Text></Linha>)}</Grupo>
      </VStack>
    </Collapsible>
  );
}

/** Pede o mínimo. Com um pedido de um agente, falta só colar o valor. */
function Formulario({ segredo, pedido, trazida, projeto, pedir, fechar }: Aberto & { projeto: { id: string; nome: string }; pedir: Pedir; fechar: () => void }) {
  const [valor, setValor] = useState('');
  const [servico, setServico] = useState(segredo?.servico ?? pedido?.servico ?? '');
  const [nome, setNome] = useState(segredo?.nome ?? pedido?.nome ?? '');
  // Só um site que o próprio app conhece entra preenchido. O que um agente sugeriu, a pessoa confirma.
  const [site, setSite] = useState(segredo?.sites.join(', ') ?? (pedido && SITES_CONHECIDOS.has(pedido.site) ? pedido.site : ''));
  const [cabecalho, setCabecalho] = useState(segredo?.cabecalho ?? '');
  const [todos, setTodos] = useState(segredo?.projetos === 'todos');
  const [producao, setProducao] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const achada = valor ? acharChave(valor) : null;

  const colar = (v: string) => {
    setValor(v);
    setProducao(false);
    const a = acharChave(v);
    if (!a?.nome || segredo) return;
    // Uma chave conhecida diz sozinha de onde é. O que a pessoa já escreveu continua.
    if (!servico) setServico(a.servico!);
    if (!nome) setNome(a.nome);
    if (!site) setSite(a.site!);
  };
  useEffect(() => { if (trazida) colar(trazida.valor); }, []);
  const salvar = async () => {
    setSalvando(true);
    const outros = segredo && segredo.projetos !== 'todos' ? segredo.projetos : [];
    const ok = await pedir(api.guardarSegredo({
      nome, servico, valor, cabecalho, aceitaProducao: producao, sites: site.split(/[\s,]+/).filter(Boolean),
      projetos: todos ? 'todos' : [...new Set([...outros, projeto.id])],
    }, segredo?.id));
    setSalvando(false);
    if (ok) { trazida?.guardou(nome); setValor(''); fechar(); }
  };
  const pronto = !!nome.trim() && (!!valor.trim() || !!segredo) && !!site.trim() && (!achada?.producao || producao);
  const sugerido = pedido?.site && !SITES_CONHECIDOS.has(pedido.site) && site !== pedido.site ? pedido.site : '';

  return (
    <Card padding={4}>
      <VStack gap={4}>
        <VStack gap={1}>
          <Heading level={4}>{segredo ? `Mudar ${segredo.servico}` : pedido ? `Guardar a chave: ${pedido.servico}` : 'Guardar uma chave'}</Heading>
          {pedido?.paraQue ? <Text color="secondary">{pedido.paraQue}</Text> : null}
          {pedido?.onde ? <Text type="supporting" color="secondary">{`Onde conseguir: ${pedido.onde}`}</Text> : null}
        </VStack>
        <TextInput label={segredo ? 'Novo valor' : 'Valor'} type="password" autoComplete="off" hasAutoFocus isOptional={!!segredo} value={valor} onChange={colar}
          placeholder={segredo ? 'Deixe vazio para manter o atual' : 'Cole a chave ou a senha'} description="Depois de guardado, ele não aparece mais, nem para você." />
        {achada?.producao ? (
          <Banner status="warning" title="Esta é uma chave de produção" description="Os testes automáticos vão mexer com dados e dinheiro de verdade. Prefira a chave de teste do serviço."
            endContent={<CheckboxInput label="Usar mesmo assim" value={producao} onChange={setProducao} />} />
        ) : null}
        {pedido ? null : (
          <HStack gap={3} vAlign="start">
            <TextInput label="Serviço" width="100%" value={servico} onChange={setServico} placeholder="Stripe" />
            <TextInput label="Nome no código" width="100%" value={nome} onChange={(v) => setNome(v.toUpperCase().replace(/[\s-]+/g, '_'))} placeholder="STRIPE_SECRET_KEY" />
          </HStack>
        )}
        {pedido && SITES_CONHECIDOS.has(pedido.site) && site === pedido.site ? <Text color="secondary">{`Só será enviada para ${site}.`}</Text> : (
          <VStack gap={2}>
            <TextInput label="Site que recebe a chave" value={site} onChange={setSite} placeholder="api.stripe.com" description="A chave só é entregue a este endereço. Confira na documentação do serviço." />
            {sugerido ? <HStack gap={2} vAlign="center"><Text type="supporting" color="secondary">{`O agente sugeriu ${sugerido}, e eu não conheço este endereço.`}</Text><Button size="sm" variant="ghost" label="É este mesmo" onClick={() => setSite(sugerido)} /></HStack> : null}
          </VStack>
        )}
        <Text type="supporting" color="secondary">Os agentes não veem o valor, mas os programas deles podem fazer tudo o que a chave permite, inclusive nos testes automáticos. Use uma chave de teste ou com permissão limitada.</Text>
        <Collapsible defaultIsOpen={false} trigger={<Text type="label">Avançado</Text>}>
          <VStack paddingBlock={2}>
            <Grupo>
              <Linha nome="Onde vale" explica="Em quais projetos os programas podem usar esta chave.">
                <SegmentedControl label="Onde vale" size="sm" value={todos ? 'todos' : 'este'} onChange={(v) => setTodos(v === 'todos')}>
                  <SegmentedControlItem value="este" label={`Só ${projeto.nome}`} /><SegmentedControlItem value="todos" label="Todos" />
                </SegmentedControl>
              </Linha>
              <Linha nome="Cabeçalho próprio" explica="Só se o serviço usa um nome incomum. Vazio, vale para os mais usados, como Authorization e X-API-Key.">
                <TextInput label="Cabeçalho próprio" isLabelHidden size="sm" width={180} value={cabecalho} onChange={setCabecalho} placeholder="x-minha-chave" />
              </Linha>
            </Grupo>
          </VStack>
        </Collapsible>
        <HStack gap={2}>
          <Button label="Guardar" variant="primary" isDisabled={!pronto} isLoading={salvando} onClick={() => void salvar()} />
          <Button label="Voltar" variant="ghost" onClick={fechar} />
        </HStack>
      </VStack>
    </Card>
  );
}
