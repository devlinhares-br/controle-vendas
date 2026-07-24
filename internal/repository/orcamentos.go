package repository

import (
	"database/sql"
	"errors"
	"strings"

	"controle-vendas/internal/models"
)

type OrcamentoRepo struct {
	DB *sql.DB
}

func (r *OrcamentoRepo) Listar() ([]models.OrcamentoDetalhado, error) {
	rows, err := r.DB.Query(`
		SELECT o.id, o.cliente_id, o.produto_id, o.fornecedor_id,
		       o.num_pedido_cliente, o.num_pedido_fornecedor,
		       o.rastreio_cliente, o.rastreio_fornecedor,
		       o.quantidade, o.valor_venda, o.frete_cliente,
		       o.custo_fornecedor, o.frete_fornecedor, o.data_orcamento, o.observacao,
		       c.nome, pr.nome, COALESCE(f.nome, '')
		FROM orcamentos o
		JOIN clientes c      ON c.id = o.cliente_id
		JOIN produtos pr     ON pr.id = o.produto_id
		LEFT JOIN fornecedores f ON f.id = o.fornecedor_id
		ORDER BY o.data_orcamento DESC, o.id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	lista := []models.OrcamentoDetalhado{}
	for rows.Next() {
		var o models.OrcamentoDetalhado
		var fornecedorID sql.NullInt64
		if err := rows.Scan(
			&o.ID, &o.ClienteID, &o.ProdutoID, &fornecedorID,
			&o.NumPedidoCliente, &o.NumPedidoFornecedor,
			&o.RastreioCliente, &o.RastreioFornecedor,
			&o.Quantidade, &o.ValorVenda, &o.FreteCliente,
			&o.CustoFornecedor, &o.FreteFornecedor, &o.DataOrcamento, &o.Observacao,
			&o.ClienteNome, &o.ProdutoNome, &o.FornecedorNome,
		); err != nil {
			return nil, err
		}
		if fornecedorID.Valid {
			o.FornecedorID = &fornecedorID.Int64
		}
		o.Lucro = lucroOrcamento(o.Orcamento)
		lista = append(lista, o)
	}
	return lista, rows.Err()
}

func (r *OrcamentoRepo) Criar(o models.Orcamento) (models.Orcamento, error) {
	if err := validarOrcamento(o); err != nil {
		return o, err
	}

	res, err := r.DB.Exec(`
		INSERT INTO orcamentos (cliente_id, produto_id, fornecedor_id,
			num_pedido_cliente, num_pedido_fornecedor, rastreio_cliente, rastreio_fornecedor,
			quantidade, valor_venda, frete_cliente, custo_fornecedor, frete_fornecedor, data_orcamento, observacao)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		o.ClienteID, o.ProdutoID, nullInt64(o.FornecedorID),
		o.NumPedidoCliente, o.NumPedidoFornecedor, o.RastreioCliente, o.RastreioFornecedor,
		o.Quantidade, o.ValorVenda, o.FreteCliente, o.CustoFornecedor, o.FreteFornecedor, o.DataOrcamento, o.Observacao,
	)
	if err != nil {
		return o, err
	}
	if o.ID, err = res.LastInsertId(); err != nil {
		return o, err
	}
	return o, nil
}

func (r *OrcamentoRepo) Atualizar(o models.Orcamento) error {
	if err := validarOrcamento(o); err != nil {
		return err
	}

	_, err := r.DB.Exec(`
		UPDATE orcamentos SET cliente_id = ?, produto_id = ?, fornecedor_id = ?,
			num_pedido_cliente = ?, num_pedido_fornecedor = ?,
			rastreio_cliente = ?, rastreio_fornecedor = ?,
			quantidade = ?, valor_venda = ?, frete_cliente = ?,
			custo_fornecedor = ?, frete_fornecedor = ?, data_orcamento = ?, observacao = ?
		WHERE id = ?`,
		o.ClienteID, o.ProdutoID, nullInt64(o.FornecedorID),
		o.NumPedidoCliente, o.NumPedidoFornecedor,
		o.RastreioCliente, o.RastreioFornecedor,
		o.Quantidade, o.ValorVenda, o.FreteCliente,
		o.CustoFornecedor, o.FreteFornecedor, o.DataOrcamento, o.Observacao, o.ID,
	)
	return err
}

func (r *OrcamentoRepo) Excluir(id int64) error {
	_, err := r.DB.Exec(`DELETE FROM orcamentos WHERE id = ?`, id)
	return err
}

// TransformarEmPedido converte um orçamento (sempre de um único produto) num
// pedido de um item só. Recebe os dados do pedido (que podem ter sido
// editados no formulário de confirmação) e o ID do orçamento original, que
// é excluído ao final — tudo na mesma transação.
func (r *OrcamentoRepo) TransformarEmPedido(orcamentoID int64, input models.PedidoInput, lancarNoCaixa bool) (models.PedidoDetalhado, error) {
	if err := validarPedidoInput(input); err != nil {
		return models.PedidoDetalhado{}, err
	}
	normalizarStatusInput(&input)

	duplicado, err := numeroPedidoDuplicado(r.DB, input.NumPedidoCliente, 0)
	if err != nil {
		return models.PedidoDetalhado{}, err
	}
	if duplicado {
		return models.PedidoDetalhado{}, erroNumeroDuplicado(input.NumPedidoCliente)
	}

	tx, err := r.DB.Begin()
	if err != nil {
		return models.PedidoDetalhado{}, err
	}
	defer tx.Rollback()

	res, err := tx.Exec(`
		INSERT INTO pedidos (cliente_id, num_pedido_cliente, rastreio_cliente,
			data_pedido, status, frete_cliente, desconto, desconto_percentual)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		input.ClienteID, input.NumPedidoCliente, input.RastreioCliente,
		input.DataPedido, input.Status, input.FreteCliente, input.Desconto, input.DescontoPercentual,
	)
	if err != nil {
		return models.PedidoDetalhado{}, err
	}
	pedidoID, err := res.LastInsertId()
	if err != nil {
		return models.PedidoDetalhado{}, err
	}

	if err := inserirItens(tx, pedidoID, input.Itens); err != nil {
		return models.PedidoDetalhado{}, err
	}
	if lancarNoCaixa {
		if err := upsertMovimentoDoPedido(tx, pedidoID, input); err != nil {
			return models.PedidoDetalhado{}, err
		}
	}
	if _, err := tx.Exec(`DELETE FROM orcamentos WHERE id = ?`, orcamentoID); err != nil {
		return models.PedidoDetalhado{}, err
	}
	if err := tx.Commit(); err != nil {
		return models.PedidoDetalhado{}, err
	}

	pedidoRepo := PedidoRepo{DB: r.DB}
	return pedidoRepo.Buscar(pedidoID)
}

func validarOrcamento(o models.Orcamento) error {
	if o.ClienteID == 0 {
		return errors.New("selecione o cliente do orçamento")
	}
	if o.ProdutoID == 0 {
		return errors.New("selecione o produto do orçamento")
	}
	if o.Quantidade <= 0 {
		return errors.New("a quantidade deve ser maior que zero")
	}
	if strings.TrimSpace(o.DataOrcamento) == "" {
		return errors.New("informe a data do orçamento")
	}
	return nil
}

func lucroOrcamento(o models.Orcamento) float64 {
	return (o.ValorVenda + o.FreteCliente) - (o.CustoFornecedor + o.FreteFornecedor)
}
