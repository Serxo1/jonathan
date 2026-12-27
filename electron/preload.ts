import { contextBridge, ipcRenderer } from 'electron';
import { METODOS } from '../core/api.ts';

const ponte: Record<string, unknown> = {
  aoMudar(fn: (r: unknown) => void) {
    const ouvir = (_: unknown, r: unknown) => fn(r);
    ipcRenderer.on('mudou', ouvir);
    return () => ipcRenderer.off('mudou', ouvir);
  },
  aoMudarSetup(fn: (s: unknown) => void) {
    const ouvir = (_: unknown, s: unknown) => fn(s);
    ipcRenderer.on('setup', ouvir);
    return () => ipcRenderer.off('setup', ouvir);
  },
};
for (const m of METODOS) {
  ponte[m] = async (...args: unknown[]) => {
    const r = await ipcRenderer.invoke(`api:${m}`, ...args);
    if (r.erro) throw new Error(r.erro);
    return r.valor;
  };
}
contextBridge.exposeInMainWorld('jonathan', ponte);
