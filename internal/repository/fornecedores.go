package repository

import (
	"database/sql"
	"errors"
	"strings"

	"controle-vendas/internal/models"
)

type FornecedorRepo struct {
	DB *sql.DB
}

func (r *FornecedorRepo) Listar() ([]models.Fornecedor, error) {
	rows, err := r.DB.Query(`
		SELECT id, nome, telefone, link_loja, detalhes,
		       cep, rua, numero, complemento, bairro, cidade, uf, ativo
		FROM fornecedores ORDER BY ativo DESC, nome COLLATE NOCASE ASC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	// Importante: slice inicializado (não nil) para o Wails serializar como
	// [] em vez de null quando não houver registros.
	lista := []models.Fornecedor{}
	for rows.Next() {
		var f models.Fornecedor
		if err := rows.Scan(
			&f.ID, &f.Nome, &f.Telefone, &f.LinkLoja, &f.Detalhes,
			&f.CEP, &f.Rua, &f.Numero, &f.Complemento, &f.Bairro, &f.Cidade, &f.UF,
			&f.Ativo,
		); err != nil {
			return nil, err
		}
		lista = append(lista, f)
	}
	return lista, rows.Err()
}

func (r *FornecedorRepo) Criar(f models.Fornecedor) (models.Fornecedor, error) {
	if strings.TrimSpace(f.Nome) == "" {
		return f, errors.New("o nome do fornecedor é obrigatório")
	}
	res, err := r.DB.Exec(
		`INSERT INTO fornecedores (nome, telefone, link_loja, detalhes, cep, rua, numero, complemento, bairro, cidade, uf)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		f.Nome, f.Telefone, f.LinkLoja, f.Detalhes,
		f.CEP, f.Rua, f.Numero, f.Complemento, f.Bairro, f.Cidade, f.UF,
	)
	if err != nil {
		return f, err
	}
	f.ID, err = res.LastInsertId()
	f.Ativo = true // coluna tem DEFAULT 1; reflete no retorno
	return f, err
}

// DefinirAtivo ativa/desativa um fornecedor sem apagar o histórico.
// O campo ativo não entra no UPDATE de Atualizar de propósito, para a
// edição do cadastro nunca reativar/desativar sem querer.
func (r *FornecedorRepo) DefinirAtivo(id int64, ativo bool) error {
	_, err := r.DB.Exec(`UPDATE fornecedores SET ativo = ? WHERE id = ?`, ativo, id)
	return err
}

func (r *FornecedorRepo) Atualizar(f models.Fornecedor) error {
	_, err := r.DB.Exec(`
		UPDATE fornecedores
		SET nome = ?, telefone = ?, link_loja = ?, detalhes = ?,
		    cep = ?, rua = ?, numero = ?, complemento = ?, bairro = ?, cidade = ?, uf = ?
		WHERE id = ?`,
		f.Nome, f.Telefone, f.LinkLoja, f.Detalhes,
		f.CEP, f.Rua, f.Numero, f.Complemento, f.Bairro, f.Cidade, f.UF,
		f.ID,
	)
	return err
}

func (r *FornecedorRepo) Excluir(id int64) error {
	_, err := r.DB.Exec(`DELETE FROM fornecedores WHERE id = ?`, id)
	if err != nil && strings.Contains(err.Error(), "FOREIGN KEY") {
		return errors.New("não é possível excluir: este fornecedor está vinculado a pedidos ou orçamentos")
	}
	return err
}
