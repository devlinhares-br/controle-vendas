# Controle de Vendas

Sistema desktop **100% offline** de controle de vendas para dropshipping/revenda manual (Shopee e afins): clientes, fornecedores, produtos, orçamentos, pedidos com carrinho de múltiplos itens, caixa e dashboard financeiro.

Licenciado sob [MIT](LICENSE) — código aberto, uso e modificação livres, mantendo os créditos.

**Stack:** Go + Wails v2 · React + TypeScript + Vite · Tailwind CSS (componentes estilo shadcn/ui) · SQLite embutido via `modernc.org/sqlite` (sem CGO, sem instalação de driver externo).

## Como rodar

```bash
# Desenvolvimento (hot reload)
wails dev

# Gerar o executável Windows
wails build
# → build/bin/ControleVendas.exe
```

> O Wails CLI é instalado com: `go install github.com/wailsapp/wails/v2/cmd/wails@latest`

## Funcionalidades

- **Dashboard** — faturamento, custos, lucro real e dízimo do mês, navegável por período, com os pedidos mais recentes.
- **Orçamentos** — proposta de venda de um produto, com campo de observação livre (detalhe de itens avulsos ou kits); pode ser transformado em pedido com um clique.
- **Pedidos** — carrinho com múltiplos produtos por pedido, cada item com seu próprio fornecedor/custo/frete/rastreio; desconto em R$ ou %; status de acompanhamento; validação de número de pedido duplicado; detecção e fusão assistida de pedidos duplicados (herdados de versões antigas que só suportavam um produto por pedido).
- **Clientes / Fornecedores / Produtos** — cadastro completo de endereço com busca automática de CEP (ViaCEP), fornecedores podem ser desativados sem perder histórico, SKU sugerido automaticamente ao cadastrar produto.
- **Caixa** — lançamentos manuais e automáticos (vinculados a pedidos), saldo e histórico.
- **Verificação de atualização** — o app consulta o GitHub Releases deste repositório ao abrir e avisa quando há uma versão mais nova, com link direto para baixar.
- **Backup automático do banco** — antes de qualquer migração estrutural, uma cópia do banco é salva em `%APPDATA%\ControleVendas\backups`, para rollback manual se algo der errado.

## Banco de dados

O arquivo é criado automaticamente na primeira execução em:

```
%APPDATA%\ControleVendas\vendas.db
```

Schema e migrações incrementais em [internal/db/db.go](internal/db/db.go) — idempotentes, cada versão nova do app atualiza bancos antigos automaticamente na abertura (com backup prévio quando a migração é estrutural). Para um backup manual, basta copiar o arquivo `.db`.

## Estrutura

```
main.go                          # bootstrap do Wails (janela, tema)
app.go                           # bindings expostos ao frontend (window.go.main.App)
internal/
  atualizacao/                   # checagem de versão via GitHub Releases
  cep/                           # busca de endereço via ViaCEP
  db/                            # conexão, schema e migrações do SQLite
  models/                        # structs das entidades (contratos com o frontend)
  repository/                    # CRUD e regras de negócio por entidade
  version/                       # versão atual do build
frontend/
  src/lib/api.ts                 # ponte tipada para os bindings do Go
  src/lib/utils.ts                # formatação (moeda, data), helpers
  src/components/ui/              # design system (tema claro, estilo shadcn/ui)
  src/components/MesclarPedidosDialog.tsx  # fusão assistida de pedidos duplicados
  src/pages/                      # Dashboard, Orçamentos, Pedidos, Clientes, Produtos, Fornecedores, Caixa
```

## Regras de negócio

- **Pedido = cabeçalho + itens.** `pedidos` guarda cliente, número/rastreio, data, status, frete do cliente e desconto; `pedido_itens` guarda cada produto do carrinho com fornecedor, custo e frete próprios (produtos do mesmo pedido podem vir de fornecedores diferentes).
- **Cálculo do pedido**: `Subtotal = Σ (valor_unitário × quantidade)`; `Custo = Σ (custo_unitário × quantidade + frete_fornecedor)`; `Desconto` convertido para R$ (se percentual, nunca maior que o subtotal); `Total = Subtotal + frete_cliente − Desconto`; `Lucro = Total − Custo`.
- **Lucro Real (mês)** = `Σ Total dos pedidos do mês` − `Σ Custo dos pedidos do mês` − saídas avulsas do caixa no mês.
- **Integração com o caixa**: ao registrar um pedido com "Lançar no caixa", o lucro líquido entra vinculado ao pedido (`caixa.pedido_id`). Lançamentos vinculados **não** contam como avulsos no cálculo do Lucro Real — evita contagem dupla. Editar o pedido resincroniza o lançamento; excluir remove-o.
- **Dízimo** = 10% do Lucro Real. Configurável em [internal/repository/resumo.go](internal/repository/resumo.go):
  - `DizimoPercentual` — fração aplicada (padrão `0.10`);
  - `DizimoSobreFaturamento` — `true` para calcular sobre o faturamento bruto em vez do lucro.
- **Número de pedido duplicado**: bloqueado ao criar ou ao alterar deliberadamente o número para um já existente; pedidos legados que já tinham números repetidos entre si (de antes dessa validação existir) continuam editáveis normalmente, sem forçar renumeração.

## Licença

[MIT](LICENSE) © Lucas Linhares — veja o arquivo de licença para o texto completo.
