package repository

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"controle-vendas/internal/models"
)

type ClienteRepo struct {
	DB *sql.DB
}

func (r *ClienteRepo) Listar() ([]models.Cliente, error) {
	rows, err := r.DB.Query(`
		SELECT id, nome, cep, rua, numero, complemento, bairro, cidade, uf,
		       COALESCE(cpf, ''), telefone
		FROM clientes ORDER BY nome COLLATE NOCASE`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	lista := []models.Cliente{}
	for rows.Next() {
		var c models.Cliente
		if err := rows.Scan(&c.ID, &c.Nome, &c.CEP, &c.Rua, &c.Numero,
			&c.Complemento, &c.Bairro, &c.Cidade, &c.UF, &c.CPF, &c.Telefone); err != nil {
			return nil, err
		}
		lista = append(lista, c)
	}
	return lista, rows.Err()
}

func (r *ClienteRepo) Criar(c models.Cliente) (models.Cliente, error) {
	if strings.TrimSpace(c.Nome) == "" {
		return c, errors.New("o nome do cliente é obrigatório")
	}
	res, err := r.DB.Exec(
		`INSERT INTO clientes (nome, cep, rua, numero, complemento, bairro, cidade, uf, cpf, telefone)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		c.Nome, c.CEP, c.Rua, c.Numero, c.Complemento, c.Bairro, c.Cidade, c.UF,
		nullStr(c.CPF), c.Telefone,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return c, fmt.Errorf("já existe um cliente com o CPF %s", c.CPF)
		}
		return c, err
	}
	c.ID, err = res.LastInsertId()
	return c, err
}

func (r *ClienteRepo) Atualizar(c models.Cliente) error {
	_, err := r.DB.Exec(
		`UPDATE clientes SET nome = ?, cep = ?, rua = ?, numero = ?, complemento = ?,
		 bairro = ?, cidade = ?, uf = ?, cpf = ?, telefone = ? WHERE id = ?`,
		c.Nome, c.CEP, c.Rua, c.Numero, c.Complemento, c.Bairro, c.Cidade, c.UF,
		nullStr(c.CPF), c.Telefone, c.ID,
	)
	if err != nil && strings.Contains(err.Error(), "UNIQUE") {
		return fmt.Errorf("já existe um cliente com o CPF %s", c.CPF)
	}
	return err
}

func (r *ClienteRepo) Excluir(id int64) error {
	_, err := r.DB.Exec(`DELETE FROM clientes WHERE id = ?`, id)
	if err != nil && strings.Contains(err.Error(), "FOREIGN KEY") {
		return errors.New("não é possível excluir: este cliente possui pedidos ou orçamentos registrados")
	}
	return err
}

// nullStr converte string vazia em NULL — usado no CPF para que o UNIQUE
// não bloqueie vários clientes sem CPF informado.
func nullStr(s string) interface{} {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	return s
}
