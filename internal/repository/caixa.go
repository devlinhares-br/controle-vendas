package repository

import (
	"database/sql"
	"errors"

	"controle-vendas/internal/models"
)

type CaixaRepo struct {
	DB *sql.DB
}

func (r *CaixaRepo) Listar() ([]models.MovimentoCaixa, error) {
	rows, err := r.DB.Query(
		`SELECT id, tipo, data, descricao, valor, pedido_id FROM caixa ORDER BY data DESC, id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	lista := []models.MovimentoCaixa{}
	for rows.Next() {
		var m models.MovimentoCaixa
		var pedidoID sql.NullInt64
		if err := rows.Scan(&m.ID, &m.Tipo, &m.Data, &m.Descricao, &m.Valor, &pedidoID); err != nil {
			return nil, err
		}
		if pedidoID.Valid {
			m.PedidoID = &pedidoID.Int64
		}
		lista = append(lista, m)
	}
	return lista, rows.Err()
}

func (r *CaixaRepo) Criar(m models.MovimentoCaixa) (models.MovimentoCaixa, error) {
	if m.Tipo != models.TipoEntrada && m.Tipo != models.TipoSaida {
		return m, errors.New("tipo de movimento inválido: use 'entrada' ou 'saida'")
	}
	if m.Valor <= 0 {
		return m, errors.New("o valor do movimento deve ser maior que zero")
	}
	res, err := r.DB.Exec(
		`INSERT INTO caixa (tipo, data, descricao, valor, pedido_id) VALUES (?, ?, ?, ?, ?)`,
		m.Tipo, m.Data, m.Descricao, m.Valor, nullInt64(m.PedidoID),
	)
	if err != nil {
		return m, err
	}
	m.ID, err = res.LastInsertId()
	return m, err
}

func (r *CaixaRepo) Excluir(id int64) error {
	_, err := r.DB.Exec(`DELETE FROM caixa WHERE id = ?`, id)
	return err
}

// Saldo retorna o saldo global do caixa (entradas - saídas, todas as datas).
func (r *CaixaRepo) Saldo() (float64, error) {
	var saldo float64
	err := r.DB.QueryRow(`
		SELECT COALESCE(SUM(CASE WHEN tipo = 'entrada' THEN valor ELSE -valor END), 0)
		FROM caixa`).Scan(&saldo)
	return saldo, err
}
