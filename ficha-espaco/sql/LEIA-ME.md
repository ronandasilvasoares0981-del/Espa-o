# SQL do projeto

Rode no **SQL Editor do Supabase**, na ordem:

| Arquivo | O que faz |
|---|---|
| `01_tabelas.sql` | tabelas |
| `02_funcoes_e_rls.sql` | funções, permissões (RLS) e party |
| `03_storage.sql` | bucket de fotos |
| `04_rpcs_e_realtime.sql` | funções do app e tempo real |
| `05_sistema.sql` | loja, cartas, inventário, bloqueio de campos do mestre |
| `06_cartas.sql` | **cartas atuais** (raridades, combinações, buffs com status, giros, anti-duplicação, tabela de chances) |
| `07_opcional_exemplo_loja_cartas.sql` | opcional: item e carta de exemplo |
| `08_mestres.sql` | **mestres**: lista quem é mestre, lista as contas, adiciona e remove mestre por e-mail (rode um bloco por vez, quando precisar) |
| `09_erros.sql` | lista de erros do site, só para o mestre |
| `10_opcional_trava_fichas.sql` | opcional: **trava das fichas** (o que o player já colocou, só o mestre altera) |

## Já instalei antes — o que rodo?
- Só o **`06_cartas.sql`** (é seguro rodar de novo e substitui os antigos 09 a 14).
- Se criar party dava erro de RLS e você nunca rodou o `07_correcao_party` antigo, rode o `02_funcoes_e_rls.sql` de novo (já inclui a correção).

## Regras para manter organizado
- Cada arquivo tem um assunto; mudanças em cartas vão no `06`, sem criar arquivos soltos novos.
- Todos usam `create or replace`/`if not exists`, então podem ser rodados de novo.
- Arquivos seus (ex.: definir o mestre) ficam fora desta pasta ou com prefixo `99_`.

## Atualização v10
Re-execute `06_cartas.sql`: adiciona `pity_lendario`, `access`, `tarot_card_access`, `tarot_pity`, `card_grimoire` e troca `card_odds(uuid)` por `card_odds(carta, ficha)`.

## Atualização v11
Re-execute `05_sistema.sql` (tipo/categoria da loja; recria `shop_overview` e `buy_item`) e depois `06_cartas.sql` (garantia de Mítico).
Garantia visível/secreta por carta (`pity_visivel`): basta re-executar `06_cartas.sql`.

## Atualização v12 (segurança)
Já instalou antes? Re-execute `04`, `05` e `06`, nesta ordem. Fecha para quem não fez login as funções do app e impede que um jogador chame `sys_draw_one` para forçar um Lendário.
O `02` agora traz a mesma proteção de campos do `05`, então rodá-lo de novo não a desfaz mais. Sempre que rodar o `05`, rode o `06` em seguida.

## Atualização v13 (só o mestre altera o que já foi colocado)
Opcional: rode `10_opcional_trava_fichas.sql` depois do `05`. Rodar o `02` ou o `05` de novo desliga a trava. Equipamentos, skills, talentos e mutações: o player adiciona, mas só o mestre edita, reordena ou remove. Skill e talento novos do player nascem no rank F, e ficha criada ou importada por player começa com barras e atributos padrão.

## Atualização v14 (nível e XP)
Publique primeiro a versão nova do site e depois re-execute `05` e `06`, nesta ordem. Não liga a trava da v13. Cria `give_xp` e protege `level` e `xp`, que só o mestre altera. Fichas antigas começam no nível 1 com 0 XP. Antes disso, o site avisa que o banco ainda não conhece nível e XP.

## Atualização v15 (pontos por nível e lista de erros)
Publique primeiro a versão nova do site e depois rode `05`, `06` e `09`, nesta ordem. Quem ainda não fez a v14 faz as duas de uma vez assim. Não liga a trava da v13; se você usa a trava, rode o `10` de novo no fim. O `05` protege o caderno de pontos (`points`), que só o mestre altera, e o `09` cria a lista de erros.
