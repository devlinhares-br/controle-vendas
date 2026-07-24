// Package atualizacao verifica se há uma versão mais nova do app publicada
// como Release no GitHub.
package atualizacao

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// TODO: troque pelo dono/nome reais assim que o repositório existir no
// GitHub (ex.: "joaosilva/controle-vendas"). Enquanto for o placeholder
// abaixo, a consulta sempre volta "nenhuma release encontrada" — o app
// não quebra, só não encontra nada para comparar.
const (
	repoOwner = "seu-usuario"
	repoName  = "controle-vendas"
)

// Info é o resultado da verificação, pronto para exibição.
type Info struct {
	VersaoAtual      string `json:"versao_atual"`
	VersaoDisponivel string `json:"versao_disponivel"`
	TemAtualizacao   bool   `json:"tem_atualizacao"`
	URLDownload      string `json:"url_download"`
	Notas            string `json:"notas"`
}

// Verificar consulta a API pública do GitHub Releases (sem necessidade de
// autenticação — 60 requisições/hora por IP, mais que suficiente para uma
// checagem ocasional) e compara com a versão embutida neste build.
func Verificar(versaoAtual string) (Info, error) {
	info := Info{VersaoAtual: versaoAtual}

	url := fmt.Sprintf("https://api.github.com/repos/%s/%s/releases/latest", repoOwner, repoName)
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return info, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")

	cliente := &http.Client{Timeout: 6 * time.Second}
	resp, err := cliente.Do(req)
	if err != nil {
		return info, fmt.Errorf("não foi possível verificar atualizações — confira sua conexão com a internet")
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		// Repositório sem nenhuma release publicada ainda (ou placeholder
		// não trocado) — não é um erro para o usuário, só não há nada novo.
		return info, nil
	}
	if resp.StatusCode != http.StatusOK {
		return info, fmt.Errorf("falha ao consultar atualizações (HTTP %d)", resp.StatusCode)
	}

	var corpo struct {
		TagName string `json:"tag_name"`
		HTMLURL string `json:"html_url"`
		Body    string `json:"body"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&corpo); err != nil {
		return info, fmt.Errorf("resposta inesperada do GitHub: %w", err)
	}

	versaoRemota := strings.TrimPrefix(strings.TrimSpace(corpo.TagName), "v")
	info.VersaoDisponivel = versaoRemota
	info.URLDownload = corpo.HTMLURL
	info.Notas = corpo.Body
	info.TemAtualizacao = versaoRemota != "" && comparar(versaoRemota, versaoAtual) > 0

	return info, nil
}

// comparar faz uma comparação semver simples (major.minor.patch), sem
// suporte a pré-releases — suficiente para este app. Retorna >0 se `a` for
// mais nova que `b`, 0 se iguais, <0 se `a` for mais antiga.
func comparar(a, b string) int {
	pa, pb := partes(a), partes(b)
	for i := 0; i < 3; i++ {
		if pa[i] != pb[i] {
			return pa[i] - pb[i]
		}
	}
	return 0
}

func partes(v string) [3]int {
	var resultado [3]int
	campos := strings.SplitN(v, ".", 3)
	for i := 0; i < len(campos) && i < 3; i++ {
		n, _ := strconv.Atoi(strings.TrimSpace(campos[i]))
		resultado[i] = n
	}
	return resultado
}
