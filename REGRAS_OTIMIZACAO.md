# REGRAS OBRIGATÓRIAS DE OTIMIZAÇÃO

> **LEIA ESTE ARQUIVO ANTES DE QUALQUER ALTERAÇÃO NO JOGO.**
> Qualquer nova mecânica, NPC, objeto 3D, efeito visual, sistema de produção, UI ou rotina de salvamento **deve** seguir todas as regras abaixo para evitar queda de FPS e vazamentos de memória conforme o mundo cresce.

---

## 1. NPCs, Rotinas e Produções (Simulação Leve, Não Realismo Exato)

- **Nunca simule economia item por item.** Produções de vilas, lojas, fazendeiros, ajudantes, cidades futuras e oficinas devem usar **quantidades fixas diárias baseadas em tabelas simples** (ajustadas por **bioma** e **raridade fixa da região**).
- **Exemplo correto (fazendeiros e ajudantes):**
  - Os fazendeiros apenas fazem a animação de trabalhar na horta; a loja recebe quantidade fixa diária.
  - Os ajudantes apenas caminham perto de um item, fazem a animação de coleta e (quando o jogador está perto olhando) escondem o item **somente visualmente** (`ocultarRecursoVisual` / `arrancarGramaNaVila`), **sem contabilizar inventário, sem gravar no save e sem somar cada item coletado**.
  - A quantidade real entregue ao jogador vem de `calcularQuantidadeDiariaAjudante` (tabela fixa por bioma e raridade regional em `src/jogo/vilaProgressoLogica.ts`), uma única vez por dia.
- **Pausar quando longe do jogador:** rotinas apenas visuais de NPCs (buscar item no chão, animar trabalho, etc.) devem ser pausadas quando o jogador estiver longe (ex.: `> 45m`).
- **Novas vilas e cidades grandes (plano futuro):** quando implementar 1 vila por bioma e cidades muradas (30–40 habitantes), gere-as direto no mapa inicial e mantenha moradores distantes em estado visual simplificado/pausado e com produção diária por tabela fixa.

---

## 2. Objetos 3D, Construções e Guarda de Peso

- **Agrupar/mesclar antes de adicionar ao mundo:** nunca coloque objetos compostos por dezenas de peças soltas (`Mesh`) repetidas. Use `mergeGeometries` (por material) ou `InstancedMesh`.
- **Regra ativa de bloqueio:** todo novo objeto 3D composto deve passar por `bloquearSeObjetoPesado` (`src/render/guardaPesoObjetos.ts`), respeitando os limites:
  - Máximo de **12 peças soltas** por objeto.
  - Máximo de **4.000 triângulos** por objeto.
- **Compartilhar geometrias e materiais:** reutilize geometrias em cache (`userData.geoCompartilhada = true` / `userData.geoPropria`) e nunca descarte geometrias compartilhadas ao remover apenas uma instância.
- **Atualização incremental:** ao colher 1 planta ou remover 1 peça, remova apenas aquela peça. **Nunca** desmonte e reconstrua o lote inteiro (ex.: todas as 28 células de uma horta).
- **Construções agrupadas:** blocos confirmados devem ficar agrupados por tipo de material (poucas chamadas de desenho), e objetos distantes (`> 160m`) devem ser ocultados.

---

## 3. Buscas Espaciais e Desempenho por Frame

- **Proibido varrer arrays globais do mapa a cada frame.** Use sempre as grades espaciais locais (16m) já existentes em:
  - `src/render/coberturaGrama.ts` (incluindo busca direta por ID `obterTufoVivoPorId`)
  - `src/render/recursosChao.ts` (`buscarRecursoProximo` / `ocultarRecursoVisual`)
  - `src/render/nodosColeta.ts`
- **Pausar animações distantes:** vento de plantações e rotação/flutuação de drops devem ser ignorados além de `55m` da câmera.
- **Limpar drops ao dormir e impor teto:** itens soltos no chão têm limite máximo (`MAX_DROPS_ATIVOS = 180`) e são removidos sempre que o jogador dorme (`limparDropsAoDormir`).
- **Raycast com cache:** pré-visualizações de construção/mira não devem repetir raycast caro contra o terreno se posição e direção não mudaram de forma relevante.
- **Pathfinding econômico:** reutilize buffers pré-alocados e mantenha limites seguros de nós por busca (`src/jogo/pathfinderTiles.ts`).
- **Sem alocações repetidas no loop de frame:** reutilize vetores, matrizes e objetos temporários de amostragem.

---

## 4. Mundo, Streaming e Workers

- **Envie ao worker apenas o necessário:** ao gerar um chunk, filtre `zonasAplanadas` apenas para as zonas próximas daquele chunk.
- **Mantenha caches com teto:** caches como `edicoesCache` devem ter limite máximo para não crescer infinitamente em explorações longas.
- **Mantenha o horizonte leve:** não reduza o passo da malha macro distante sem necessidade.
- **Aplanamento em jogo:** sempre passe `preservarColetados = true` ao recarregar grama/recursos de chão para não ressuscitar itens já coletados pelo jogador.
- **Constantes compartilhadas com shaders:** nunca duplique números mágicos entre TypeScript e GLSL (ex.: sempre interpolar `${MAX_ZONAS_CHUVA}` no shader para evitar erro de tamanho de uniform).

---

## 5. Clima, Efeitos e Memória

- **Chuva e partículas enxutas:** respeitar os limites reduzidos de `MAX_ZONAS_CHUVA`, gotas e nuvens (`src/jogo/mundoAtivo.ts`, `src/render/chuva.ts`). Não reintroduzir passes caros desativados (como bloom desligado).
- **Limpeza obrigatória (`dispose`):** todo módulo/cena/material/sprite/geometria criado deve ter descarte explícito no `dispose()` (incluindo `outraVila`, sprites de marcadores, materiais de estações e texturas).
- **Banco IndexedDB:** reutilize sempre a conexão cacheada (`conexaoDbPromise` em `src/mundo/edicoesIndexedDB.ts`).

---

## 6. Interface (React) e Salvamento

- **Consolidar timers:** não crie vários `setInterval` rápidos separados para contadores de buff/status; use um único timer consolidado (ex.: 500ms) que só roda quando há algo ativo.
- **Throttling de estado React:** atualizações vindas da câmera/engine (posição no minimapa, células exploradas) devem usar `ref` para dados contínuos e atualizar estado React apenas quando houver mudança relevante ou intervalo (ex.: `>= 1.5m` ou `>= 3s`, ou ao abrir o mapa expandido).
- **Salvamento escalonado por partes:** mantenha o autosave dividido em partes leves (`jogador`, `mundo`, `exploracao`), verificadas em rodízio, gravando no `localStorage` **apenas se o conteúdo da parte mudou**. Mantenha o salvamento completo em pausa, saída e `beforeunload`/`visibilitychange`.

---

## Checklist Obrigatório Antes de Concluir Qualquer Mudança

1. Algum novo NPC ou sistema faz simulação real item a item em vez de tabela fixa diária por bioma/raridade?
2. Algum novo objeto 3D excede 12 peças soltas ou 4.000 triângulos (ou deixa de passar por `bloquearSeObjetoPesado`)?
3. Alguma busca nova percorre o mapa inteiro a cada frame em vez de usar grade espacial local ou lookup por ID?
4. Algum efeito/animação/IA visual continua rodando quando longe da câmera?
5. Tudo que é alocado (geometria, material, textura, sprite, listener, timer) é limpo no `dispose()`/cleanup?
6. Alguma constante usada em shader GLSL está escrita manualmente em vez de vir da constante TypeScript?
7. O código passou em `tsc --noEmit`, `npm run build` e nos testes relacionados?
