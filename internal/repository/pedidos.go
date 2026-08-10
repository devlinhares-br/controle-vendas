package repository

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"controle-vendas/internal/models"
)

type PedidoRepo struct {
	DB *sql.DB
}

func (r *PedidoRepo) Listar() ([]models.PedidoDetalhado, error) {
	return r.listar("")
}

// Buscar retorna um único pedido com itens e totais já calculados —
// usado para devolver o estado atualizado logo após criar/atualizar.
func (r *PedidoRepo) Buscar(id int64) (models.PedidoDetalhado, error) {
	lista, err := r.listar("WHERE p.id = ?", id)
	if err != nil {
		return models.PedidoDetalhado{}, err
	}
	if len(lista) == 0 {
		return models.PedidoDetalhado{}, fmt.Errorf("pedido #%d não encontrado", id)
	}
	return lista[0], nil
}

func (r *PedidoRepo) listar(filtro string, args ...interface{}) ([]models.PedidoDetalhado, error) {
	query := `
		SELECT p.id, p.cliente_id, c.nome, p.num_pedido_cliente, p.rastreio_cliente,
		       p.data_pedido, p.status, p.frete_cliente, p.desconto, p.desconto_percentual,
		       p.descricao, EXISTS (SELECT 1 FROM caixa cx WHERE cx.pedido_id = p.id)
		FROM pedidos p
		JOIN clientes c ON c.id = p.cliente_id
		` + filtro + `
		ORDER BY p.data_pedido DESC, p.id DESC`

	rows, err := r.DB.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	lista := []models.PedidoDetalhado{}
	indice := map[int64]int{}
	for rows.Next() {
		var p models.PedidoDetalhado
		if err := rows.Scan(&p.ID, &p.ClienteID, &p.ClienteNome, &p.NumPedidoCliente,
			&p.RastreioCliente, &p.DataPedido, &p.Status, &p.FreteCliente,
			&p.Desconto, &p.DescontoPercentual, &p.Descricao, &p.NoCaixa); err != nil {
			return nil, err
		}
		p.Itens = []models.ItemPedidoDetalhado{}
		indice[p.ID] = len(lista)
		lista = append(lista, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(lista) == 0 {
		return lista, nil
	}

	if err := carregarItens(r.DB, lista, indice); err != nil {
		return nil, err
	}
	for i := range lista {
		lista[i].Subtotal, lista[i].CustoTotal, lista[i].ValorDesconto, lista[i].ValorTotal, lista[i].Lucro =
			totalizarDetalhado(lista[i].Itens, lista[i].FreteCliente, lista[i].Desconto, lista[i].DescontoPercentual)
	}
	return lista, nil
}

// carregarItens busca em uma única consulta os itens de todos os pedidos
// de `lista` e os distribui de volta, evitando N+1 queries.
func carregarItens(db *sql.DB, lista []models.PedidoDetalhado, indice map[int64]int) error {
	ids := make([]interface{}, len(lista))
	marcadores := make([]string, len(lista))
	for i, p := range lista {
		ids[i] = p.ID
		marcadores[i] = "?"
	}

	query := `
		SELECT i.id, i.pedido_id, i.produto_id, i.fornecedor_id,
		       i.num_pedido_fornecedor, i.rastreio_fornecedor, i.quantidade,
		       i.valor_unitario, i.custo_unitario, i.frete_fornecedor, i.observacao,
		       pr.nome, pr.sku_codigo, COALESCE(f.nome, '')
		FROM pedido_itens i
		JOIN produtos pr ON pr.id = i.produto_id
		LEFT JOIN fornecedores f ON f.id = i.fornecedor_id
		WHERE i.pedido_id IN (` + strings.Join(marcadores, ",") + `)
		ORDER BY i.id`

	rows, err := db.Query(query, ids...)
	if err != nil {
		return err
	}
	defer rows.Close()

	for rows.Next() {
		var it models.ItemPedidoDetalhado
		var pedidoID int64
		var fornecedorID sql.NullInt64
		if err := rows.Scan(&it.ID, &pedidoID, &it.ProdutoID, &fornecedorID,
			&it.NumPedidoFornecedor, &it.RastreioFornecedor, &it.Quantidade,
			&it.ValorUnitario, &it.CustoUnitario, &it.FreteFornecedor, &it.Observacao,
			&it.ProdutoNome, &it.SKUCodigo, &it.FornecedorNome); err != nil {
			return err
		}
		if fornecedorID.Valid {
			it.FornecedorID = &fornecedorID.Int64
		}
		if idx, ok := indice[pedidoID]; ok {
			lista[idx].Itens = append(lista[idx].Itens, it)
		}
	}
	return rows.Err()
}

// Criar insere o pedido (cabeçalho + itens) e, se lancarNoCaixa for true,
// registra na mesma transação o lucro líquido no caixa, vinculado via
// pedido_id. Retorna o pedido recém-criado já com totais calculados.
func (r *PedidoRepo) Criar(input models.PedidoInput, lancarNoCaixa bool) (models.PedidoDetalhado, error) {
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
			data_pedido, status, frete_cliente, desconto, desconto_percentual, descricao)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		input.ClienteID, input.NumPedidoCliente, input.RastreioCliente,
		input.DataPedido, input.Status, input.FreteCliente, input.Desconto, input.DescontoPercentual,
		input.Descricao,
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
	if err := tx.Commit(); err != nil {
		return models.PedidoDetalhado{}, err
	}
	return r.Buscar(pedidoID)
}

// Atualizar substitui o cabeçalho e recria as linhas do carrinho — mais
// simples e seguro do que reconciliar item a item, e o número de itens por
// pedido é sempre pequeno o bastante para isso não pesar. Se o pedido já
// tiver um movimento de caixa vinculado, ele é recalculado e sincronizado.
func (r *PedidoRepo) Atualizar(input models.PedidoInput) error {
	if err := validarPedidoInput(input); err != nil {
		return err
	}
	normalizarStatusInput(&input)

	// Só reexecuta a checagem de duplicidade quando o número está de fato
	// mudando. Como o app já estava em uso antes dessa validação existir,
	// pode haver pedidos antigos com números repetidos entre si — sem essa
	// checagem, o usuário ficaria impedido de editar (ex.: só trocar o
	// status) um pedido legado só porque outro pedido, também legado,
	// compartilha o mesmo número. Mudar deliberadamente para um número que
	// colide com outro pedido continua bloqueado normalmente.
	numeroMudou, err := numeroDoPedidoMudou(r.DB, input.ID, input.NumPedidoCliente)
	if err != nil {
		return err
	}
	if numeroMudou {
		duplicado, err := numeroPedidoDuplicado(r.DB, input.NumPedidoCliente, input.ID)
		if err != nil {
			return err
		}
		if duplicado {
			return erroNumeroDuplicado(input.NumPedidoCliente)
		}
	}

	tx, err := r.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	_, err = tx.Exec(`
		UPDATE pedidos SET cliente_id = ?, num_pedido_cliente = ?, rastreio_cliente = ?,
			data_pedido = ?, status = ?, frete_cliente = ?, desconto = ?, desconto_percentual = ?,
			descricao = ?
		WHERE id = ?`,
		input.ClienteID, input.NumPedidoCliente, input.RastreioCliente,
		input.DataPedido, input.Status, input.FreteCliente, input.Desconto, input.DescontoPercentual,
		input.Descricao, input.ID,
	)
	if err != nil {
		return err
	}

	if _, err := tx.Exec(`DELETE FROM pedido_itens WHERE pedido_id = ?`, input.ID); err != nil {
		return err
	}
	if err := inserirItens(tx, input.ID, input.Itens); err != nil {
		return err
	}

	var temMovimento bool
	if err := tx.QueryRow(`SELECT EXISTS (SELECT 1 FROM caixa WHERE pedido_id = ?)`, input.ID).Scan(&temMovimento); err != nil {
		return err
	}
	if temMovimento {
		if err := upsertMovimentoDoPedido(tx, input.ID, input); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// Excluir remove o pedido, seus itens e o movimento de caixa gerado por
// ele — órfãos ali seriam contados como saída/entrada avulsa no resumo.
func (r *PedidoRepo) Excluir(id int64) error {
	tx, err := r.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.Exec(`DELETE FROM caixa WHERE pedido_id = ?`, id); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM pedido_itens WHERE pedido_id = ?`, id); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM pedidos WHERE id = ?`, id); err != nil {
		return err
	}
	return tx.Commit()
}

// DetectarDuplicados agrupa pedidos que compartilham cliente e número —
// sintoma de dados da versão anterior, que só aceitava um produto por
// pedido (um pedido do Shopee com vários produtos virava várias linhas
// repetindo o mesmo número). Cada grupo vem com os pedidos completos
// (itens e totais incluídos) para o frontend montar uma tela de revisão.
func (r *PedidoRepo) DetectarDuplicados() ([]models.GrupoPedidosDuplicados, error) {
	rows, err := r.DB.Query(`
		SELECT cliente_id, num_pedido_cliente
		FROM pedidos
		WHERE TRIM(num_pedido_cliente) <> ''
		GROUP BY cliente_id, num_pedido_cliente
		HAVING COUNT(*) > 1
		ORDER BY num_pedido_cliente`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	type chave struct {
		clienteID int64
		numero    string
	}
	chaves := []chave{}
	for rows.Next() {
		var c chave
		if err := rows.Scan(&c.clienteID, &c.numero); err != nil {
			return nil, err
		}
		chaves = append(chaves, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	grupos := []models.GrupoPedidosDuplicados{}
	for _, c := range chaves {
		pedidosDoGrupo, err := r.listar(`WHERE p.cliente_id = ? AND p.num_pedido_cliente = ?`, c.clienteID, c.numero)
		if err != nil {
			return nil, err
		}
		grupos = append(grupos, models.GrupoPedidosDuplicados{
			NumPedidoCliente: c.numero,
			Pedidos:          pedidosDoGrupo,
		})
	}
	return grupos, nil
}

// MesclarPedidos combina vários pedidos do mesmo cliente em um só,
// reunindo os itens de todos eles no pedido mais antigo (menor ID) e
// excluindo os demais. O cabeçalho final (frete, desconto, data, status,
// rastreio) vem do que o usuário revisou e confirmou na tela de fusão —
// nunca é somado ou adivinhado automaticamente a partir dos duplicados.
// Se lancarNoCaixa, os lançamentos de caixa de cada linha antiga são
// substituídos por um único lançamento consolidado.
func (r *PedidoRepo) MesclarPedidos(idsOrigem []int64, cabecalho models.PedidoInput, lancarNoCaixa bool) (models.PedidoDetalhado, error) {
	if len(idsOrigem) < 2 {
		return models.PedidoDetalhado{}, errors.New("selecione ao menos dois pedidos para mesclar")
	}
	if cabecalho.ClienteID == 0 {
		return models.PedidoDetalhado{}, errors.New("selecione o cliente do pedido mesclado")
	}
	if strings.TrimSpace(cabecalho.DataPedido) == "" {
		return models.PedidoDetalhado{}, errors.New("informe a data do pedido mesclado")
	}
	normalizarStatusInput(&cabecalho)

	tx, err := r.DB.Begin()
	if err != nil {
		return models.PedidoDetalhado{}, err
	}
	defer tx.Rollback()

	marcadores := make([]string, len(idsOrigem))
	args := make([]interface{}, len(idsOrigem))
	for i, id := range idsOrigem {
		marcadores[i] = "?"
		args[i] = id
	}

	// Proteção extra: só mescla se todos os IDs recebidos realmente
	// pertencerem ao mesmo cliente — não confia apenas no agrupamento que
	// o frontend usou para montar a tela.
	var clientesDistintos int
	err = tx.QueryRow(
		`SELECT COUNT(DISTINCT cliente_id) FROM pedidos WHERE id IN (`+strings.Join(marcadores, ",")+`)`,
		args...,
	).Scan(&clientesDistintos)
	if err != nil {
		return models.PedidoDetalhado{}, err
	}
	if clientesDistintos != 1 {
		return models.PedidoDetalhado{}, errors.New("os pedidos selecionados não pertencem ao mesmo cliente")
	}

	pedidoPrincipal := idsOrigem[0]
	for _, id := range idsOrigem {
		if id < pedidoPrincipal {
			pedidoPrincipal = id
		}
	}

	for _, id := range idsOrigem {
		if id == pedidoPrincipal {
			continue
		}
		if _, err := tx.Exec(`UPDATE pedido_itens SET pedido_id = ? WHERE pedido_id = ?`, pedidoPrincipal, id); err != nil {
			return models.PedidoDetalhado{}, err
		}
		if _, err := tx.Exec(`DELETE FROM caixa WHERE pedido_id = ?`, id); err != nil {
			return models.PedidoDetalhado{}, err
		}
		if _, err := tx.Exec(`DELETE FROM pedidos WHERE id = ?`, id); err != nil {
			return models.PedidoDetalhado{}, err
		}
	}

	_, err = tx.Exec(`
		UPDATE pedidos SET cliente_id = ?, num_pedido_cliente = ?, rastreio_cliente = ?,
			data_pedido = ?, status = ?, frete_cliente = ?, desconto = ?, desconto_percentual = ?,
			descricao = ?
		WHERE id = ?`,
		cabecalho.ClienteID, cabecalho.NumPedidoCliente, cabecalho.RastreioCliente,
		cabecalho.DataPedido, cabecalho.Status, cabecalho.FreteCliente, cabecalho.Desconto, cabecalho.DescontoPercentual,
		cabecalho.Descricao, pedidoPrincipal,
	)
	if err != nil {
		return models.PedidoDetalhado{}, err
	}

	if lancarNoCaixa {
		itensConsolidados, err := buscarItensInput(tx, pedidoPrincipal)
		if err != nil {
			return models.PedidoDetalhado{}, err
		}
		cabecalho.Itens = itensConsolidados
		if err := upsertMovimentoDoPedido(tx, pedidoPrincipal, cabecalho); err != nil {
			return models.PedidoDetalhado{}, err
		}
	} else if _, err := tx.Exec(`DELETE FROM caixa WHERE pedido_id = ?`, pedidoPrincipal); err != nil {
		return models.PedidoDetalhado{}, err
	}

	if err := tx.Commit(); err != nil {
		return models.PedidoDetalhado{}, err
	}
	return r.Buscar(pedidoPrincipal)
}

// buscarItensInput lê de volta os itens já consolidados no pedido
// principal, para calcular o lucro do lançamento de caixa.
func buscarItensInput(tx *sql.Tx, pedidoID int64) ([]models.ItemPedidoInput, error) {
	rows, err := tx.Query(`
		SELECT id, produto_id, fornecedor_id, num_pedido_fornecedor, rastreio_fornecedor,
		       quantidade, valor_unitario, custo_unitario, frete_fornecedor, observacao
		FROM pedido_itens WHERE pedido_id = ?`, pedidoID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	itens := []models.ItemPedidoInput{}
	for rows.Next() {
		var it models.ItemPedidoInput
		var fornecedorID sql.NullInt64
		if err := rows.Scan(&it.ID, &it.ProdutoID, &fornecedorID, &it.NumPedidoFornecedor,
			&it.RastreioFornecedor, &it.Quantidade, &it.ValorUnitario, &it.CustoUnitario,
			&it.FreteFornecedor, &it.Observacao); err != nil {
			return nil, err
		}
		if fornecedorID.Valid {
			it.FornecedorID = &fornecedorID.Int64
		}
		itens = append(itens, it)
	}
	return itens, rows.Err()
}

func inserirItens(tx *sql.Tx, pedidoID int64, itens []models.ItemPedidoInput) error {
	for _, it := range itens {
		if _, err := tx.Exec(`
			INSERT INTO pedido_itens (pedido_id, produto_id, fornecedor_id,
				num_pedido_fornecedor, rastreio_fornecedor, quantidade,
				valor_unitario, custo_unitario, frete_fornecedor, observacao)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			pedidoID, it.ProdutoID, nullInt64(it.FornecedorID),
			it.NumPedidoFornecedor, it.RastreioFornecedor, it.Quantidade,
			it.ValorUnitario, it.CustoUnitario, it.FreteFornecedor, it.Observacao,
		); err != nil {
			return err
		}
	}
	return nil
}

// numeroPedidoDuplicado checa se já existe outro pedido com o mesmo número
// do cliente. Números em branco não entram na checagem (vários pedidos
// podem ficar temporariamente sem número preenchido).
func numeroPedidoDuplicado(db *sql.DB, numero string, excluirID int64) (bool, error) {
	numero = strings.TrimSpace(numero)
	if numero == "" {
		return false, nil
	}
	var existe bool
	err := db.QueryRow(
		`SELECT EXISTS (SELECT 1 FROM pedidos WHERE num_pedido_cliente = ? AND id <> ?)`,
		numero, excluirID,
	).Scan(&existe)
	return existe, err
}

// numeroDoPedidoMudou compara o número que está sendo salvo com o que já
// está gravado para esse pedido. Um pedido novo (ID = 0, ou não encontrado)
// sempre conta como "mudou" — não há estado anterior para comparar.
func numeroDoPedidoMudou(db *sql.DB, pedidoID int64, novoNumero string) (bool, error) {
	var numeroAtual string
	err := db.QueryRow(`SELECT num_pedido_cliente FROM pedidos WHERE id = ?`, pedidoID).Scan(&numeroAtual)
	if errors.Is(err, sql.ErrNoRows) {
		return true, nil
	}
	if err != nil {
		return false, err
	}
	return strings.TrimSpace(numeroAtual) != strings.TrimSpace(novoNumero), nil
}

func erroNumeroDuplicado(numero string) error {
	return fmt.Errorf("já existe um pedido com o número %q — confira se ele não foi lançado antes", strings.TrimSpace(numero))
}

func normalizarStatusInput(input *models.PedidoInput) {
	if strings.TrimSpace(input.Status) == "" {
		input.Status = "pendente"
	}
}

func validarPedidoInput(input models.PedidoInput) error {
	if input.ClienteID == 0 {
		return errors.New("selecione o cliente do pedido")
	}
	if strings.TrimSpace(input.DataPedido) == "" {
		return errors.New("informe a data do pedido")
	}
	if len(input.Itens) == 0 {
		return errors.New("adicione ao menos um produto ao pedido")
	}
	for i, it := range input.Itens {
		if it.ProdutoID == 0 {
			return fmt.Errorf("selecione o produto do item %d do carrinho", i+1)
		}
		if it.Quantidade <= 0 {
			return fmt.Errorf("a quantidade do item %d deve ser maior que zero", i+1)
		}
	}
	if input.DescontoPercentual && (input.Desconto < 0 || input.Desconto > 100) {
		return errors.New("o desconto percentual deve estar entre 0 e 100")
	}
	if !input.DescontoPercentual && input.Desconto < 0 {
		return errors.New("o desconto não pode ser negativo")
	}
	return nil
}

// itemValores é a projeção mínima usada para somar totais, comum tanto aos
// itens vindos do formulário (ItemPedidoInput) quanto aos já carregados do
// banco com nomes anexados (ItemPedidoDetalhado).
type itemValores struct {
	Quantidade      int64
	ValorUnitario   float64
	CustoUnitario   float64
	FreteFornecedor float64
}

// totalizar calcula os totais de um pedido a partir dos seus itens:
//
//	Subtotal      = Σ (valor_unitario × quantidade)
//	CustoTotal    = Σ (custo_unitario × quantidade + frete_fornecedor)
//	ValorDesconto = desconto em R$ (convertido a partir do % quando aplicável,
//	                nunca maior que o subtotal)
//	ValorTotal    = Subtotal + FreteCliente - ValorDesconto
//	Lucro         = ValorTotal - CustoTotal
func totalizar(itens []itemValores, freteCliente, desconto float64, descontoPercentual bool) (subtotal, custoTotal, valorDesconto, valorTotal, lucro float64) {
	for _, it := range itens {
		subtotal += it.ValorUnitario * float64(it.Quantidade)
		custoTotal += it.CustoUnitario*float64(it.Quantidade) + it.FreteFornecedor
	}
	if descontoPercentual {
		valorDesconto = subtotal * (desconto / 100)
	} else {
		valorDesconto = desconto
	}
	if valorDesconto < 0 {
		valorDesconto = 0
	}
	if valorDesconto > subtotal {
		valorDesconto = subtotal
	}
	valorTotal = subtotal + freteCliente - valorDesconto
	lucro = valorTotal - custoTotal
	return
}

func totalizarInput(itens []models.ItemPedidoInput, freteCliente, desconto float64, descontoPercentual bool) (float64, float64, float64, float64, float64) {
	convertidos := make([]itemValores, len(itens))
	for i, it := range itens {
		convertidos[i] = itemValores{it.Quantidade, it.ValorUnitario, it.CustoUnitario, it.FreteFornecedor}
	}
	return totalizar(convertidos, freteCliente, desconto, descontoPercentual)
}

func totalizarDetalhado(itens []models.ItemPedidoDetalhado, freteCliente, desconto float64, descontoPercentual bool) (float64, float64, float64, float64, float64) {
	convertidos := make([]itemValores, len(itens))
	for i, it := range itens {
		convertidos[i] = itemValores{it.Quantidade, it.ValorUnitario, it.CustoUnitario, it.FreteFornecedor}
	}
	return totalizar(convertidos, freteCliente, desconto, descontoPercentual)
}

// upsertMovimentoDoPedido registra no caixa o lucro líquido do pedido
// (entrada se positivo, saída se negativo), substituindo qualquer
// lançamento anterior vinculado a ele.
func upsertMovimentoDoPedido(tx *sql.Tx, pedidoID int64, input models.PedidoInput) error {
	_, _, _, _, lucro := totalizarInput(input.Itens, input.FreteCliente, input.Desconto, input.DescontoPercentual)

	tipo := models.TipoEntrada
	valor := lucro
	if valor < 0 {
		tipo = models.TipoSaida
		valor = -valor
	}
	descricao := fmt.Sprintf("Pedido #%d", pedidoID)
	if numero := strings.TrimSpace(input.NumPedidoCliente); numero != "" {
		descricao = fmt.Sprintf("Pedido #%d (nº %s)", pedidoID, numero)
	}

	if _, err := tx.Exec(`DELETE FROM caixa WHERE pedido_id = ?`, pedidoID); err != nil {
		return err
	}
	_, err := tx.Exec(
		`INSERT INTO caixa (tipo, data, descricao, valor, pedido_id) VALUES (?, ?, ?, ?, ?)`,
		tipo, input.DataPedido, descricao, valor, pedidoID,
	)
	return err
}
