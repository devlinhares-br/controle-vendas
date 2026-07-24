package repository

import (
	"database/sql"
	"errors"
	"strconv"
	"strings"

	"controle-vendas/internal/models"
)

type ProdutoRepo struct {
	DB *sql.DB
}

func (r *ProdutoRepo) Listar() ([]models.ProdutoDetalhado, error) {
	rows, err := r.DB.Query(`
		SELECT p.id, p.sku_codigo, p.nome, p.descricao, p.fornecedor_padrao_id,
		       p.custo_padrao, p.preco_venda_padrao, COALESCE(f.nome, '')
		FROM produtos p
		LEFT JOIN fornecedores f ON f.id = p.fornecedor_padrao_id
		ORDER BY p.nome COLLATE NOCASE`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	lista := []models.ProdutoDetalhado{}
	for rows.Next() {
		var p models.ProdutoDetalhado
		var fornecedorID sql.NullInt64
		if err := rows.Scan(&p.ID, &p.SKUCodigo, &p.Nome, &p.Descricao, &fornecedorID,
			&p.CustoPadrao, &p.PrecoVendaPadrao, &p.FornecedorNome); err != nil {
			return nil, err
		}
		if fornecedorID.Valid {
			p.FornecedorPadraoID = &fornecedorID.Int64
		}
		lista = append(lista, p)
	}
	return lista, rows.Err()
}

func (r *ProdutoRepo) Criar(p models.Produto) (models.Produto, error) {
	if strings.TrimSpace(p.Nome) == "" {
		return p, errors.New("o nome do produto é obrigatório")
	}
	res, err := r.DB.Exec(
		`INSERT INTO produtos (sku_codigo, nome, descricao, fornecedor_padrao_id, custo_padrao, preco_venda_padrao)
		 VALUES (?, ?, ?, ?, ?, ?)`,
		p.SKUCodigo, p.Nome, p.Descricao, nullInt64(p.FornecedorPadraoID), p.CustoPadrao, p.PrecoVendaPadrao,
	)
	if err != nil {
		return p, err
	}
	p.ID, err = res.LastInsertId()
	return p, err
}

func (r *ProdutoRepo) Atualizar(p models.Produto) error {
	_, err := r.DB.Exec(
		`UPDATE produtos SET sku_codigo = ?, nome = ?, descricao = ?, fornecedor_padrao_id = ?,
		 custo_padrao = ?, preco_venda_padrao = ? WHERE id = ?`,
		p.SKUCodigo, p.Nome, p.Descricao, nullInt64(p.FornecedorPadraoID), p.CustoPadrao, p.PrecoVendaPadrao, p.ID,
	)
	return err
}

func (r *ProdutoRepo) Excluir(id int64) error {
	_, err := r.DB.Exec(`DELETE FROM produtos WHERE id = ?`, id)
	if err != nil && strings.Contains(err.Error(), "FOREIGN KEY") {
		return errors.New("não é possível excluir: este produto está vinculado a pedidos ou orçamentos")
	}
	return err
}

// ProximoSKU sugere o próximo código sequencial: o maior SKU puramente
// numérico já cadastrado + 1. SKUs alfanuméricos (ex.: "ABC-001") são
// ignorados no cálculo — não quebram a sequência, só não participam dela.
// O usuário sempre pode editar o valor sugerido antes de salvar.
func (r *ProdutoRepo) ProximoSKU() (string, error) {
	var proximo int
	err := r.DB.QueryRow(`
		SELECT COALESCE(MAX(CAST(sku_codigo AS INTEGER)), 0) + 1
		FROM produtos
		WHERE sku_codigo GLOB '[0-9]*'`,
	).Scan(&proximo)
	if err != nil {
		return "", err
	}
	return strconv.Itoa(proximo), nil
}

// nullInt64 converte *int64 para o valor aceito pelo driver (NULL quando nil ou 0).
func nullInt64(v *int64) interface{} {
	if v == nil || *v == 0 {
		return nil
	}
	return *v
}
