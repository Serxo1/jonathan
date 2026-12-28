// Entra no lugar do pptxgenjs: o Jonathan não exporta PowerPoint, e a peça traz uma dependência com falhas conhecidas.
export default class { constructor() { throw new Error('Exportar para PowerPoint não está disponível.'); } }
