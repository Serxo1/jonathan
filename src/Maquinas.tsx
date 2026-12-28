import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { HStack, Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { Spinner } from '@astryxdesign/core/Spinner';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { ComputerDesktopIcon, ServerIcon } from '@heroicons/react/24/outline';
import { useEffect, useState } from 'react';
import type { ListaMaquinas, Maquina } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { Grupo, Linha } from './Linhas.tsx';
import { api } from './util.ts';

const estado = (m: Maquina) => (m.origem === 'esta' ? 'Tudo roda aqui hoje' : !m.ligada ? 'Desligada ou fora da rede' : m.ssh ? 'Ligada, aceita SSH' : 'Ligada, sem SSH');

export function Maquinas({ pedir }: { pedir: Pedir }) {
  const [lista, setLista] = useState<ListaMaquinas | null>(null);
  const buscar = () => { setLista(null); void pedir(api.maquinas().then(setLista)); };
  useEffect(buscar, []);
  return (
    <Layout height="fill" content={
      <LayoutContent padding={4}>
        <VStack gap={5}>
          <VStack gap={2}>
            <Text color="secondary">Encontradas pelo Tailscale. O app só olha a lista: não entrou em nenhuma. Mandar trabalho para elas, como tarefas que pedem GPU, chega na próxima etapa.</Text>
          </VStack>
          {!lista ? <Spinner label="Procurando" /> : (
            <Grupo>
              {lista.maquinas.map((m) => (
                <Linha key={m.id} icone={m.sistema === 'Linux' ? ServerIcon : ComputerDesktopIcon} nome={m.nome} explica={[m.sistema, m.detalhe].filter(Boolean).join(' · ')}>
                  <Text type="supporting" color="secondary">{estado(m)}</Text>
                  <StatusDot variant={!m.ligada ? 'neutral' : m.origem === 'esta' || m.ssh ? 'success' : 'warning'} label="" />
                </Linha>
              ))}
            </Grupo>
          )}
          {lista && lista.tailscale !== 'ativo' ? <Banner status="info" title={lista.tailscale === 'ausente' ? 'O Tailscale não está instalado' : 'O Tailscale está desligado'} description="Com ele ligado, as suas outras máquinas aparecem aqui sozinhas." /> : null}
          <HStack><Button label="Procurar de novo" size="sm" isDisabled={!lista} onClick={buscar} /></HStack>
        </VStack>
      </LayoutContent>
    } />
  );
}
