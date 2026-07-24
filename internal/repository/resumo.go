package repository

import (
	"database/sql"
	"fmt"

	"controle-vendas/internal/models"
)

// Configuração do dízimo — altere aqui para mudar a regra de cálculo.
const (
	// DizimoPercentual é a fração aplicada sobre a base escolhida.
	DizimoPercentual = 0.10
	// DizimoSobreFaturamento: false = 10% do Lucro Real (padrão);
	// true = 10% do Faturamento Bruto.
	DizimoSobreFaturamento = false
)

type ResumoRepo struct {
	DB *sql.DB
}

// Mensal calcula o resumo financeiro de um mês:
//
//	Faturamento  = Σ dos totais dos pedidos do mês, já líquidos de desconto
//	               (subtotal dos itens + frete do cliente - desconto)
//	Custos       = Σ (custo_unitário × quantidade + frete_fornecedor) dos
//	               itens dos pedidos do mês
//	Lucro Real   = Faturamento - Custos - saídas avulsas do caixa no mês
//	               (saída avulsa = movimento sem pedido vinculado, para não
//	               descontar duas vezes pedidos lançados no caixa)
//	Dízimo       = DizimoPercentual × (Lucro Real ou Faturamento, conforme flag)
func (r *ResumoRepo) Mensal(ano, mes int) (models.ResumoMensal, error) {
	resumo := models.ResumoMensal{Ano: ano, Mes: mes}
	if mes < 1 || mes > 12 {
		return resumo, fmt.Errorf("mês inválido: %d", mes)
	}

	inicio := fmt.Sprintf("%04d-%02d-01", ano, mes)
	fim := fmt.Sprintf("%04d-%02d-01", ano, mes+1)
	if mes == 12 {
		fim = fmt.Sprintf("%04d-01-01", ano+1)
	}

	// Subquery: subtotal e custo de cada pedido, somando seus itens.
	err := r.DB.QueryRow(`
		SELECT
			COUNT(*),
			COALESCE(SUM(
				sub.faturamento_itens + p.frete_cliente
				- CASE WHEN p.desconto_percentual = 1
				       THEN MIN(sub.faturamento_itens * (p.desconto / 100.0), sub.faturamento_itens)
				       ELSE MIN(p.desconto, sub.faturamento_itens) END
			), 0),
			COALESCE(SUM(sub.custo_itens), 0)
		FROM pedidos p
		JOIN (
			SELECT pedido_id,
			       COALESCE(SUM(valor_unitario * quantidade), 0) AS faturamento_itens,
			       COALESCE(SUM(custo_unitario * quantidade + frete_fornecedor), 0) AS custo_itens
			FROM pedido_itens
			GROUP BY pedido_id
		) sub ON sub.pedido_id = p.id
		WHERE p.data_pedido >= ? AND p.data_pedido < ?`, inicio, fim,
	).Scan(&resumo.TotalPedidos, &resumo.Faturamento, &resumo.CustoFornecedor)
	if err != nil {
		return resumo, err
	}

	err = r.DB.QueryRow(`
		SELECT COALESCE(SUM(CASE WHEN tipo = 'entrada' THEN valor ELSE 0 END), 0),
		       COALESCE(SUM(CASE WHEN tipo = 'saida'   THEN valor ELSE 0 END), 0)
		FROM caixa
		WHERE pedido_id IS NULL AND data >= ? AND data < ?`, inicio, fim,
	).Scan(&resumo.EntradasAvulsas, &resumo.SaidasAvulsas)
	if err != nil {
		return resumo, err
	}

	err = r.DB.QueryRow(`
		SELECT COALESCE(SUM(CASE WHEN tipo = 'entrada' THEN valor ELSE -valor END), 0)
		FROM caixa`).Scan(&resumo.SaldoCaixa)
	if err != nil {
		return resumo, err
	}

	resumo.LucroReal = resumo.Faturamento - resumo.CustoFornecedor - resumo.SaidasAvulsas

	base := resumo.LucroReal
	if DizimoSobreFaturamento {
		base = resumo.Faturamento
	}
	if base > 0 {
		resumo.Dizimo = base * DizimoPercentual
	}
	return resumo, nil
}
