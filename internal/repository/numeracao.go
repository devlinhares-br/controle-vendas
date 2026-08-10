package repository

import (
	"database/sql"
	"strconv"
	"strings"
)

// ProximoNumeroPedido sugere o próximo "Nº pedido cliente" para um Pedido
// ou Orçamento novo — as duas telas compartilham a mesma numeração.
//
// O campo é texto livre (às vezes o código alfanumérico do Shopee, às
// vezes um número que o próprio usuário atribui), então não existe um
// contador único e confiável de onde partir. Em vez de manter uma tabela
// de contador à parte — que dessincronizaria assim que alguém digitasse
// um número manual fora da sequência — a sugestão é calculada na hora:
// olha o maior valor PURAMENTE NUMÉRICO já usado em num_pedido_cliente,
// somando pedidos e orçamentos, e sugere esse valor + 1. Entradas
// alfanuméricas (códigos do Shopee etc.) são ignoradas no cálculo. Isso
// sempre reflete o estado real do banco — se o usuário digitar um número
// manual grande em qualquer um dos dois, a próxima sugestão já considera.
//
// O resultado é só um ponto de partida: o campo continua editável e pode
// ser sobrescrito livremente (ex.: colar o número real do Shopee).
func ProximoNumeroPedido(db *sql.DB) (string, error) {
	rows, err := db.Query(`
		SELECT num_pedido_cliente FROM pedidos WHERE TRIM(num_pedido_cliente) <> ''
		UNION ALL
		SELECT num_pedido_cliente FROM orcamentos WHERE TRIM(num_pedido_cliente) <> ''`)
	if err != nil {
		return "", err
	}
	defer rows.Close()

	var maior int64
	for rows.Next() {
		var numero string
		if err := rows.Scan(&numero); err != nil {
			return "", err
		}
		valor, err := strconv.ParseInt(strings.TrimSpace(numero), 10, 64)
		if err != nil {
			continue // alfanumérico (ex.: código do Shopee) — não entra no cálculo
		}
		if valor > maior {
			maior = valor
		}
	}
	if err := rows.Err(); err != nil {
		return "", err
	}
	return strconv.FormatInt(maior+1, 10), nil
}
