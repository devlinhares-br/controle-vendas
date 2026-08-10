package main

import (
	"context"
	"database/sql"
	"log"

	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"

	"controle-vendas/internal/atualizacao"
	"controle-vendas/internal/cep"
	"controle-vendas/internal/conectividade"
	"controle-vendas/internal/db"
	"controle-vendas/internal/models"
	"controle-vendas/internal/repository"
	"controle-vendas/internal/version"
)

// App é a struct exposta ao frontend via Wails (window.go.main.App).
type App struct {
	ctx context.Context
	db  *sql.DB

	clientes     *repository.ClienteRepo
	fornecedores *repository.FornecedorRepo
	produtos     *repository.ProdutoRepo
	pedidos      *repository.PedidoRepo
	orcamentos   *repository.OrcamentoRepo
	caixa        *repository.CaixaRepo
	resumo       *repository.ResumoRepo
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx

	conn, err := db.Open()
	if err != nil {
		log.Fatalf("erro ao inicializar banco de dados: %v", err)
	}
	a.db = conn
	a.clientes = &repository.ClienteRepo{DB: conn}
	a.fornecedores = &repository.FornecedorRepo{DB: conn}
	a.produtos = &repository.ProdutoRepo{DB: conn}
	a.pedidos = &repository.PedidoRepo{DB: conn}
	a.orcamentos = &repository.OrcamentoRepo{DB: conn}
	a.caixa = &repository.CaixaRepo{DB: conn}
	a.resumo = &repository.ResumoRepo{DB: conn}
}

func (a *App) shutdown(ctx context.Context) {
	if a.db != nil {
		a.db.Close()
	}
}

// --- Clientes ---

func (a *App) ListarClientes() ([]models.Cliente, error) {
	return a.clientes.Listar()
}

func (a *App) CriarCliente(c models.Cliente) (models.Cliente, error) {
	return a.clientes.Criar(c)
}

func (a *App) AtualizarCliente(c models.Cliente) error {
	return a.clientes.Atualizar(c)
}

func (a *App) ExcluirCliente(id int64) error {
	return a.clientes.Excluir(id)
}

// --- Fornecedores ---

func (a *App) ListarFornecedores() ([]models.Fornecedor, error) {
	return a.fornecedores.Listar()
}

func (a *App) CriarFornecedor(f models.Fornecedor) (models.Fornecedor, error) {
	return a.fornecedores.Criar(f)
}

func (a *App) AtualizarFornecedor(f models.Fornecedor) error {
	return a.fornecedores.Atualizar(f)
}

func (a *App) ExcluirFornecedor(id int64) error {
	return a.fornecedores.Excluir(id)
}

// DefinirFornecedorAtivo desativa (false) ou reativa (true) um fornecedor,
// preservando pedidos e orçamentos vinculados.
func (a *App) DefinirFornecedorAtivo(id int64, ativo bool) error {
	return a.fornecedores.DefinirAtivo(id, ativo)
}

// --- Produtos ---

func (a *App) ListarProdutos() ([]models.ProdutoDetalhado, error) {
	return a.produtos.Listar()
}

func (a *App) CriarProduto(p models.Produto) (models.Produto, error) {
	return a.produtos.Criar(p)
}

func (a *App) AtualizarProduto(p models.Produto) error {
	return a.produtos.Atualizar(p)
}

func (a *App) ExcluirProduto(id int64) error {
	return a.produtos.Excluir(id)
}

// ProximoNumeroPedido sugere o próximo "Nº pedido cliente" para um Pedido
// ou Orçamento novo — numeração compartilhada entre as duas telas.
func (a *App) ProximoNumeroPedido() (string, error) {
	return repository.ProximoNumeroPedido(a.db)
}

// ProximoSKU sugere o próximo código sequencial para um novo produto.
func (a *App) ProximoSKU() (string, error) {
	return a.produtos.ProximoSKU()
}

// --- Pedidos ---

func (a *App) ListarPedidos() ([]models.PedidoDetalhado, error) {
	return a.pedidos.Listar()
}

// CriarPedido insere o pedido (cabeçalho + carrinho de itens); com
// lancarNoCaixa=true também registra o lucro líquido no caixa.
func (a *App) CriarPedido(p models.PedidoInput, lancarNoCaixa bool) (models.PedidoDetalhado, error) {
	return a.pedidos.Criar(p, lancarNoCaixa)
}

func (a *App) AtualizarPedido(p models.PedidoInput) error {
	return a.pedidos.Atualizar(p)
}

func (a *App) ExcluirPedido(id int64) error {
	return a.pedidos.Excluir(id)
}

// DetectarPedidosDuplicados agrupa pedidos do mesmo cliente com o mesmo
// número — comum em dados migrados da versão anterior, que só aceitava um
// produto por pedido.
func (a *App) DetectarPedidosDuplicados() ([]models.GrupoPedidosDuplicados, error) {
	return a.pedidos.DetectarDuplicados()
}

// MesclarPedidos combina vários pedidos duplicados em um só, com o
// cabeçalho revisado pelo usuário na tela de fusão.
func (a *App) MesclarPedidos(idsOrigem []int64, cabecalho models.PedidoInput, lancarNoCaixa bool) (models.PedidoDetalhado, error) {
	return a.pedidos.MesclarPedidos(idsOrigem, cabecalho, lancarNoCaixa)
}

// --- Orçamentos ---

func (a *App) ListarOrcamentos() ([]models.OrcamentoDetalhado, error) {
	return a.orcamentos.Listar()
}

func (a *App) CriarOrcamento(o models.Orcamento) (models.Orcamento, error) {
	return a.orcamentos.Criar(o)
}

func (a *App) AtualizarOrcamento(o models.Orcamento) error {
	return a.orcamentos.Atualizar(o)
}

func (a *App) ExcluirOrcamento(id int64) error {
	return a.orcamentos.Excluir(id)
}

func (a *App) TransformarOrcamentoEmPedido(orcamentoID int64, p models.PedidoInput, lancarNoCaixa bool) (models.PedidoDetalhado, error) {
	return a.orcamentos.TransformarEmPedido(orcamentoID, p, lancarNoCaixa)
}

// --- Caixa ---

func (a *App) ListarMovimentosCaixa() ([]models.MovimentoCaixa, error) {
	return a.caixa.Listar()
}

func (a *App) CriarMovimentoCaixa(m models.MovimentoCaixa) (models.MovimentoCaixa, error) {
	return a.caixa.Criar(m)
}

func (a *App) ExcluirMovimentoCaixa(id int64) error {
	return a.caixa.Excluir(id)
}

func (a *App) SaldoCaixa() (float64, error) {
	return a.caixa.Saldo()
}

// --- Dashboard ---

func (a *App) ResumoMensal(ano, mes int) (models.ResumoMensal, error) {
	return a.resumo.Mensal(ano, mes)
}

// --- Utilidades ---

// BuscarCEP consulta o endereço no ViaCEP (serviço gratuito; requer internet).
func (a *App) BuscarCEP(valor string) (cep.Resultado, error) {
	return cep.Buscar(valor)
}

// VerificarConexao informa se a máquina tem acesso à internet agora —
// usado só para exibir um indicador na interface (o app é 100% offline).
func (a *App) VerificarConexao() bool {
	return conectividade.Online()
}

// VerificarBanco confirma que a conexão com o banco de dados está viva.
func (a *App) VerificarBanco() bool {
	if a.db == nil {
		return false
	}
	return a.db.Ping() == nil
}

// VersaoAtual retorna a versão instalada deste build.
func (a *App) VersaoAtual() string {
	return version.Current
}

// VerificarAtualizacao consulta o GitHub Releases do projeto e informa se
// há uma versão mais nova disponível (requer internet).
func (a *App) VerificarAtualizacao() (atualizacao.Info, error) {
	return atualizacao.Verificar(version.Current)
}

// BaixarAtualizacao baixa e prepara a atualização informada (requer
// internet), deixando o executável pronto para aplicar.
func (a *App) BaixarAtualizacao(info atualizacao.Info) (string, error) {
	return atualizacao.Baixar(info)
}

// AtualizacaoBaixada informa se já existe uma atualização baixada e
// pronta para aplicar (sem precisar baixar de novo).
func (a *App) AtualizacaoBaixada() string {
	return atualizacao.ExeStaged()
}

// AbrirPastaAtualizacoes abre no Explorer a pasta onde a atualização
// baixada fica.
func (a *App) AbrirPastaAtualizacoes() error {
	return atualizacao.AbrirPastaUpdates()
}

// AplicarAtualizacao troca o executável em segundo plano e fecha o app —
// o script auxiliar reabre a nova versão sozinho assim que a troca
// terminar.
func (a *App) AplicarAtualizacao() error {
	if err := atualizacao.Aplicar(); err != nil {
		return err
	}
	wailsruntime.Quit(a.ctx)
	return nil
}
