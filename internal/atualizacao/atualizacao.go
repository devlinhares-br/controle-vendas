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

const (
	repoOwner = "devlinhares-br"
	repoName  = "controle-vendas"
)

// Info é o resultado da verificação, pronto para exibição.
type Info struct {
	VersaoAtual      string `json:"versao_atual"`
	VersaoDisponivel string `json:"versao_disponivel"`
	TemAtualizacao   bool   `json:"tem_atualizacao"`
	URLRelease       string `json:"url_release"` // página da release no GitHub
	URLAsset         string `json:"url_asset"`   // link direto para baixar o .zip
	NomeAsset        string `json:"nome_asset"`
	SHA256Asset      string `json:"sha256_asset"` // publicado pelo GitHub; vazio se indisponível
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
		Assets  []struct {
			Name               string `json:"name"`
			BrowserDownloadURL string `json:"browser_download_url"`
			Digest             string `json:"digest"` // formato "sha256:...."
		} `json:"assets"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&corpo); err != nil {
		return info, fmt.Errorf("resposta inesperada do GitHub: %w", err)
	}

	versaoRemota := strings.TrimPrefix(strings.TrimSpace(corpo.TagName), "v")
	info.VersaoDisponivel = versaoRemota
	info.URLRelease = corpo.HTMLURL
	info.Notas = corpo.Body
	info.TemAtualizacao = versaoRemota != "" && comparar(versaoRemota, versaoAtual) > 0

	for _, asset := range corpo.Assets {
		if strings.HasSuffix(strings.ToLower(asset.Name), ".zip") {
			info.NomeAsset = asset.Name
			info.URLAsset = asset.BrowserDownloadURL
			info.SHA256Asset = strings.TrimPrefix(asset.Digest, "sha256:")
			break
		}
	}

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
