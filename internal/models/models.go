package models

// Datas são armazenadas como TEXT no formato ISO "YYYY-MM-DD" para
// ordenação e filtro por mês direto no SQLite.

type Cliente struct {
	ID          int64  `json:"id"`
	Nome        string `json:"nome"`
	CEP         string `json:"cep"`
	Rua         string `json:"rua"`
	Numero      string `json:"numero"`
	Complemento string `json:"complemento"`
	Bairro      string `json:"bairro"`
	Cidade      string `json:"cidade"`
	UF          string `json:"uf"`
	CPF         string `json:"cpf"` // opcional; único quando informado
	Telefone    string `json:"telefone"`
}

type Fornecedor struct {
	ID          int64  `json:"id"`
	Nome        string `json:"nome"`
	Telefone    string `json:"telefone"`
	LinkLoja    string `json:"link_loja"`
	Detalhes    string `json:"detalhes"`
	CEP         string `json:"cep"`
	Rua         string `json:"rua"`
	Numero      string `json:"numero"`
	Complemento string `json:"complemento"`
	Bairro      string `json:"bairro"`
	Cidade      string `json:"cidade"`
	UF          string `json:"uf"`
	Ativo       bool   `json:"ativo"` // desativado = oculto nos formulários, histórico preservado
}

type Produto struct {
	ID                 int64   `json:"id"`
	SKUCodigo          string  `json:"sku_codigo"`
	Nome               string  `json:"nome"`
	Descricao          string  `json:"descricao"`
	FornecedorPadraoID *int64  `json:"fornecedor_padrao_id"`
	CustoPadrao        float64 `json:"custo_padrao"`
	PrecoVendaPadrao   float64 `json:"preco_venda_padrao"`
}

// ProdutoDetalhado inclui o nome do fornecedor padrão para exibição em tabelas.
type ProdutoDetalhado struct {
	Produto
	FornecedorNome string `json:"fornecedor_nome"`
}

// ItemPedidoInput é uma linha do carrinho enviada pelo frontend ao criar ou
// atualizar um pedido. ID = 0 identifica um item novo; ID > 0 identifica um
// item existente (usado apenas como referência — Atualizar recria as linhas).
// Cada item carrega seu próprio fornecedor, custo e frete, porque um mesmo
// pedido do cliente pode reunir produtos comprados de fornecedores diferentes.
type ItemPedidoInput struct {
	ID                  int64   `json:"id"`
	ProdutoID           int64   `json:"produto_id"`
	FornecedorID        *int64  `json:"fornecedor_id"`
	NumPedidoFornecedor string  `json:"num_pedido_fornecedor"`
	RastreioFornecedor  string  `json:"rastreio_fornecedor"`
	Quantidade          int64   `json:"quantidade"`
	ValorUnitario       float64 `json:"valor_unitario"`
	CustoUnitario       float64 `json:"custo_unitario"`
	FreteFornecedor     float64 `json:"frete_fornecedor"`
	Observacao          string  `json:"observacao"`
}

// PedidoInput é o payload de criação/atualização de um pedido: os dados do
// cabeçalho (cliente, frete pago pelo cliente, desconto) mais o carrinho.
type PedidoInput struct {
	ID               int64   `json:"id"`
	ClienteID        int64   `json:"cliente_id"`
	NumPedidoCliente string  `json:"num_pedido_cliente"`
	RastreioCliente  string  `json:"rastreio_cliente"`
	DataPedido       string  `json:"data_pedido"`
	Status           string  `json:"status"`
	FreteCliente     float64 `json:"frete_cliente"`
	// Desconto: valor absoluto (R$) ou percentual, conforme DescontoPercentual.
	Desconto           float64           `json:"desconto"`
	DescontoPercentual bool              `json:"desconto_percentual"`
	Itens              []ItemPedidoInput `json:"itens"`
	// Descricao é um texto livre sobre o pedido como um todo — não entra em
	// nenhum cálculo.
	Descricao string `json:"descricao"`
}

// ItemPedidoDetalhado agrega os nomes das entidades relacionadas ao item
// para exibição, sem exigir uma segunda consulta no frontend.
type ItemPedidoDetalhado struct {
	ItemPedidoInput
	ProdutoNome    string `json:"produto_nome"`
	SKUCodigo      string `json:"sku_codigo"`
	FornecedorNome string `json:"fornecedor_nome"`
}

// PedidoDetalhado é o pedido completo com itens e totais já calculados —
// o frontend não precisa reimplementar a soma para exibir a listagem.
type PedidoDetalhado struct {
	ID                 int64                 `json:"id"`
	ClienteID          int64                 `json:"cliente_id"`
	ClienteNome        string                `json:"cliente_nome"`
	NumPedidoCliente   string                `json:"num_pedido_cliente"`
	RastreioCliente    string                `json:"rastreio_cliente"`
	DataPedido         string                `json:"data_pedido"`
	Status             string                `json:"status"`
	FreteCliente       float64               `json:"frete_cliente"`
	Desconto           float64               `json:"desconto"`
	DescontoPercentual bool                  `json:"desconto_percentual"`
	Descricao          string                `json:"descricao"`
	Itens              []ItemPedidoDetalhado `json:"itens"`
	Subtotal           float64               `json:"subtotal"`       // Σ valor_unitario × quantidade
	CustoTotal         float64               `json:"custo_total"`    // Σ (custo_unitario × quantidade + frete_fornecedor)
	ValorDesconto      float64               `json:"valor_desconto"` // desconto já convertido para R$
	ValorTotal         float64               `json:"valor_total"`    // subtotal + frete_cliente - valor_desconto
	Lucro              float64               `json:"lucro"`          // valor_total - custo_total
	NoCaixa            bool                  `json:"no_caixa"`
}

// GrupoPedidosDuplicados agrupa pedidos que compartilham cliente e número
// do pedido — sintoma típico de dados migrados da versão anterior, que só
// aceitava um produto por pedido (um pedido do Shopee com vários produtos
// virava várias linhas repetindo o mesmo número).
type GrupoPedidosDuplicados struct {
	NumPedidoCliente string            `json:"num_pedido_cliente"`
	Pedidos          []PedidoDetalhado `json:"pedidos"`
}

type Orcamento struct {
	ID                  int64   `json:"id"`
	ClienteID           int64   `json:"cliente_id"`
	ProdutoID           int64   `json:"produto_id"`
	FornecedorID        *int64  `json:"fornecedor_id"`
	NumPedidoCliente    string  `json:"num_pedido_cliente"`
	NumPedidoFornecedor string  `json:"num_pedido_fornecedor"`
	RastreioCliente     string  `json:"rastreio_cliente"`
	RastreioFornecedor  string  `json:"rastreio_fornecedor"`
	Quantidade          int64   `json:"quantidade"`
	ValorVenda          float64 `json:"valor_venda"`
	FreteCliente        float64 `json:"frete_cliente"`
	CustoFornecedor     float64 `json:"custo_fornecedor"`
	FreteFornecedor     float64 `json:"frete_fornecedor"`
	DataOrcamento       string  `json:"data_orcamento"`
	// Observacao é um texto livre para detalhar itens avulsos ou o
	// conteúdo de kits — não entra em nenhum cálculo.
	Observacao string `json:"observacao"`
}

type OrcamentoDetalhado struct {
	Orcamento
	ClienteNome    string  `json:"cliente_nome"`
	ProdutoNome    string  `json:"produto_nome"`
	FornecedorNome string  `json:"fornecedor_nome"`
	Lucro          float64 `json:"lucro"`
}

const (
	TipoEntrada = "entrada"
	TipoSaida   = "saida"
)

// MovimentoCaixa: PedidoID != nil indica lançamento gerado automaticamente
// por um pedido (usado para não contar duas vezes no Lucro Real).
type MovimentoCaixa struct {
	ID        int64   `json:"id"`
	Tipo      string  `json:"tipo"`
	Data      string  `json:"data"`
	Descricao string  `json:"descricao"`
	Valor     float64 `json:"valor"`
	PedidoID  *int64  `json:"pedido_id"`
}

// ResumoMensal é o payload do Dashboard.
type ResumoMensal struct {
	Ano             int     `json:"ano"`
	Mes             int     `json:"mes"`
	Faturamento     float64 `json:"faturamento"`      // Σ (valor_venda + frete_cliente)
	CustoFornecedor float64 `json:"custo_fornecedor"` // Σ (custo_fornecedor + frete_fornecedor)
	SaidasAvulsas   float64 `json:"saidas_avulsas"`   // saídas do caixa sem pedido vinculado
	EntradasAvulsas float64 `json:"entradas_avulsas"` // entradas do caixa sem pedido vinculado
	LucroReal       float64 `json:"lucro_real"`
	Dizimo          float64 `json:"dizimo"`
	TotalPedidos    int     `json:"total_pedidos"`
	SaldoCaixa      float64 `json:"saldo_caixa"` // saldo global (todas as datas)
}
