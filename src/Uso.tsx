import { HoverCard } from '@astryxdesign/core/HoverCard';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { ReactNode } from 'react';
import { usadoAgora } from '../core/cotas.ts';
import type { EstadoCota, IdProvedor, JanelaCota } from '../core/tipos.ts';
import { GRUPOS } from './util.ts';

const DO_PROVEDOR: Record<IdProvedor, string[]> = { claude: ['claude'], agy: ['agy-gemini', 'agy-3p'] };
const NOMES: Record<string, string> = { '5h': 'Limite de 5 horas', semanal: 'Limite semanal' };
const nomeDa = (j: JanelaCota) => NOMES[j.id] ?? j.nome ?? j.id;
const cento = (n: number) => `${Math.round(n * 100)}%`;
const cor = (n: number) => (n >= 0.9 ? 'var(--color-error)' : n >= 0.7 ? 'var(--color-warning)' : 'var(--color-accent)');

/** Quando a janela zera: só a hora, se for nas próximas 24; senão, o dia também. */
function renova(ms: number): string {
  const d = new Date(ms);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return ms - Date.now() < 24 * 3_600_000 ? `renova às ${hora}` : `renova ${d.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })}, ${hora}`;
}

export const cotasDe = (id: IdProvedor, cotas: EstadoCota[]) => cotas.filter((c) => DO_PROVEDOR[id].includes(c.grupo) && c.janelas?.length);
/** O limite mais perto de acabar: é ele que para o trabalho primeiro. */
export const maiorUso = (cotas: EstadoCota[]): number | undefined => {
  const usos = cotas.flatMap((c) => (c.janelas ?? []).map((j) => usadoAgora(j)));
  return usos.length ? Math.max(...usos) : undefined;
};
export const resumoDoUso = (cotas: EstadoCota[]) => { const u = maiorUso(cotas); return u === undefined ? 'uso ainda desconhecido' : `${cento(u)} do limite mais usado`; };

/** Anel de uso em volta do que estiver dentro. Sem leitura, fica só o trilho. */
export function Donut({ usado, tamanho = 26, children }: { usado?: number; tamanho?: number; children?: ReactNode }) {
  const traco = tamanho >= 40 ? 4 : 2.5;
  const raio = (tamanho - traco) / 2;
  const volta = 2 * Math.PI * raio;
  // Um uso pequeno ainda precisa ser visto.
  const parte = usado === undefined || usado <= 0 ? 0 : Math.max(0.03, Math.min(1, usado));
  return (
    <HStack hAlign="center" vAlign="center" style={{ position: 'relative', width: tamanho, height: tamanho, flexShrink: 0 }}>
      <svg width={tamanho} height={tamanho} aria-hidden style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
        <circle cx={tamanho / 2} cy={tamanho / 2} r={raio} fill="none" stroke="var(--color-border-emphasized)" strokeWidth={traco} />
        {parte ? <circle cx={tamanho / 2} cy={tamanho / 2} r={raio} fill="none" stroke={cor(usado!)} strokeWidth={traco} strokeLinecap={parte < 1 ? 'round' : 'butt'} strokeDasharray={`${parte * volta} ${volta}`} style={{ transition: 'stroke-dasharray 400ms ease' }} /> : null}
      </svg>
      {children}
    </HStack>
  );
}

/** Cada limite que o plano da pessoa tem, com quanto já foi e quando volta. */
export function Janelas({ cotas }: { cotas: EstadoCota[] }) {
  if (!cotas.length) return <Text type="supporting" color="secondary">O uso aparece depois da primeira tarefa com esta assinatura.</Text>;
  return (
    <VStack gap={3}>
      {cotas.map((c) => (
        <VStack key={c.grupo} gap={1.5}>
          {cotas.length > 1 ? <Text type="supporting" weight="medium">{GRUPOS[c.grupo]?.replace('Antigravity: ', 'Modelos ') ?? c.grupo}</Text> : null}
          {c.janelas!.map((j) => {
            const u = usadoAgora(j);
            const venceu = (j.renovaEm ?? Infinity) <= Date.now();
            return (
              <HStack key={j.id} gap={2} vAlign="center">
                <Donut usado={u} tamanho={18} />
                <VStack>
                  <HStack gap={2} vAlign="center"><Text type="supporting">{nomeDa(j)}</Text><Text type="supporting" weight="semibold" hasTabularNumbers>{cento(u)}</Text></HStack>
                  <Text type="supporting" color="secondary">{venceu ? 'já renovou' : j.renovaEm ? renova(j.renovaEm) : 'usado'}</Text>
                </VStack>
              </HStack>
            );
          })}
        </VStack>
      ))}
    </VStack>
  );
}

/** O anel da lateral, com os limites ao passar o mouse. */
export function AnelDeUso({ nome, cotas, children }: { nome: string; cotas: EstadoCota[]; children: ReactNode }) {
  return (
    <HoverCard placement="above" delay={150} focusTrigger="never" touchTrigger="none" label={`Uso de ${nome}`} content={<VStack gap={2}><Text weight="medium">{nome}</Text><Janelas cotas={cotas} /></VStack>}>
      <Donut usado={maiorUso(cotas)}>{children}</Donut>
    </HoverCard>
  );
}
