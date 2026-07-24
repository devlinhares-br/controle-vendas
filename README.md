# Controle de Vendas

Sistema desktop **100% offline** de controle de vendas para dropshipping/revenda manual na Shopee.

**Stack:** Go + Wails v2 · React + TypeScript + Vite · Tailwind CSS (componentes estilo shadcn/ui) · SQLite embutido via `modernc.org/sqlite` (sem CGO).

## Como rodar

```bash
# Desenvolvimento (hot reload)
wails dev

# Gerar o executável Windows
wails build
# → build/bin/ControleVendas.exe
```

> O Wails CLI é instalado com: `go install github.com/wailsapp/wails/v2/cmd/wails@latest`

## Banco de dados

O arquivo é criado automaticamente na primeira execução em:

```
%APPDATA%\ControleVendas\vendas.db
```

Tabelas: `clientes`, `fornecedores`, `produtos`, `pedidos`, `caixa` — criadas via migration em [internal/db/db.go](internal/db/db.go). Para backup, basta copiar o arquivo `.db`.

## Estrutura

```
main.go                      # bootstrap do Wails (janela, tema dark)
app.go                       # bindings expostos ao frontend (window.go.main.App)
internal/
  db/db.go                   # conexão + migrations SQLite
  models/models.go           # structs das entidades
  repository/                # CRUD + regras de negócio
    resumo.go                # cálculo mensal de Lucro Real e Dízimo
frontend/
  src/lib/api.ts             # ponte tipada para os bindings do Go
  src/components/ui/         # design system (tema claro azul/branco, estilo shadcn/ui)
  src/pages/                 # Dashboard, Pedidos, Clientes, Produtos, Fornecedores, Caixa
```

## Regras de negócio

- **Valores do pedido são totais** — ao selecionar um produto no formulário de pedido, o sistema sugere `preço padrão × quantidade` e `custo padrão × quantidade` (editáveis).
- **Lucro Real (mês)** = `Σ (valor_venda + frete_cliente)` − `Σ (custo_fornecedor + frete_fornecedor)` − saídas avulsas do caixa no mês.
- **Integração com o caixa**: ao registrar um pedido com a opção "Lançar no caixa", o resultado líquido entra no caixa vinculado ao pedido (`caixa.pedido_id`). Movimentos vinculados **não** contam como "saídas/entradas avulsas" no cálculo do lucro — evita contagem dupla. Editar o pedido sincroniza o lançamento; excluir o pedido remove-o.
- **Dízimo** = 10% do Lucro Real. Configurável em [internal/repository/resumo.go](internal/repository/resumo.go):
  - `DizimoPercentual` — fração aplicada (padrão `0.10`);
  - `DizimoSobreFaturamento` — `true` para calcular sobre o faturamento bruto.
