# REGRAS OBRIGATÓRIAS DE UI PARA MENUS DE ITENS

> **LEIA ESTE ARQUIVO ANTES DE CRIAR OU ALTERAR QUALQUER MENU QUE EXIBA ITENS.**
> Vale para inventário, fabricação manual, baús, lojas, compra, venda, troca, bancadas, forjas, fornos, fogueira, diálogos com NPCs que exibem itens e **qualquer menu futuro**.

---

## 1. Modelo Padrão Obrigatório (Espelho do Inventário)

Todo menu que liste ou mostre itens deve seguir **exatamente** esta estrutura:

1. **Grade Y×Y de slots quadrados** (ex.: `5×N`, `6×N`, `7×4`, conforme o número de itens):
   - Use sempre os componentes compartilhados de [`src/ui/GradeItensPadrao.tsx`](./src/ui/GradeItensPadrao.tsx) (`SlotItemPadrao`, `GradeItensPadrao`, `PainelDetalhesItemPadrao`).
   - Cada slot deve ter proporção quadrada (`aspect-square`), borda discreta e destaque dourado (`#f4c668`) quando selecionado.
   - Clicar seleciona o item (e passar o mouse pode pré-visualizar quando fizer sentido, sem substituir a seleção fixa ao soltar).
   - Duplo clique pode servir apenas como atalho opcional (ex.: transferir do baú ou usar item), **sem** substituir o botão visível no painel inferior.

2. **Slot limpo — ícone do item e quantidade no canto:**
   - **Proibido dentro do slot:**
     - Texto de qualquer tipo (nome, descrição, preço, nível, peso, `T1`/`T2`, `Mín.`, `Esgotado`, etc.).
     - Botões de comprar, vender, trocar, criar, usar, equipar, assar, coletar ou qualquer outra ação dentro do slot.
     - Badges, etiquetas ou selos sobrepostos ao ícone além do número da quantidade.
   - **Permitido dentro do slot:**
     - O componente `<IconeItem />` centralizado (ou ícone de cadeado em slot bloqueado / vazio em slot desocupado).
     - Apenas o número da **quantidade que o jogador tem** (ou do lote/estoque do slot) no canto inferior direito (`quantidade` em `SlotItemPadrao`).
     - Alteração visual sutil de borda/fundo/opacidade para indicar estado (selecionado, vazio, indisponível/esgotado).
     - Em menus de **criação/fabricação**, slots sem recursos suficientes devem usar `semRecursos` (fundo e borda levemente avermelhados).
     - Atributo `title` (tooltip nativo do navegador) apenas para acessibilidade, se desejado.

3. **Painel inferior de detalhes e interação (obrigatório):**
   - Logo **abaixo da grade**, deve existir um painel dedicado (`PainelDetalhesItemPadrao`) com altura estável/fixa e rolagem interna quando necessário.
   - **Todas as informações** do item selecionado ficam **exclusivamente** nesse painel inferior:
     - Ícone ampliado e nome completo.
     - Quantidade na mochila/estoque/lote, limite de pilha, peso, durabilidade, material, categoria e aplicações.
     - Descrição completa ou nota da receita/oferta.
     - Preço de compra, valor de venda (ou regra de lote mínimo), estoque restante do dia, previsão diária por bioma/raridade.
     - Lista de ingredientes necessários (com ícone, quantidade exigida e quantidade disponível `tem/req`).
     - Mensagens de retorno/erro/sucesso da ação.
   - **Todos os botões de interação do item** ficam **exclusivamente** nesse painel inferior:
     - Comprar, Vender 1 / Lote, Vender tudo, Trocar, Criar, Fabricar, Fundir, Forjar, Cozinhar, Queimar, Assar, Pegar, Guardar, Usar, Equipar, Descartar, Entregar, Escolher tarefa, Coletar, etc.

---

## 2. Exceções e Boas Práticas

- **Cabeçalho do modal** pode manter título, abas principais (ex.: *Comprar / Vender*, *Fundir / Forjar*, *Equipamentos / Criar*), saldo total de moedas e botão de fechar (`X`) ou ações globais do container (ex.: *Pegar todos*, *Recolher baú*).
- **Zero sobreposição de botões em listas:** nunca volte a criar linhas horizontais ou cards de lista com nome + descrição + botão de ação ao lado de cada item.
- **Reaproveitamento obrigatório:** novos menus de comércio, troca entre NPCs, oficinas, cidades ou alquimia devem importar `src/ui/GradeItensPadrao.tsx` diretamente.
- **Sem perda de informação:** ao remover textos dos slots, confirme que 100% daquela informação (quantidade, peso, preço, durabilidade, estoque, requisitos) passou a aparecer claramente no painel inferior ao selecionar o item.

---

## 3. Checklist Antes de Entregar Qualquer Menu de Item

- [ ] Os itens estão organizados em uma **grade quadrada Y×Y**?
- [ ] Cada slot contém **apenas o ícone** (sem nome, sem quantidade, sem peso, sem preço, sem tier, sem botão)?
- [ ] Existe um **painel inferior dedicado** abaixo da grade com todas as informações do item selecionado?
- [ ] **Todos** os botões de compra, venda, troca, criação, uso ou transferência do item estão no painel inferior?
- [ ] O menu usa os componentes compartilhados de `src/ui/GradeItensPadrao.tsx`?
- [ ] O menu funciona bem com clique simples (selecionar) e sem quebrar o estado caso a lista mude ou fique vazia?
