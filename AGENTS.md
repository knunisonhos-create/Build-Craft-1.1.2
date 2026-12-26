# Instruções Obrigatórias para Assistentes de IA

Antes de planejar, criar ou alterar **qualquer** arquivo neste projeto, você **DEVE**:

1. Ler integralmente o arquivo [`/REGRAS_OTIMIZACAO.md`](./REGRAS_OTIMIZACAO.md).
2. Ler integralmente o arquivo [`/REGRAS_UI_MENUS.md`](./REGRAS_UI_MENUS.md) sempre que criar ou alterar qualquer menu de itens, inventário, baú, loja, compra, venda, troca, fabricação, forno, forja, fogueira ou diálogo com itens.
3. Seguir rigorosamente todas as regras definidas em ambos — em especial:
   - **NPCs e produções** usam quantidades fixas diárias por tabela (bioma + raridade regional), **nunca** simulação/contagem real de cada item coletado no mapa.
   - **Coleta visual de NPCs** apenas encena a animação (podendo ocultar o item visualmente quando o jogador está perto olhando), sem contabilizar inventário/save e pausada quando o jogador está longe.
   - **Novos objetos 3D** devem ser mesclados/agrupados e respeitar a guarda de peso (`bloquearSeObjetoPesado` em `src/render/guardaPesoObjetos.ts`).
   - **Buscas no mundo** usam grades espaciais locais, **nunca** varredura global por frame.
   - **Shaders GLSL** devem interpolar as mesmas constantes TypeScript (ex.: `${MAX_ZONAS_CHUVA}`).
   - **Salvamento e timers** permanecem escalonados e consolidados.
   - **Menus de itens (padrão obrigatório):** sempre grade quadrada Y×Y, **somente o ícone** dentro de cada slot (sem texto, sem quantidade, sem preço e sem botões no slot) e um **painel inferior dedicado** com todas as informações e todos os botões de interação do item selecionado (`src/ui/GradeItensPadrao.tsx`).
4. Verificar os checklists ao final de `REGRAS_OTIMIZACAO.md` e `REGRAS_UI_MENUS.md` antes de entregar qualquer mudança.
