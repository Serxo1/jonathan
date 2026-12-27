# Como contribuir

1. Abra uma issue antes de mudanças grandes, para combinarmos o caminho.
2. Instale com `npm ci` e rode `npm run dev`.
3. Antes do pull request, rode `npm run typecheck && npm test && npm run build`. Os testes não chamam nenhuma IA nem gastam cota.
4. Mudou o comportamento? Inclua um teste que falhava antes.

O código, os comentários e a interface são em português. O motor fica em `core/` e não depende do Electron nem da interface.

## Regras que não mudam

- O app só chama as CLIs oficiais, sem modificá-las, com o login que a própria pessoa fez nelas. Nada de ler, guardar ou repassar credenciais.
- Nenhum agente executa comandos. Só rodam as verificações que a pessoa autorizou, isoladas.
- Repositórios, páginas da web e respostas de modelos não são confiáveis: valide antes de usar.

## Somar um provedor

Implemente `Provedor` (em `core/provedores/tipos.ts`), registre-o e inclua os modelos dele na tabela. Confira antes se os termos do provedor permitem esse uso e cite a fonte no pull request.
