package cep

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"time"
)

// Resultado é o endereço retornado pela consulta de CEP.
type Resultado struct {
	CEP         string `json:"cep"`
	Rua         string `json:"rua"`
	Complemento string `json:"complemento"`
	Bairro      string `json:"bairro"`
	Cidade      string `json:"cidade"`
	UF          string `json:"uf"`
}

var naoDigitos = regexp.MustCompile(`\D`)

// Buscar consulta o serviço gratuito ViaCEP (https://viacep.com.br).
// Única funcionalidade do sistema que exige internet; o restante é offline.
func Buscar(valor string) (Resultado, error) {
	digitos := naoDigitos.ReplaceAllString(valor, "")
	if len(digitos) != 8 {
		return Resultado{}, errors.New("CEP inválido: informe os 8 dígitos")
	}

	cliente := &http.Client{Timeout: 8 * time.Second}
	resp, err := cliente.Get(fmt.Sprintf("https://viacep.com.br/ws/%s/json/", digitos))
	if err != nil {
		return Resultado{}, errors.New("não foi possível consultar o CEP — verifique sua conexão com a internet")
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return Resultado{}, fmt.Errorf("falha na consulta do CEP (HTTP %d)", resp.StatusCode)
	}

	// ViaCEP retorna {"erro": true} quando o CEP não existe.
	var corpo struct {
		CEP         string `json:"cep"`
		Logradouro  string `json:"logradouro"`
		Complemento string `json:"complemento"`
		Bairro      string `json:"bairro"`
		Localidade  string `json:"localidade"`
		UF          string `json:"uf"`
		Erro        any    `json:"erro"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&corpo); err != nil {
		return Resultado{}, fmt.Errorf("resposta inesperada do serviço de CEP: %w", err)
	}
	if corpo.Erro != nil {
		return Resultado{}, errors.New("CEP não encontrado")
	}

	return Resultado{
		CEP:         corpo.CEP,
		Rua:         corpo.Logradouro,
		Complemento: corpo.Complemento,
		Bairro:      corpo.Bairro,
		Cidade:      corpo.Localidade,
		UF:          corpo.UF,
	}, nil
}
