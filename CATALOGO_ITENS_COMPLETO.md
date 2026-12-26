# Catálogo Completo de Itens, Receitas, Efeitos e Fontes de Coleta

Documento gerado diretamente a partir do código atual do jogo (nenhum arquivo do jogo foi alterado).

- **Total de itens no catálogo:** `108`
- **Total de receitas cadastradas:** `71` (`21` manuais + `3` forno simples + `5` forno profissional + `16` mesa de artesanato + `2` bancada culinária + `3` fogueira + `10` forja de cobre + `11` forja de ferro)

---

## 1. Regras Gerais Importantes

- **Empilhamento (`maxStack`):** consumíveis normalmente até `20`; recursos/construção até `99` (estações posicionáveis até `5` ou `1`); equipamentos `1` por slot; `moeda` até `999`.
- **Valor de venda na Loja da Vila:**
  - Itens de lote mínimo (`fibra_grama`, `semente`, `muda_arvore`, `corda`, `flecha`): **1 moeda a cada 10 unidades**.
  - `moeda`: não vendável.
  - Demais itens: `max(1, arredondar(valorBase × 0,7))`.
- **Preço de compra na Loja da Vila:**
  - Recursos puros: `preço de venda × 2` (mínimo `1` moeda).
  - Itens fabricáveis: `(soma do preço de venda dos ingredientes) × 2`.
  - Legumes frescos da horta da vila: `max(4, arredondar(valorBase × 1,4))`, limite de `5` unidades/dia por cultura.
  - `bolsa_mercador_15`: preço fixo `85` moedas.
- **Inventário inicial:** o jogador começa com `3 × pao` e `10` slots de mochila (`40 kg` de carga máxima).
- **Arco × Escudo:** arco e escudo físico não podem ficar equipados ao mesmo tempo (ocupam as duas mãos).
- **Martelo nas forjas:** todas as receitas de *forja* (armas/ferramentas/escudos/tesoura) na Forja de Cobre e na Forja de Ferro exigem possuir um martelo (`martelo_pedra`, `martelo_cobre` ou `martelo_ferro`) equipado ou na mochila. Fundições não exigem martelo.
- **Pederneira:** necessária para acender o Forno de Tijolos Simples e para acender a Tocha Improvisada.
- **Regra de reaparecimento (respawn):** apenas moitas, arbustos de amora vermelha, arbustos com espinhos e cogumelos reaparecem (após `16h` de jogo). Árvores, rochas, veios minerais e Cristal Sombrio **não reaparecem**.

---

## 2. Todos os 108 Itens (por Categoria)

### 2.1 Recursos e Materiais (32 itens)

| ID | Nome | Peso | Stack | Valor base | Venda | Onde coletar / obter | Efeito / Uso (no que vira) |
|---|---|---|---|---:|---:|---|---|
| `madeira` | Madeira | 0,2 | 99 | 3 | 2 | Gravetos no chão; árvores comuns (`10`/`13`/`18` por machado T1/T2/T3); árvores nobres (`3`/`5`); drop de `ladra` (`2`); Loja Nv. 1+ | Base de ferramentas, armas, arcos, flechas, fogueira, escada, tigela, mesa, bancada culinária, forja de cobre, tábua e combustível de fornos/forjas |
| `madeira_nobre` | Madeira nobre | 0,35 | 99 | 8 | 6 | Árvore grande de madeira nobre (exige machado cobre/ferro: `10` T2 / `14` T3) | Ferramentas e armas de ferro, arco reforçado, escudo de ferro |
| `resina` | Resina de árvore | 0,15 | 99 | 6 | 4 | Árvores comuns (45% chance: `1`/`2`/`3` por tier) e árvores nobres (100%: `1`/`2`/`3`) | `tocha_improvisada` |
| `muda_arvore` | Muda de árvore | 0,2 | 99 | 1 | 1/10 un. | Coletar grama (22% chance); derrubar árvore comum (`1`) ou nobre (`1`) | Recurso vegetal (sem receita atual) |
| `pedra` | Pedra | 0,2 | 99 | 2 | 1 | Pedregulhos no chão; rochas e veios (`10`/`13`/`18` por picareta/martelo T1/T2/T3); drop de `goblin`/`goblin_neve` (`1–2`), `troll` (`2`); Loja Nv. 1+ | Ferramentas de pedra, pederneira, forno simples (`50`), forno prof., forjas, mesa, bancada culinária, fogueira, tijolo de pedra, casa pequena |
| `silex` | Sílex | 0,2 | 99 | 5 | 4 | Quebrar rochas comuns (55% chance: `1`/`2`/`3` por tier) | Mineral (sem receita atual) |
| `terra_seca` | Terra seca | 0,5 | 99 | 1 | 1 | Cavar chão de terra com `pa_madeira` (`1`/uso); Loja Nv. 4+ | `tijolo_argila` e `tijolo_barro` (forno simples e profissional) |
| `fibra_grama` | Fibra de grama | 0,2 | 99 | 1 | 1/10 un. | Tufos de grama (`1`); moitas (`2×` mult); arbustos com espinhos (`2×` mult); drops de `cacto` (`2–3`), `monstro_pantano` (`2`); Loja Nv. 1+ | `corda`, ferramentas/armas iniciais, escada, tocha, bolsa de fibra, mochila de aventureiro, armaduras de couro, amuleto, odre |
| `corda` | Corda | 0,15 | 99 | 1 | 1/10 un. | Criação manual (`2 fibra_grama`) | `vara_pesca_simples`, `arco_simples`, `arco_ferro`, `casa_pequena_madeira` |
| `semente` | Sementes | 0,1 | 99 | 1 | 1/10 un. | Tufos de grama (35% chance); moitas (`1×` mult); espinheiros (`1×` mult); drop de `cacto` (`1`) | Recurso vegetal (sem receita atual) |
| `carvao` | Carvão mineral | 0,25 | 99 | 7 | 5 | Veio de carvão (`4`/`7`/`10` por tier); Forno Profissional (`4 madeira → 2 carvao`); Loja Nv. 6+ | Fundir `barra_cobre`, `barra_ferro` e lote grande de `tijolo_argila` |
| `minerio_cobre` | Minério de cobre | 0,45 | 99 | 10 | 7 | Veio de cobre (`3`/`6`/`9` por tier); Loja Nv. 6+ | Fundição de `barra_cobre` |
| `barra_cobre` | Barra de cobre | 0,55 | 99 | 22 | 15 | Forja de Cobre (`2 minerio_cobre + 1 carvao` ou `+ 3 madeira` → `1`); Forja de Ferro (`3 minerio_cobre + 1 carvao` → `2`) | Ferramentas/armas/escudo de cobre, `tesoura_la`, `forja_ferro`, `mochila_aventureiro`, `casa_pequena_madeira` |
| `minerio_ferro` | Minério de ferro | 0,6 | 99 | 18 | 13 | Veio de ferro (exige T2+: `4` T2 / `7` T3); Loja Nv. 6+ | Fundição de `barra_ferro` |
| `barra_ferro` | Barra de ferro | 0,75 | 99 | 40 | 28 | Forja de Ferro (`2 minerio_ferro + 2 carvao` → `1`) | Ferramentas/armas/escudo de ferro, `arco_ferro`, `mochila_expedicao`, `bau_madeira` |
| `minerio_prata` | Minério de prata | 0,75 | 99 | 16 | 11 | Veio de prata (exige T2+: `3` T2 / `6` T3); Loja Nv. 6+ | *Sem receita de fundição implementada ainda* |
| `barra_prata` | Barra de prata | 0,65 | 99 | 38 | 27 | Loja da Vila Nv. 6+ (*ainda não há receita de fundição*) | `mochila_expedicao` |
| `minerio_ouro` | Minério de ouro | 0,9 | 99 | 26 | 18 | Veio de ouro (exige T2+: `2` T2 / `5` T3); Loja Nv. 6+ | *Sem receita de fundição implementada ainda* |
| `barra_ouro` | Barra de ouro | 0,85 | 99 | 68 | 48 | Loja da Vila Nv. 6+ (*ainda não há receita de fundição*) | `amuleto` |
| `couro` | Couro | 0,3 | 99 | 9 | 6 | Animais e monstros (ver seção 5); Loja Nv. 4+ | Set de couro, bolsas/mochilas, cinto, saco de dormir, odre, escudos, espada/adaga/lança de ferro, tesoura de lã |
| `la` | Lã | 0,2 | 99 | 7 | 5 | Tosquiar ovelha viva com `tesoura_la` (`2–3`); matar ovelha (`1`); Loja Nv. 4+ | `saco_dormir` |
| `pena` | Pena | 0,05 | 99 | 4 | 3 | `pombo` (`1–2`), `galinha` (`1–2`), `harpia` (`2–3`); Loja Nv. 4+ | Recurso de comércio (sem receita atual) |
| `osso` | Osso | 0,25 | 99 | 5 | 4 | `esqueleto` (`1–2`), `troll` (`2–3`), `bruxa` (`1`), `lobo` (`1`), `lobisomem_quad`/`bipe` (`2`); Loja Nv. 4+ | Recurso de comércio (sem receita atual) |
| `essencia_sombria` | Essência sombria | 0,2 | 99 | 35 | 25 | Monstros: `formiga`, `slime`, `gosma`, `harpia`, `monstro_pantano`, `monstro_neves`, `troll`, `bruxa`, `lobisomem_quad`/`bipe` | Material místico valioso (sem receita atual) |
| `fragmento_sombrio` | Fragmento Sombrio | 0,35 | 99 | 65 | 46 | Quebrar **Cristal Sombrio** (exclusivamente com `picareta_ferro`, `2–3` un.) | Material raro valioso (sem receita atual) |
| `carne_crua` | Carne vermelha crua | 0,4 | 99 | 8 | 6 | `ovelha`, `coelho`, `vaca`, `cavalo`, `raposa`, `crocodilo`, `javali`; Loja Nv. 4+ | Assar na fogueira → `carne_assada` |
| `carne_ave_crua` | Carne de ave crua | 0,3 | 99 | 7 | 5 | `galinha` (`1`), `pombo` (55% chance: `1`); Loja Nv. 4+ | Assar na fogueira → `carne_ave_assada` |
| `peixe_cru` | Peixe cru | 0,35 | 99 | 8 | 6 | Pesca com `vara_pesca_simples` ou coleta de peixe morto (peixe P/M: `1`, grande: `2`); Loja Nv. 4+ | Assar na fogueira → `peixe_assado` |
| `tigela_madeira` | Tigela de madeira | 0,3 | 20 | 6 | 4 | Criação manual (`3 madeira`) | Recipiente para `sopa_cogumelo_roxa` e `geleia_amora` |
| `odre_couro` | Odre de couro | 0,4 | 10 | 14 | 10 | Criação manual (`2 couro + 3 fibra_grama`) | Recipiente para líquidos (sem receita atual) |
| `flecha` | Flecha | 0,06 | 99 | 1 | 1/10 un. | Manual (`1 madeira → 4`); Mesa de Artesanato (`2 madeira → 10`) | Munição de `arco_simples` e `arco_ferro` |
| `moeda` | Moeda | 0 | 999 | 1 | — | Venda na Loja da Vila e recompensas de missões | Moeda de troca na Loja da Vila |

*(Nota: acima constam 32 itens categorizados como `recurso` no código — incluindo `carne_crua`, `carne_ave_crua`, `peixe_cru`, `tigela_madeira`, `odre_couro`, `flecha`, `moeda` e `fragmento_sombrio`.)*

---

### 2.2 Alimentos, Legumes e Consumíveis (21 itens)

| ID | Nome | Peso | Stack | Valor base | Venda | Efeito ao consumir | Onde obter / Receita |
|---|---|---|---|---:|---:|---|---|
| `pao` | Pão | 0,3 | 20 | 6 | 4 | Fome `-35` · Energia `+20` · Vida `+3 px` | Inicial (`3×`); Loja da Vila Nv. 1+ |
| `erva_medicinal` | Erva medicinal | 0,1 | 20 | 9 | 6 | Vida `+8 px` · Energia `+14` | Moitas (40% mão / 100% foice: `1`); espinheiros (`1×` mult); Loja Nv. 4+ |
| `cogumelo` | Cogumelo | 0,1 | 20 | 4 | 3 | Fome `-8` | Coletar com a mão em cogumelos (`1`, 35% chance de `+1`); Loja Nv. 4+. Usado na `sopa_cogumelo_roxa` |
| `amora_roxa` | Amora roxa | 0,1 | 20 | 5 | 4 | Fome `-12` · Energia `+6` | Arbusto com espinhos usando foice (`2×` mult); Loja Nv. 4+. Usada na `sopa_cogumelo_roxa` |
| `amora_vermelha` | Amora vermelha | 0,1 | 20 | 4 | 3 | Fome `-10` · Energia `+5` | Arbusto de amora vermelha com a mão (`1`); Loja Nv. 4+. Usada na `geleia_amora` |
| `sopa_cogumelo_roxa` | Sopa de Cogumelo Roxa | 0,5 | 20 | 24 | 17 | Fome `-40` · Energia `+15` · **Buff 5 min: `-50%` custo de energia ao cortar árvores e minerar pedras/veios/cristal** | Bancada Culinária: `1 tigela_madeira + 1 cogumelo + 1 amora_roxa` |
| `geleia_amora` | Geleia de amora | 0,4 | 20 | 16 | 11 | Fome `-25` · **Buff 1 min: `2×` velocidade de regeneração de energia** | Bancada Culinária: `1 tigela_madeira + 1 amora_vermelha` |
| `carne_assada` | Carne vermelha assada | 0,35 | 20 | 16 | 11 | Fome `-38` · Energia `+24` | Fogueira acesa: `1 carne_crua` |
| `carne_ave_assada` | Carne de ave assada | 0,25 | 20 | 14 | 10 | Fome `-30` · Energia `+20` | Fogueira acesa: `1 carne_ave_crua` |
| `peixe_assado` | Peixe assado | 0,3 | 20 | 16 | 11 | Fome `-34` · Energia `+22` | Fogueira acesa: `1 peixe_cru` |
| `minhoca` | Minhoca | 0,05 | 20 | 3 | 2 | **Buff 1 min: chance inicial de pesca sobe de `1%` para `20%`** (ainda cresce `+1%/s` até `50%`) | Cavar terra com `pa_madeira` (`30%` de chance) |
| `cenoura` | Cenoura | 0,15 | 20 | 6 | 4 | Fome `-14` · Energia `+5` | Horta/Loja das vilas; vegetal selvagem (floresta/planície/pradaria/savana/taiga) |
| `batata` | Batata | 0,2 | 20 | 6 | 4 | Fome `-16` · Energia `+4` | Horta/Loja das vilas; vegetal selvagem (floresta/planície/pradaria/savana/taiga) |
| `beterraba` | Beterraba | 0,2 | 20 | 7 | 5 | Fome `-14` · Energia `+7` | Horta/Loja das vilas; vegetal selvagem (floresta/planície/pradaria) |
| `abobora` | Abóbora | 0,6 | 20 | 12 | 8 | Fome `-26` | Horta/Loja das vilas; vegetal selvagem (pântano/mangue/tropical/bambu/floresta/planície) |
| `pepino` | Pepino | 0,15 | 20 | 5 | 4 | Fome `-11` · Energia `+6` | Horta/Loja das vilas; vegetal selvagem (pântano/mangue/tropical/bambu) |
| `tomate` | Tomate | 0,15 | 20 | 6 | 4 | Fome `-12` · Energia `+5` | Horta/Loja das vilas; vegetal selvagem (pântano/mangue/tropical/bambu/floresta/planície) |
| `brocolis` | Brócolis | 0,2 | 20 | 8 | 6 | Fome `-15` · Energia `+8` | Horta/Loja das vilas; vegetal selvagem (pântano/mangue/tropical/bambu) |
| `arroz` | Arroz | 0,15 | 20 | 7 | 5 | Fome `-18` | Horta/Loja das vilas; vegetal selvagem (pântano/mangue/tropical/bambu) |
| `feijao` | Feijão | 0,15 | 20 | 7 | 5 | Fome `-18` · Energia `+6` | Horta/Loja das vilas; vegetal selvagem (pântano/mangue/tropical/bambu/floresta/planície) |
| `trigo` | Trigo | 0,15 | 20 | 5 | 4 | Fome `-6` | Horta/Loja das vilas; vegetal selvagem (floresta/planície/pradaria/savana/taiga) |

---

### 2.3 Armas (10 itens)

| ID | Nome | Material | Dano+ | Durab. | Peso | Valor base | Venda | Custo Energia / Cooldown | Como obter / Receita |
|---|---|---|---:|---:|---:|---:|---:|---|---|
| `adaga` | Adaga | Ferro | +4 | 160 | 1,0 | 18 | 13 | 14 / 0,44s | *Sem receita/drop atual (item legado do catálogo)* |
| `adaga_ferro` | Adaga de ferro | Ferro | +6 | 180 | 1,0 | 68 | 48 | 14 / 0,44s | Forja de Ferro (martelo): `2 barra_ferro + 1 couro` |
| `espada` | Espada | Ferro | +8 | 180 | 3,0 | 24 | 17 | 17 / 0,52s | *Sem receita/drop atual (item legado do catálogo)* |
| `espada_cobre` | Espada de cobre | Cobre | +10 | 175 | 1,65 | 58 | 41 | 17 / 0,52s | Forja de Cobre (martelo): `4 barra_cobre + 2 madeira + 1 couro` |
| `espada_ferro` | Espada de ferro | Ferro | +14 | 200 | 5,0 | 110 | 77 | 17 / 0,52s | Forja de Ferro (martelo): `4 barra_ferro + 1 madeira_nobre + 2 couro` |
| `lanca_madeira` | Lança de madeira | Madeira | +6 | 45 | 2,0 | 16 | 11 | 19 / 0,64s | Manual: `6 madeira + 2 fibra_grama` |
| `lanca_cobre` | Lança de cobre | Cobre e madeira | +11 | 170 | 1,75 | 56 | 39 | 19 / 0,64s | Forja de Cobre (martelo): `3 barra_cobre + 5 madeira + 2 fibra_grama` |
| `lanca_militar` | Lança militar | Ferro | +15 | 220 | 4,5 | 115 | 81 | 19 / 0,64s | Forja de Ferro (martelo): `3 barra_ferro + 3 madeira_nobre + 1 couro` |
| `arco_simples` | Arco simples | Madeira | +5 | 50 | 1,5 | 20 | 14 | 16 / 0,55s | Manual: `6 madeira + 2 corda` · Mesa: `6 madeira + 3 corda` |
| `arco_ferro` | Arco reforçado | Madeira e ferro | +11 | 140 | 2,2 | 98 | 69 | 16 / 0,55s | Forja de Ferro (martelo): `2 barra_ferro + 3 madeira_nobre + 2 corda` |

*(Observação: o jogador tem dano base `1`, portanto o dano total equipado é `1 + Dano+`. Os arcos usam `flecha` e têm tempo de puxada de `1,7s` com bloqueio da mão esquerda enquanto ativos.)*

---

### 2.4 Ferramentas (15 itens)

| ID | Nome | Tipo / Tier | Mult. | Dano+ | Durab. | Peso | Valor base | Venda | Efeito / Uso | Receita |
|---|---|---|---:|---:|---:|---:|---:|---:|---|---|
| `machado_pedra` | Machado de pedra | Machado T1 | ×1 | +3 | 100 | 3,0 | 16 | 11 | Derruba árvores comuns (10 golpes) | Manual: `5 pedra + 5 madeira + 3 fibra_grama` |
| `machado_cobre` | Machado de cobre | Machado T2 | ×2 | +6 | 155 | 1,6 | 46 | 32 | Derruba árvores comuns (7 golpes) e nobres (10) | Forja Cobre (martelo): `3 barra_cobre + 4 madeira + 2 fibra_grama` |
| `machado_ferro` | Machado de ferro | Machado T3 | ×3 | +9 | 270 | 1,9 | 92 | 64 | Derruba árvores comuns (5 golpes) e nobres (7) | Forja Ferro (martelo): `3 barra_ferro + 2 madeira_nobre` |
| `picareta_cobre` | Picareta de cobre | Picareta T2 | ×2 | +5 | 160 | 1,7 | 48 | 34 | Minera rochas/carvão/cobre (7 golpes) e ferro/prata/ouro (10) | Forja Cobre (martelo): `3 barra_cobre + 4 madeira + 2 fibra_grama` |
| `picareta_ferro` | Picareta de ferro | Picareta T3 | ×3 | +7 | 280 | 2,0 | 95 | 67 | Minera tudo + **única capaz de quebrar Cristal Sombrio (5 golpes)** | Forja Ferro (martelo): `3 barra_ferro + 2 madeira_nobre` |
| `martelo_pedra` | Martelo simples | Martelo T1 (Pedra rústica) | ×1 | +2 | 100 | 3,0 | 18 | 13 | Mineração T1 e requisito de forja inicial | Manual: `6 pedra + 5 madeira + 3 fibra_grama` |
| `martelo_cobre` | Martelo de cobre | Martelo T2 | ×2 | +5 | 170 | 2,0 | 50 | 35 | Mineração T2 e requisito de forja | Forja Cobre (martelo): `4 barra_cobre + 4 madeira` |
| `martelo_ferro` | Martelo de ferro | Martelo T3 | ×3 | +7 | 200 | 4,0 | 96 | 67 | Mineração T3 e requisito de forja | Forja Ferro (martelo): `4 barra_ferro + 2 madeira_nobre` |
| `foice_pedra` | Foice de pedra | Foice T1 | ×1 | +3 | 80 | 1,0 | 16 | 11 | Colhe arbustos com espinhos sem dano (1×) | Manual: `4 pedra + 4 madeira + 3 fibra_grama` |
| `foice_cobre` | Foice de cobre | Foice T2 | ×2 | +5 | 150 | 1,15 | 44 | 31 | Colhe moitas/espinheiros em dobro (2×) sem dano | Forja Cobre (martelo): `2 barra_cobre + 3 madeira + 2 fibra_grama` |
| `foice_ferro` | Foice de ferro | Foice T3 | ×3 | +8 | 180 | 2,5 | 88 | 62 | Colhe moitas/espinheiros em triplo (3×) sem dano | Forja Ferro (martelo): `2 barra_ferro + 2 madeira_nobre` |
| `pa_madeira` | Pá de madeira | Pá T1 | ×1 | +2 | 45 | 1,5 | 12 | 8 | Cava terra seca (`1`/uso) com 30% chance de `minhoca` | Manual: `6 madeira + 2 fibra_grama` |
| `pederneira_pedra` | Pederneira de pedra | Fogo | — | +1 | 60 | 0,5 | 10 | 7 | Acende fogueiras, forno simples e tocha improvisada | Manual: `4 pedra + 1 fibra_grama` |
| `tesoura_la` | Tesoura de lã | Tesoura T2 | ×1 | +1 | 100 | 0,65 | 36 | 25 | Tosquia ovelhas vivas sem machucá-las (`2–3 la`) | Forja Cobre (martelo): `2 barra_cobre + 1 madeira + 1 couro` |
| `vara_pesca_simples` | Vara de pesca simples | Pesca (alcance 3 tiles) | — | +1 | 60 | 1,2 | 10 | 7 | Lança boia na água até 3 tiles; pesca automática (mover cancela) | Manual: `3 madeira + 2 corda` |

---

### 2.5 Armaduras, Escudos, Bolsas e Equipamentos (15 itens)

| ID | Nome | Slot | Efeito | Durab. | Peso | Valor base | Venda | Receita / Onde obter |
|---|---|---|---|---:|---:|---:|---:|---|
| `elmo_couro` | Elmo de couro | Elmo | `+3` proteção | 80 | 1,2 | 28 | 20 | Mesa: `4 couro + 3 fibra_grama` |
| `armadura_couro` | Armadura de couro | Armadura | `+6` proteção | 100 | 4,0 | 45 | 32 | Mesa: `8 couro + 6 fibra_grama` |
| `botas_couro` | Botas de couro | Botas | `+2` proteção | 90 | 1,5 | 24 | 17 | Mesa: `4 couro + 2 fibra_grama` |
| `escudo_madeira` | Escudo de madeira | Escudo (mão esq.) | `+5` proteção | 70 | 2,5 | 26 | 18 | Mesa: `8 madeira + 2 couro` |
| `escudo_cobre` | Escudo de cobre | Escudo (mão esq.) | `+9` proteção | 120 | 3,4 | 52 | 36 | Forja Cobre (martelo): `4 barra_cobre + 2 madeira + 2 couro` |
| `escudo_ferro` | Escudo de ferro | Escudo (mão esq.) | `+14` proteção | 180 | 4,5 | 86 | 60 | Forja Ferro (martelo): `5 barra_ferro + 1 madeira_nobre + 2 couro` |
| `cinto_equipamentos` | Cinto de equipamentos | Escudo (mão esq.) | Expande barra de ferramentas de `2` para `4` slots | 150 | 1,2 | 48 | 34 | Mesa: `10 couro` |
| `amuleto` | Adorno | Adorno | `+1` proteção | 120 | 0,2 | 55 | 39 | Mesa: `1 barra_ouro + 2 fibra_grama` |
| `tocha_improvisada` | Tocha Improvisada | Mão esquerda | Ilumina ao redor por `5 min` (`300s`); pode apagar/reacender; exige pederneira | — | 0,4 | 8 | 6 | Manual: `1 madeira + 1 resina + 1 fibra_grama` |
| `mochila_simples` | Mochila simples | Mochila | `+4` slots (14 total), `+10 kg` carga *(descrição diz 10)* | 100 | 0,8 | 36 | 25 | *Sem receita/drop atual (item legado)* |
| `bolsa_fibra` | Bolsa de fibra | Mochila | Até `13` slots total, `+15 kg` carga | 120 | 0,5 | 12 | 8 | Mesa: `12 fibra_grama + 3 madeira` |
| `bolsa_couro` | Bolsa de couro | Mochila | Até `15` slots total, `+30 kg` carga | 180 | 0,9 | 36 | 25 | Mesa: `3 couro` |
| `bolsa_mercador_15` | Bolsa da Loja (18 slots) | Mochila | Até `18` slots total, `+35 kg` carga | 220 | 0,7 | 85 | 60 | Loja da Vila (`85` moedas) |
| `mochila_aventureiro` | Mochila de aventureiro | Mochila | `+18` slots (máx. 28), `+45 kg` carga | 240 | 1,2 | 115 | 81 | Mesa: `10 couro + 10 fibra_grama + 3 barra_cobre` |
| `mochila_expedicao` | Mochila de expedição | Mochila | `+24` slots (máx. 28), `+65 kg` carga | 320 | 1,5 | 195 | 137 | Mesa: `14 couro + 4 barra_ferro + 2 barra_prata` |

---

### 2.6 Construção e Estações de Produção (15 itens posicionáveis)

| ID | Nome | Peso | Stack | Valor base | Venda | Efeito / O que produz | Receita |
|---|---|---|---|---:|---:|---|---|
| `tijolo_argila` | Tijolo de argila | 1,0 | 99 | 5 | 4 | Bloco de construção; usado em `forja_cobre`, `forja_ferro` e `forno_tijolos_profissional` | Forno Simples (`4 terra_seca + 3 madeira → 1`, requer pederneira); Forno Prof. (`3 terra_seca + 1 madeira → 2` ou `8 terra_seca + 2 madeira + 1 carvao → 6`) |
| `tijolo_barro` | Tijolo de barro | 1,0 | 99 | 4 | 3 | Bloco de construção (até 8×10) | Forno Simples (`2 terra_seca + 1 madeira → 1`, requer pederneira); Forno Prof. (`2 terra_seca + 1 madeira → 2`) |
| `bloco_pedra` | Tijolo de pedra | 1,5 | 99 | 4 | 3 | Bloco de construção resistente (até 8×10) | Forno Simples (`2 pedra + 1 madeira → 1`, requer pederneira); Forno Prof. (`3 pedra + 1 madeira → 2`) |
| `tabua_madeira` | Tábua de madeira | 0,8 | 99 | 4 | 3 | Bloco de construção; usado em `casa_pequena_madeira` | Mesa: `2 madeira → 2` |
| `escada_madeira_amarrada` | Escada de madeira amarrada | 1,5 | 99 | 7 | 5 | Fixável em paredes verticais e empilhável (segure W para subir) | Manual: `4 madeira + 3 fibra_grama → 2` |
| `forno_tijolos` | Forno de tijolos simples | 10,0 | 5 | 45 | 32 | Queima `tijolo_argila`, `tijolo_barro` e `bloco_pedra` (requer pederneira) | Manual: `50 pedra` |
| `forno_tijolos_profissional` | Forno de Tijolos Profissional | 12,0 | 5 | 90 | 63 | Queima tijolos com maior rendimento e produz `carvao` vegetal | Manual: `10 tijolo_argila + 10 pedra` |
| `mesa_artesanato` | Mesa de artesanato | 5,5 | 5 | 32 | 22 | Fabrica bolsas/mochilas, armaduras de couro, cinto, amuleto, arco, flechas, tábuas, saco de dormir, baú e casa pequena | Manual: `6 madeira + 4 fibra_grama + 2 pedra` |
| `bancada_culinaria` | Bancada Culinária | 5,0 | 5 | 36 | 25 | Produz `sopa_cogumelo_roxa` e `geleia_amora` | Manual: `8 madeira + 6 pedra` |
| `forja_cobre` | Forja de cobre | 8,5 | 5 | 65 | 46 | Funde `barra_cobre` e forja ferramentas/armas/escudo de cobre e `tesoura_la` | Manual: `15 pedra + 10 tijolo_argila + 10 madeira` |
| `forja_ferro` | Forja de ferro | 12,0 | 5 | 145 | 102 | Funde `barra_ferro` e `barra_cobre` (em lote) e forja itens de ferro | Manual: `15 tijolo_argila + 35 pedra + 6 barra_cobre` |
| `fogueira` | Fogueira | 1,8 | 5 | 14 | 10 | Fica acesa `12h` de jogo; aquece o sono (raio `8` tiles) e assa carne vermelha, carne de ave e peixe | Manual: `4 madeira + 5 pedra` |
| `saco_dormir` | Saco de dormir | 1,5 | 5 | 42 | 29 | Permite dormir no mundo (e ser recolhido) | Mesa: `4 la + 4 couro` |
| `bau_madeira` | Baú | 2,5 | 5 | 48 | 34 | Armazenamento de `16` slots; **quando vazio, pode ser recolhido** | Mesa: `6 madeira + 2 barra_ferro` |
| `casa_pequena_madeira` | Casa pequena de madeira | 8,0 | 1 | 145 | 102 | Casa hexagonal posicionável; interaja com a porta para dormir | Mesa: `40 tabua_madeira + 20 pedra + 3 barra_cobre + 5 corda` |

*(Nota sobre o catálogo: `32 recursos + 21 consumíveis + 10 armas + 15 ferramentas + 15 equipamentos + 15 construções/estações = 108 itens exatos`.)*

---

## 3. Resumo Completo de Receitas por Estação

### 3.1 Criação Manual (sem estação — 21 receitas)
- `machado_pedra` (1×): `5 pedra + 5 madeira + 3 fibra_grama`
- `pa_madeira` (1×): `6 madeira + 2 fibra_grama`
- `corda` (1×): `2 fibra_grama`
- `vara_pesca_simples` (1×): `3 madeira + 2 corda`
- `arco_simples` (1×): `6 madeira + 2 corda`
- `flecha` (4×): `1 madeira`
- `tocha_improvisada` (1×): `1 madeira + 1 resina + 1 fibra_grama`
- `lanca_madeira` (1×): `6 madeira + 2 fibra_grama`
- `pederneira_pedra` (1×): `4 pedra + 1 fibra_grama`
- `forno_tijolos` (1×): `50 pedra`
- `martelo_pedra` (1×): `6 pedra + 5 madeira + 3 fibra_grama`
- `escada_madeira_amarrada` (2×): `4 madeira + 3 fibra_grama`
- `foice_pedra` (1×): `4 pedra + 4 madeira + 3 fibra_grama`
- `mesa_artesanato` (1×): `6 madeira + 4 fibra_grama + 2 pedra`
- `forja_cobre` (1×): `15 pedra + 10 tijolo_argila + 10 madeira`
- `forja_ferro` (1×): `15 tijolo_argila + 35 pedra + 6 barra_cobre`
- `tigela_madeira` (1×): `3 madeira`
- `odre_couro` (1×): `2 couro + 3 fibra_grama`
- `bancada_culinaria` (1×): `8 madeira + 6 pedra`
- `forno_tijolos_profissional` (1×): `10 tijolo_argila + 10 pedra`
- `fogueira` (1×): `4 madeira + 5 pedra`

### 3.2 Forno de Tijolos Simples (2s · requer Pederneira — 3 receitas)
- `tijolo_argila` (1×): `4 terra_seca + 3 madeira`
- `tijolo_barro` (1×): `2 terra_seca + 1 madeira`
- `bloco_pedra` (1×): `2 pedra + 1 madeira`

### 3.3 Forno de Tijolos Profissional (2s — 5 receitas)
- `tijolo_argila` (2×): `3 terra_seca + 1 madeira`
- `carvao` (2×): `4 madeira`
- `tijolo_argila` (6×): `8 terra_seca + 2 madeira + 1 carvao`
- `tijolo_barro` (2×): `2 terra_seca + 1 madeira`
- `bloco_pedra` (2×): `3 pedra + 1 madeira`

### 3.4 Mesa de Artesanato (2s — 16 receitas)
- `bolsa_fibra` (1×): `12 fibra_grama + 3 madeira`
- `bolsa_couro` (1×): `3 couro`
- `mochila_aventureiro` (1×): `10 couro + 10 fibra_grama + 3 barra_cobre`
- `mochila_expedicao` (1×): `14 couro + 4 barra_ferro + 2 barra_prata`
- `flecha` (10×): `2 madeira`
- `arco_simples` (1×): `6 madeira + 3 corda`
- `elmo_couro` (1×): `4 couro + 3 fibra_grama`
- `armadura_couro` (1×): `8 couro + 6 fibra_grama`
- `botas_couro` (1×): `4 couro + 2 fibra_grama`
- `escudo_madeira` (1×): `8 madeira + 2 couro`
- `cinto_equipamentos` (1×): `10 couro`
- `amuleto` (1×): `1 barra_ouro + 2 fibra_grama`
- `saco_dormir` (1×): `4 la + 4 couro`
- `bau_madeira` (1×): `6 madeira + 2 barra_ferro`
- `tabua_madeira` (2×): `2 madeira`
- `casa_pequena_madeira` (1×): `40 tabua_madeira + 20 pedra + 3 barra_cobre + 5 corda`

### 3.5 Bancada Culinária (2s — 2 receitas)
- `sopa_cogumelo_roxa` (1×): `1 tigela_madeira + 1 cogumelo + 1 amora_roxa`
- `geleia_amora` (1×): `1 tigela_madeira + 1 amora_vermelha`

### 3.6 Fogueira Acesa (3 receitas)
- `carne_assada` (1×): `1 carne_crua`
- `carne_ave_assada` (1×): `1 carne_ave_crua`
- `peixe_assado` (1×): `1 peixe_cru`

### 3.7 Forja de Cobre (2s — 10 receitas)
**Fundição (sem martelo):**
- `barra_cobre` (1×): `2 minerio_cobre + 1 carvao`
- `barra_cobre` (1×): `2 minerio_cobre + 3 madeira`

**Forja (requer martelo):**
- `picareta_cobre` (1×): `3 barra_cobre + 4 madeira + 2 fibra_grama`
- `machado_cobre` (1×): `3 barra_cobre + 4 madeira + 2 fibra_grama`
- `martelo_cobre` (1×): `4 barra_cobre + 4 madeira`
- `foice_cobre` (1×): `2 barra_cobre + 3 madeira + 2 fibra_grama`
- `espada_cobre` (1×): `4 barra_cobre + 2 madeira + 1 couro`
- `lanca_cobre` (1×): `3 barra_cobre + 5 madeira + 2 fibra_grama`
- `tesoura_la` (1×): `2 barra_cobre + 1 madeira + 1 couro`
- `escudo_cobre` (1×): `4 barra_cobre + 2 madeira + 2 couro`

### 3.8 Forja de Ferro (2s — 11 receitas)
**Fundição (sem martelo):**
- `barra_ferro` (1×): `2 minerio_ferro + 2 carvao`
- `barra_cobre` (2×): `3 minerio_cobre + 1 carvao`

**Forja (requer martelo):**
- `picareta_ferro` (1×): `3 barra_ferro + 2 madeira_nobre`
- `machado_ferro` (1×): `3 barra_ferro + 2 madeira_nobre`
- `martelo_ferro` (1×): `4 barra_ferro + 2 madeira_nobre`
- `foice_ferro` (1×): `2 barra_ferro + 2 madeira_nobre`
- `espada_ferro` (1×): `4 barra_ferro + 1 madeira_nobre + 2 couro`
- `adaga_ferro` (1×): `2 barra_ferro + 1 couro`
- `lanca_militar` (1×): `3 barra_ferro + 3 madeira_nobre + 1 couro`
- `arco_ferro` (1×): `2 barra_ferro + 3 madeira_nobre + 2 corda`
- `escudo_ferro` (1×): `5 barra_ferro + 1 madeira_nobre + 2 couro`

---

## 4. Fontes de Coleta no Mundo

| Nodo / Ação | Ferramenta mínima | Reaparece? | Drops |
|---|---|---|---|
| Graveto no chão | Mão | Não | `1 madeira` |
| Pedregulho no chão | Mão | Não | `1 pedra` |
| Tufo de grama | Mão | — | `1 fibra_grama` + `35% semente` + `22% muda_arvore` |
| Cavar terra | `pa_madeira` | — | `1 terra_seca` + `30% minhoca` |
| Moita | Mão ou Foice | Sim (16h) | `2×m fibra_grama` + `1×m semente` + `erva_medicinal` (40% mão / 100% foice) |
| Arbusto de amora vermelha | Mão | Sim (16h) | `1 amora_vermelha` |
| Arbusto com espinhos | Foice (sem foice causa `2` dano) | Sim (16h) | `2×m amora_roxa` + `2×m fibra_grama` + `1×m erva_medicinal` + `1×m semente` *(atravessar causa `1` dano a cada 1,1s)* |
| Cogumelo | Mão | Sim (16h) | `1 cogumelo` (`35%` chance de `2`) |
| Árvore comum | Machado T1+ | Não | `10`/`13`/`18 madeira` + `1 muda_arvore` + `45%` de `1`/`2`/`3 resina` |
| Árvore grande (nobre) | Machado T2+ | Não | `10`/`14 madeira_nobre` + `3`/`5 madeira` + `2`/`3 resina` + `1 muda_arvore` |
| Rocha comum / grande | Picareta ou Martelo T1+ | Não | `10`/`13`/`18 pedra` + `55%` de `1`/`2`/`3 silex` |
| Veio de carvão | Picareta ou Martelo T1+ | Não | `10`/`13`/`18 pedra` + `4`/`7`/`10 carvao` |
| Veio de cobre | Picareta ou Martelo T1+ | Não | `10`/`13`/`18 pedra` + `3`/`6`/`9 minerio_cobre` |
| Veio de ferro | Picareta ou Martelo T2+ | Não | `13`/`18 pedra` + `4`/`7 minerio_ferro` |
| Veio de prata | Picareta ou Martelo T2+ | Não | `13`/`18 pedra` + `3`/`6 minerio_prata` |
| Veio de ouro | Picareta ou Martelo T2+ | Não | `13`/`18 pedra` + `2`/`5 minerio_ouro` |
| **Cristal Sombrio** | **Picareta de ferro** (exata) | Não | `2–3 fragmento_sombrio` *(aura de `12` tiles corrompe animais e monstros próximos: `2×` tamanho e `2×` dano)* |
| Tosquiar ovelha viva | `tesoura_la` | Lã regenera | `2–3 la` |
| Pesca na água | `vara_pesca_simples` | Contínua | `1 peixe_cru` (peixe P/M) ou `2 peixe_cru` (peixe grande). Chance base `1%` (`20%` com minhoca), `+1%/s` até `50%`. Largura: `1 tile` só P; `2–3 tiles` M; `≥4 tiles` inclui G |
| Vegetais selvagens | Mão | — | Pântano/mangue/tropical/bambu (`2,2%`): `arroz`, `pepino`, `tomate`, `brocolis`, `abobora`, `feijao`. Floresta/planície/pradaria (`1,4%`): `cenoura`, `batata`, `beterraba`, `trigo`, `feijao`, `tomate`, `abobora`. Savana/taiga (`0,6%`): `batata`, `trigo`, `cenoura` |

---

## 5. Drops de Animais e Monstros

| Criatura | Drops |
|---|---|
| `aldeao`, `aldea`, `guarda` | Nenhum |
| `pombo` | `1–2 pena` (+ `55%` de `1 carne_ave_crua`) |
| `galinha` | `1 carne_ave_crua` + `1–2 pena` |
| `ovelha` | `1–2 carne_crua` + `1 couro` + `1 la` |
| `coelho` | `1 carne_crua` + `1 couro` |
| `vaca` | `2–3 carne_crua` + `1–2 couro` |
| `cavalo` | `2–3 couro` + `1 carne_crua` |
| `raposa` | `1 couro` + `1 carne_crua` |
| `lagarto` | `1 couro` |
| `crocodilo` | `2 couro` + `1 carne_crua` |
| `javali` | `2 carne_crua` + `1 couro` |
| `cacto` | `2–3 fibra_grama` + `1 semente` |
| `formiga` | `1 essencia_sombria` |
| `slime` | `1–2 essencia_sombria` |
| `gosma` | `1–2 essencia_sombria` |
| `goblin` / `goblin_neve` | `1 couro` + `1–2 pedra` |
| `harpia` | `2–3 pena` + `1 essencia_sombria` |
| `monstro_pantano` | `2 essencia_sombria` + `2 fibra_grama` |
| `monstro_neves` | `2 essencia_sombria` + `2 couro` |
| `troll` | `2–3 osso` + `2 essencia_sombria` + `2 pedra` |
| `bruxa` | `2 essencia_sombria` + `1 osso` |
| `esqueleto` | `1–2 osso` |
| `ladra` | `1 couro` + `2 madeira` |
| `lobo` | `1 couro` + `1 osso` |
| `lobisomem_quad` / `lobisomem_bipe` | `2 couro` + `2 osso` + `1 essencia_sombria` |

---

## 6. Desbloqueios da Loja da Vila

- **Nível 1+:** `pedra`, `madeira`, `fibra_grama`, `pao`, todos os `21` itens de criação simples (`RECEITAS_MANUAIS`), `bolsa_mercador_15` (`85` moedas) e vegetais da horta da vila (máx. `5`/dia cada).
- **Nível 4+:** adiciona `terra_seca`, `carne_crua`, `carne_ave_crua`, `peixe_cru`, `couro`, `la`, `pena`, `osso`, `amora_vermelha`, `amora_roxa`, `cogumelo` e `erva_medicinal`.
- **Nível 6+:** adiciona `carvao`, `minerio_cobre`, `minerio_ferro`, `minerio_prata`, `minerio_ouro`, `barra_prata` e `barra_ouro`.
- **Estações no perímetro da vila:** qualquer estação construída dentro do raio da vila adiciona automaticamente suas receitas à loja daquela vila (pelo preço `custo dos ingredientes × 2`).

---

## 7. Observações de Itens Sem Receita / Inconsistências Atuais

Itens que existem no catálogo, mas atualmente têm alguma lacuna no jogo (listados aqui apenas para referência, sem alterar nada):

1. `adaga`, `espada` e `mochila_simples`: existem no catálogo, mas não possuem receita nem drop.
2. `minerio_prata` e `minerio_ouro`: são mineráveis, mas ainda **não há receita de fundição** para transformá-los em `barra_prata` e `barra_ouro` (essas barras hoje só entram via Loja Nv. 6+).
3. `muda_arvore`, `semente`, `silex`, `pena`, `osso`, `essencia_sombria`, `fragmento_sombrio` e `odre_couro`: ainda não entram em nenhuma receita.
4. `mochila_simples`: a descrição diz `"Mochila de 10 slots"`, mas os atributos dão `+4` slots (`14` total) e `+10 kg`.
5. `arco_simples`: tem duas receitas diferentes — na criação manual custa `6 madeira + 2 corda`, e na Mesa de Artesanato custa `6 madeira + 3 corda`.
6. `bolsa_fibra`: a nota da receita diz `+6 espaços`, mas a definição real do item define `slotsTotal: 13` (isto é, `+3` sobre os `10` iniciais).
