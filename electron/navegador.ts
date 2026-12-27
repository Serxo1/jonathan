// Navegador dos testes na tela: uma janela oculta e descartável que só alcança o servidor do projeto.
import { BrowserWindow, session } from 'electron';
import { randomUUID } from 'node:crypto';
import type { Pagina } from '../core/roteiro.ts';

const MUNDO = 1001;
const PRAZO_CARGA = 20_000;
const MAX_ERROS = 50;
const MAX_TELA = 6 * 1024;
const MAX_FOTO = 1_500_000;
const MARCA = '__jonathan_dialogo__';

// Diálogos nativos travariam uma janela que ninguém vê: a página recebe respostas prontas e avisa pelo console.
const DIALOGOS = `(() => {
  const avisar = console.debug.bind(console);
  const dizer = (tipo, texto) => avisar('${MARCA}', tipo, String(texto ?? '').slice(0, 300));
  window.alert = (t) => { dizer('alert', t); };
  window.confirm = (t) => { dizer('confirm', t); return true; };
  window.prompt = (t, padrao) => { dizer('prompt', t); return String(padrao ?? ''); };
  window.print = () => { dizer('print', ''); };
})()`;

/**
 * Roda em um mundo isolado: o código da página não enxerga nem altera estas funções,
 * e escrever `value` daqui passa por fora do rastreador do React, que então percebe a mudança.
 */
function naPagina(pedido: { op: string; alvo?: string; texto?: string; modo?: string }) {
  const INTERATIVOS = 'a[href],button,input,select,textarea,summary,label,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=radio],[role=switch],[role=combobox],[role=textbox],[contenteditable=""],[contenteditable=true],[onclick],[tabindex]:not([tabindex="-1"])';
  const EDITAVEIS = 'input:not([type=button]):not([type=submit]):not([type=reset]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]):not([type=image]),textarea,[contenteditable=""],[contenteditable=true],[role=textbox],[role=searchbox],[role=combobox]';
  const limpo = (t: unknown) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const chave = (t: unknown) => limpo(t).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s*[*:]$/, '');
  const secreto = (el: any) => el.type === 'password' || /password/i.test(el.getAttribute?.('autocomplete') ?? '');

  const todos: any[] = [];
  const juntar = (raiz: Document | ShadowRoot) => {
    for (const el of raiz.querySelectorAll('*')) { todos.push(el); if (el.shadowRoot) juntar(el.shadowRoot); }
  };
  juntar(document);

  const visivel = (el: any) => {
    if (el.tagName === 'OPTION') return false;
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  };
  const rotulos = (el: any): string[] => {
    const por = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((id: string) => id && (el.getRootNode() as Document).getElementById(id)?.textContent).filter(Boolean);
    const daLabel = [...(el.labels ?? [])].map((l: any) => {
      const copia = l.cloneNode(true);
      copia.querySelectorAll('select,textarea').forEach((x: any) => x.remove());
      return copia.textContent;
    });
    return [el.getAttribute('aria-label'), ...por, ...daLabel].map(limpo).filter(Boolean);
  };
  const textoDe = (el: any) => limpo(el.matches('input,select,textarea') ? '' : el.innerText ?? el.textContent);
  /** Em ordem de preferência: rótulos, texto na tela, e o resto. */
  const nomes = (el: any): [string, number][] => [
    ...rotulos(el).map((n): [string, number] => [n, 30]),
    [textoDe(el), 20],
    [el.matches('input[type=button],input[type=submit],input[type=reset]') ? limpo(el.value) : '', 20],
    [limpo(el.getAttribute('placeholder')), 10],
    [limpo(el.getAttribute('title')), 5],
    [limpo(el.getAttribute('alt') ?? el.querySelector?.('img[alt]')?.getAttribute('alt')), 5],
    [el.matches('input,select,textarea') ? limpo(el.getAttribute('name')) : '', 1],
  ];
  const nomeDe = (el: any) => nomes(el).find(([n]) => n)?.[0].slice(0, 80) ?? '';
  const tipoDe = (el: any) => {
    const papel = el.getAttribute('role');
    const tag = el.tagName.toLowerCase();
    if (tag === 'a' || papel === 'link') return 'link';
    if (tag === 'select') return 'lista';
    if (tag === 'button' || papel === 'button' || (tag === 'input' && ['button', 'submit', 'reset'].includes(el.type))) return 'botão';
    if (tag === 'input' && (el.type === 'checkbox' || el.type === 'radio')) return el.type === 'radio' ? 'opção' : 'caixa';
    if (tag === 'input' || tag === 'textarea') return `campo${el.type && el.type !== 'text' && tag === 'input' ? `:${el.type}` : ''}`;
    return papel || tag;
  };
  const seletor = (s: string) => { try { return todos.filter((el) => el.matches(s)); } catch { return []; } };

  function achar(alvo: string, modo: string): any[] {
    const q = chave(alvo);
    const pareceSeletor = /^[#.[]|[>[]/.test(alvo);
    const pool = todos.filter((el) => visivel(el) && (modo === 'escrever' ? el.matches(EDITAVEIS) : modo === 'escolher' ? el.matches('select,[role=combobox],[role=listbox]') : true));
    const porCss = () => seletor(alvo).filter((el) => pool.includes(el));
    if (pareceSeletor) { const r = porCss(); if (r.length) return r; }
    const achados: { el: any; pontos: number; interativo: number; tamanho: number; ordem: number }[] = [];
    pool.forEach((el, ordem) => {
      let pontos = 0;
      for (const [nome, peso] of nomes(el)) {
        const n = chave(nome);
        if (!n || !q) continue;
        const grau = n === q ? 3 : n.startsWith(q) ? 2 : n.includes(q) ? 1 : 0;
        if (grau) pontos = Math.max(pontos, grau * 100 + peso);
      }
      if (pontos) achados.push({ el, pontos, interativo: modo === 'clicar' && el.closest(INTERATIVOS) ? 1 : 0, tamanho: textoDe(el).length, ordem });
    });
    // Um texto exato vence; depois, o que dá para clicar; por fim, o elemento mais específico.
    achados.sort((a, b) => Math.floor(b.pontos / 100) - Math.floor(a.pontos / 100) || b.interativo - a.interativo || b.pontos - a.pontos || a.tamanho - b.tamanho || a.ordem - b.ordem);
    if (achados.length) {
      const grau = (x: (typeof achados)[number]) => Math.floor(x.pontos / 100) * 10 + x.interativo;
      return achados.filter((x) => grau(x) === grau(achados[0]!)).map((x) => x.el);
    }
    return pareceSeletor ? [] : porCss();
  }

  const semAlvo = (alvo: string, modo: string) => {
    const palavras = chave(alvo).split(' ').filter(Boolean);
    const lista = todos.filter((el) => visivel(el) && el.matches(modo === 'escrever' ? EDITAVEIS : modo === 'escolher' ? 'select,[role=combobox]' : `${INTERATIVOS},h1,h2,h3`) && el.tagName !== 'LABEL')
      .map((el) => ({ texto: `${tipoDe(el)} "${nomeDe(el)}"`, pontos: palavras.filter((p) => chave(nomeDe(el)).includes(p.slice(0, 4))).length }))
      .sort((a, b) => b.pontos - a.pontos).slice(0, 8).map((x) => x.texto);
    return `Não achei "${alvo}" na tela. ${lista.length ? `Há: ${lista.join(', ')}.` : 'Não há controles desse tipo visíveis.'}`;
  };

  /** Rola até o elemento e devolve o ponto a clicar, ou por que não dá. */
  function ponto(el: any): { x: number; y: number } | { erro: string } {
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    if (el.matches(':disabled') || el.closest('[aria-disabled=true],[inert]') || el.control?.disabled) return { erro: 'está desativado' };
    const r = el.getClientRects()[0] ?? el.getBoundingClientRect();
    const x = Math.round((Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2);
    const y = Math.round((Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2);
    let topo: any = document.elementFromPoint(x, y);
    while (topo?.shadowRoot) { const dentro = topo.shadowRoot.elementFromPoint(x, y); if (!dentro || dentro === topo) break; topo = dentro; }
    if (!topo) return { erro: 'está fora da área visível' };
    for (let n: any = topo; n; n = n.parentNode ?? n.host) if (n === el) return { x, y };
    if ([...(el.labels ?? [])].some((l: any) => l.contains(topo))) return { x, y };
    return { erro: `está coberto por ${topo.tagName.toLowerCase()}${topo.id ? `#${topo.id}` : ''}${textoDe(topo) ? ` "${textoDe(topo).slice(0, 60)}"` : ''}` };
  }

  /** O primeiro dos candidatos que aceita a ação. */
  function alvoLivre(candidatos: any[]) {
    let motivo = '';
    for (const el of candidatos) {
      const p = ponto(el);
      if ('x' in p) return { el, ...p };
      motivo ||= p.erro;
    }
    return { erro: motivo };
  }

  const { op, alvo = '', texto = '' } = pedido;

  if (op === 'visivel') return { sim: achar(alvo, 'ver').length > 0 };
  if (op === 'sumiu') return { erro: semAlvo(alvo, 'ver') };
  if (op === 'texto') {
    let el = achar(alvo, 'ver')[0];
    if (!el) return { erro: semAlvo(alvo, 'ver') };
    el = el.control ?? el.closest('label')?.control ?? el;
    if (el.matches('select')) return { texto: limpo([...el.selectedOptions].map((o: any) => o.label).join(', ')) };
    if (el.matches('input,textarea')) return { texto: secreto(el) ? '' : String(el.value).slice(0, 2000) };
    return { texto: textoDe(el).slice(0, 2000) };
  }

  if (op === 'clicar') {
    let lista = achar(alvo, 'clicar').map((el) => el.closest(INTERATIVOS) ?? el);
    if (pedido.modo === 'opcao') lista = lista.filter((el) => el.matches('[role=option],[role=menuitem],li,button'));
    if (!lista.length) return { erro: semAlvo(alvo, 'clicar') };
    const r = alvoLivre([...new Set(lista)]);
    if ('erro' in r) return { erro: `"${alvo}" ${r.erro}.` };
    // Estes abrem janelas do sistema, que não existem em uma janela oculta.
    const c = r.el.control ?? r.el;
    if (c.matches('select')) return { erro: `"${alvo}" é uma lista: use a ação "escolher".` };
    if (c.matches('input[type=file],input[type=color]')) return { erro: `"${alvo}" abre uma janela do sistema, que o teste não usa.` };
    return { x: r.x, y: r.y };
  }

  if (op === 'escrever') {
    const lista = achar(alvo, 'escrever');
    if (!lista.length) return { erro: semAlvo(alvo, 'escrever') };
    const r = alvoLivre(lista);
    if ('erro' in r) return { erro: `"${alvo}" ${r.erro}.` };
    const el = r.el;
    if (el.readOnly) return { erro: `"${alvo}" é somente leitura.` };
    el.focus();
    if (['date', 'time', 'datetime-local', 'month', 'week', 'range'].includes(el.type)) {
      el.value = texto;
      if (texto && !el.value) return { erro: `"${texto}" não é um valor válido para ${tipoDe(el)} (datas: AAAA-MM-DD).` };
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { pronto: true };
    }
    // Seleciona o que já houver, para o texto digitado substituir.
    if (el.select) el.select();
    else { const s = getSelection()!; s.selectAllChildren(el); }
    return { x: r.x, y: r.y };
  }

  if (op === 'escolher') {
    const lista = achar(alvo, 'escolher');
    if (!lista.length) return { erro: semAlvo(alvo, 'escolher') };
    const el = lista[0];
    if (!el.matches('select')) return { personalizada: true };
    if (el.matches(':disabled')) return { erro: `"${alvo}" está desativado.` };
    const opcoes = [...el.options] as HTMLOptionElement[];
    const q = chave(texto);
    const opcao = opcoes.find((o) => chave(o.label) === q || chave(o.value) === q) ?? opcoes.find((o) => chave(o.label).includes(q));
    if (!opcao || opcao.disabled) return { erro: `"${alvo}" não tem a opção "${texto}". Há: ${opcoes.slice(0, 15).map((o) => `"${limpo(o.label)}"`).join(', ')}.` };
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    el.focus();
    if (!opcao.selected) {
      opcao.selected = true;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return { pronto: true };
  }

  // Resumo em texto do que está visível.
  const saida: string[] = [`Endereço: ${location.pathname}${location.search} · ${innerWidth}×${innerHeight}`];
  if (document.title) saida.push(`Título: ${limpo(document.title)}`);
  let corrido = '';
  const fechar = () => { if (limpo(corrido)) saida.push(limpo(corrido).slice(0, 300)); corrido = ''; };
  const andar = (no: any) => {
    if (saida.length > 400) return;
    if (no.nodeType === 3) { corrido += no.textContent; return; }
    if (no.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|svg)$/.test(no.tagName)) return;
    const estilo = getComputedStyle(no);
    if (estilo.display === 'none' || estilo.opacity === '0') return;
    const mostra = estilo.visibility === 'visible';
    const titulo = /^H([1-6])$/.exec(no.tagName);
    const controle = no.matches('a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=switch]');
    if (mostra && titulo) { fechar(); saida.push(`${'#'.repeat(Number(titulo[1]))} ${textoDe(no).slice(0, 200)}`); return; }
    if (mostra && controle) {
      fechar();
      if (!visivel(no)) return;
      let linha = `[${tipoDe(no)}] ${nomeDe(no)}`;
      if (no.matches('input,textarea') && (no.type === 'checkbox' || no.type === 'radio')) linha += no.checked ? ' (marcado)' : ' (desmarcado)';
      else if (no.matches('input,textarea') && !['button', 'submit', 'reset', 'file', 'image'].includes(no.type)) linha += secreto(no) ? (no.value ? ' = (preenchido)' : ' = ""') : ` = "${limpo(no.value).slice(0, 100)}"`;
      if (no.matches('select')) linha += ` = "${limpo(no.selectedOptions[0]?.label)}" (opções: ${[...no.options].slice(0, 12).map((o: any) => limpo(o.label)).join(' | ').slice(0, 200)})`;
      if (no.matches(':disabled') || no.getAttribute('aria-disabled') === 'true') linha += ' (desativado)';
      saida.push(linha);
      return;
    }
    const dialogo = no.matches('dialog[open],[role=dialog],[role=alertdialog]');
    const bloco = dialogo || !estilo.display.startsWith('inline');
    if (bloco) fechar();
    if (dialogo) saida.push('--- diálogo ---');
    for (const f of (no.shadowRoot ?? no).childNodes) if (mostra || f.nodeType === 1) andar(f);
    if (bloco) fechar();
    if (dialogo) saida.push('--- fim do diálogo ---');
  };
  if (document.body) andar(document.body);
  fechar();
  return { texto: saida.join('\n') };
}

const TECLAS: Record<string, [string, number, string?]> = {
  Enter: ['Enter', 13, '\r'], Tab: ['Tab', 9], Escape: ['Escape', 27], Backspace: ['Backspace', 8], Delete: ['Delete', 46], Space: ['Space', 32, ' '],
  ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40], ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39],
  Home: ['Home', 36], End: ['End', 35], PageUp: ['PageUp', 33], PageDown: ['PageDown', 34],
};

const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
function comPrazo<T>(trabalho: Promise<T>, ms: number, mensagem: string): Promise<T> {
  let relogio: NodeJS.Timeout;
  return Promise.race([trabalho, new Promise<never>((_, rejeitar) => { relogio = setTimeout(() => rejeitar(new Error(mensagem)), ms); })]).finally(() => clearTimeout(relogio));
}

export async function abrirPagina(url: string, opcoes: { largura?: number; altura?: number } = {}): Promise<Pagina> {
  const base = new URL(url);
  if (base.protocol !== 'http:' && base.protocol !== 'https:') throw new Error('O navegador de testes só abre endereços http.');
  const soquete = `${base.protocol === 'https:' ? 'wss:' : 'ws:'}//${base.host}`;
  const nossa = (u: string) => { try { const { origin } = new URL(u); return origin === base.origin || origin === soquete; } catch { return false; } };

  const ses = session.fromPartition(`roteiro-${randomUUID()}`, { cache: false });
  // Segunda barreira, na rede: o que escapar do filtro (WebRTC, pré-conexões) cai em um proxy que não existe.
  await ses.setProxy({ proxyRules: 'http://127.0.0.1:9', proxyBypassRules: `<-loopback>;${base.hostname}:${base.port || (base.protocol === 'https:' ? 443 : 80)}` });

  const erros: string[] = [];
  const anotar = (e: string) => {
    const linha = e.replace(/\s+/g, ' ').trim().slice(0, 500);
    if (erros.length < MAX_ERROS && !erros.includes(linha)) erros.push(linha);
  };
  const semConsulta = (u: string) => u.split(/[?#]/)[0]!.slice(0, 200);
  const pendentes = new Set<number>();

  ses.webRequest.onBeforeRequest((d, responder) => {
    const permitido = nossa(d.url) || /^(data|blob):/.test(d.url);
    if (!permitido) anotar(`[bloqueado] ${d.method} ${semConsulta(d.url)}`);
    else if (d.resourceType !== 'webSocket') pendentes.add(d.id);
    responder({ cancel: !permitido });
  });
  ses.webRequest.onCompleted((d) => {
    pendentes.delete(d.id);
    if (!nossa(d.url) || d.statusCode < 400) return;
    // 401 ou 422 são respostas normais em casos de borda; recurso sumido e erro do servidor não.
    const grave = d.statusCode >= 500 || d.statusCode === 404;
    anotar(`${grave ? '' : '[aviso] '}pedido: ${d.method} ${semConsulta(d.url)} respondeu ${d.statusCode}`);
  });
  ses.webRequest.onErrorOccurred((d) => {
    pendentes.delete(d.id);
    if (nossa(d.url) && !/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT|ERR_CACHE_MISS/.test(d.error)) anotar(`pedido: ${d.method} ${semConsulta(d.url)} falhou (${d.error})`);
  });
  ses.setPermissionRequestHandler((_wc, _permissao, responder) => responder(false));
  ses.setPermissionCheckHandler(() => false);
  ses.setDevicePermissionHandler(() => false);
  ses.on('will-download', (e, item) => { anotar(`[bloqueado] download de ${semConsulta(item.getURL())}`); e.preventDefault(); });

  let largura = opcoes.largura ?? 1280;
  let altura = opcoes.altura ?? 800;
  const janela = new BrowserWindow({
    show: false, width: largura, height: altura, useContentSize: true, skipTaskbar: true, focusable: false,
    webPreferences: {
      session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false,
      backgroundThrottling: false, disableDialogs: true, navigateOnDragDrop: false, spellcheck: false,
    },
  });
  const wc = janela.webContents;
  wc.setAudioMuted(true);
  wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');

  const navegavel = (u: string) => nossa(u) || u === 'about:blank' || u === 'about:srcdoc';
  const barrar = (e: { preventDefault(): void }, u: string) => {
    if (navegavel(u)) return;
    anotar(`[bloqueado] navegação para ${semConsulta(u)}`);
    e.preventDefault();
  };
  wc.on('will-navigate', (e) => barrar(e, e.url));
  wc.on('will-redirect', (e) => barrar(e, e.url));
  wc.on('will-frame-navigate', (e) => barrar(e, e.url));
  wc.setWindowOpenHandler(({ url: destino }) => {
    if (nossa(destino)) setImmediate(() => { if (!janela.isDestroyed()) void wc.loadURL(destino).catch(() => {}); });
    else anotar(`[bloqueado] janela nova para ${semConsulta(destino)}`);
    return { action: 'deny' };
  });
  wc.on('will-prevent-unload', (e) => e.preventDefault());
  wc.on('certificate-error', (e, destino, erro, _cert, responder) => { e.preventDefault(); anotar(`pedido: certificado recusado em ${semConsulta(destino)} (${erro})`); responder(false); });
  wc.on('login', (e, _detalhes, _auth, responder) => { e.preventDefault(); responder(); });
  wc.on('select-client-certificate', (e, _url, _lista, responder) => { e.preventDefault(); (responder as () => void)(); });
  wc.on('select-bluetooth-device', (e, _lista, responder) => { e.preventDefault(); responder(''); });
  wc.on('render-process-gone', (_e, d) => anotar(`A página travou ou foi encerrada (${d.reason}).`));

  let fechada = false;
  const fechar = async () => {
    if (fechada) return;
    fechada = true;
    if (!janela.isDestroyed()) janela.destroy();
    ses.webRequest.onBeforeRequest((_d, responder) => responder({ cancel: true }));
    ses.webRequest.onCompleted(null);
    ses.webRequest.onErrorOccurred(null);
    await Promise.allSettled([ses.clearStorageData(), ses.clearCache(), ses.clearAuthCache(), ses.closeAllConnections()]);
  };

  const viva = () => { if (fechada || janela.isDestroyed()) throw new Error('A página já foi fechada.'); };
  const cdp = (metodo: string, parametros?: object): Promise<any> => {
    viva();
    return comPrazo(wc.debugger.sendCommand(metodo, parametros), 10_000, `O navegador não respondeu (${metodo}).`);
  };
  const rodar = async (pedido: Parameters<typeof naPagina>[0]): Promise<any> => {
    viva();
    const code = `(${naPagina.toString()})(${JSON.stringify(pedido)})`;
    const r = await comPrazo(wc.executeJavaScriptInIsolatedWorld(MUNDO, [{ code }]), 8_000, 'A página está travada e não respondeu.');
    if (r?.erro) throw new Error(r.erro);
    return r;
  };
  /** Espera a navegação e os pedidos que a ação disparou, sem ficar preso a conexões longas. */
  const assentar = async (max = 2_000) => {
    const fim = Date.now() + max;
    do await pausa(60); while (!janela.isDestroyed() && (wc.isLoadingMainFrame() || pendentes.size) && Date.now() < fim);
  };
  const carregar = async (acao: () => Promise<unknown> | void) => {
    viva();
    pendentes.clear();
    const parou = new Promise<void>((resolve) => wc.once('did-stop-loading', () => resolve()));
    try { await comPrazo(Promise.resolve(acao() ?? parou), PRAZO_CARGA, 'A página não terminou de carregar.'); }
    catch (e) {
      const m = (e as Error).message;
      // Um redirecionamento da própria página aborta a carga anterior; isso não é falha.
      if (!m.includes('ERR_ABORTED')) throw new Error(`Não consegui abrir a página: ${m.slice(0, 200)}`);
    }
    await assentar(3_000);
  };

  const medir = () => cdp('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: 1, mobile: false });
  const mouse = async ({ x, y }: { x: number; y: number }) => {
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  };
  const tecla = async (nome: string) => {
    const [code, vk, texto] = TECLAS[nome] ?? [`Key${nome.toUpperCase()}`, nome.toUpperCase().charCodeAt(0), nome];
    const key = nome === 'Space' ? ' ' : nome;
    await cdp('Input.dispatchKeyEvent', { type: texto ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, text: texto, unmodifiedText: texto });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
  };

  const pagina: Pagina = {
    async abrir(caminho) {
      const destino = new URL(caminho, base);
      if (destino.origin !== base.origin) throw new Error('Só é possível abrir caminhos do próprio projeto.');
      await carregar(() => wc.loadURL(destino.href));
    },
    async clicar(alvo) {
      await mouse(await rodar({ op: 'clicar', alvo }));
      await assentar();
    },
    async escrever(alvo, texto) {
      const r = await rodar({ op: 'escrever', alvo, texto });
      if (!r.pronto) {
        // O clique real dispara o foco como a pessoa faria, mas desfaz a seleção: refaz.
        await mouse(r);
        await rodar({ op: 'escrever', alvo, texto });
        if (texto) await cdp('Input.insertText', { text: texto });
        else await tecla('Delete');
      }
      await assentar();
    },
    async escolher(alvo, texto) {
      const r = await rodar({ op: 'escolher', alvo, texto });
      if (r.personalizada) {
        await pagina.clicar(alvo);
        await mouse(await rodar({ op: 'clicar', alvo: texto, modo: 'opcao' }));
      }
      await assentar();
    },
    async tecla(nome) {
      if (!TECLAS[nome] && [...nome].length !== 1) throw new Error(`Tecla desconhecida: ${nome}.`);
      await tecla(nome);
      await assentar();
    },
    async esperar(alvo, ms) {
      const fim = Date.now() + ms;
      do {
        // Durante uma navegação a consulta falha; só vale a última tentativa.
        if (await rodar({ op: 'visivel', alvo }).then((r) => r.sim, () => false)) return;
        await pausa(100);
      } while (Date.now() < fim && !fechada);
      await rodar({ op: 'sumiu', alvo });
    },
    visivel: async (alvo) => (await rodar({ op: 'visivel', alvo })).sim,
    texto: async (alvo) => (await rodar({ op: 'texto', alvo })).texto,
    recarregar: () => carregar(() => wc.reload()),
    async tamanho(l, a) {
      largura = l;
      altura = a;
      await medir();
      await assentar();
    },
    async foto() {
      let escala = 1;
      for (;;) {
        const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: await recorte(escala) });
        const png = Buffer.from(data, 'base64');
        if (png.length <= MAX_FOTO || escala <= 0.3) return png;
        escala *= 0.6;
      }
    },
    async tela() {
      const { texto } = await rodar({ op: 'tela' });
      const bytes = Buffer.from(texto);
      return bytes.length <= MAX_TELA ? texto : `${bytes.subarray(0, MAX_TELA - 20).toString().replace(/\uFFFD+$/, '')}\n(cortado)`;
    },
    erros: () => [...erros],
    fechar,
  };
  /** O recorte é relativo ao documento, então acompanha a rolagem. */
  async function recorte(escala: number) {
    const { cssVisualViewport: v } = await cdp('Page.getLayoutMetrics');
    return { x: v.pageX, y: v.pageY, width: largura, height: altura, scale: escala };
  }

  try {
    await comPrazo(wc.loadURL('about:blank'), PRAZO_CARGA, 'A janela de testes não abriu.');
    wc.debugger.attach('1.3');
    wc.debugger.on('message', (_e, metodo, p) => {
      if (metodo === 'Runtime.consoleAPICalled') {
        const partes: string[] = p.args.map((a: any) => String(a.value ?? a.description ?? a.type));
        if (partes[0] === MARCA) anotar(`[aviso] diálogo ${partes[1]} aceito: ${partes[2] ?? ''}`);
        else if (p.type === 'error' || p.type === 'assert') anotar(`console: ${partes.join(' ')}`);
      } else if (metodo === 'Runtime.exceptionThrown') {
        const x = p.exceptionDetails;
        anotar(`exceção: ${x.exception?.description?.split('\n')[0] ?? x.exception?.value ?? x.text}`);
      } else if (metodo === 'Page.fileChooserOpened') anotar('[aviso] a página pediu um arquivo; o teste não envia arquivos');
    });
    await cdp('Runtime.enable');
    await cdp('Page.enable');
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: DIALOGOS });
    await cdp('Page.setInterceptFileChooserDialog', { enabled: true });
    await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
    await medir();
    await carregar(() => wc.loadURL(base.href));
  } catch (e) {
    await fechar();
    throw e;
  }
  return pagina;
}
