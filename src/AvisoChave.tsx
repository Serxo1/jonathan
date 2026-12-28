import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/Layout';
import { acharChave, cabeNoCofre } from '../core/chaves.ts';
import type { IrPara } from './App.tsx';
import { levarAoCofre } from './util.ts';

/** O texto parou aqui porque parece ter um segredo. Some sozinho quando a pessoa tira o trecho. */
export function AvisoChave({ texto, enviar, trocar, irPara }: { texto: string; /** A pessoa diz que não é segredo. */ enviar: () => void; /** Muda o texto. */ trocar?: (novo: string) => void; irPara?: IrPara }) {
  const a = acharChave(texto);
  if (!a) return null;
  const cabe = cabeNoCofre(a.valor);
  return (
    <Banner status="warning" title="Isto parece ter uma chave ou senha"
      description={cabe ? 'Não enviei. No cofre, os agentes usam a chave sem ver o que está escrito.' : 'Não enviei. Senhas de banco e chaves privadas o cofre ainda não guarda: tire o trecho antes de enviar.'}
      endContent={
        <HStack gap={2}>
          <Button size="sm" variant="ghost" label="Não é, enviar" onClick={enviar} />
          {cabe && irPara && trocar ? <Button size="sm" variant="primary" label="Guardar no cofre" onClick={() => { levarAoCofre(a.valor, (nome) => trocar(texto.replaceAll(a.valor, `[cofre: ${nome}]`))); irPara('ajustes', 'cofre'); }} />
            : trocar ? <Button size="sm" variant="primary" label="Tirar o trecho" onClick={() => trocar(texto.replaceAll(a.valor, '[removido]'))} /> : null}
        </HStack>
      } />
  );
}
