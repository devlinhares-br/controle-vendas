package atualizacao

import (
	"archive/zip"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

const nomeExecutavel = "ControleVendas.exe"

// pastaUpdates retorna (criando se preciso) a pasta onde atualizações
// baixadas ficam em espera — dentro da mesma pasta do banco de dados.
func pastaUpdates() (string, error) {
	configDir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	pasta := filepath.Join(configDir, "ControleVendas", "updates")
	if err := os.MkdirAll(pasta, 0o755); err != nil {
		return "", err
	}
	return pasta, nil
}

// pastaBackups retorna (criando se preciso) a pasta de backups — a mesma
// usada pelos backups do banco de dados (internal/db).
func pastaBackups() (string, error) {
	configDir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	pasta := filepath.Join(configDir, "ControleVendas", "backups")
	if err := os.MkdirAll(pasta, 0o755); err != nil {
		return "", err
	}
	return pasta, nil
}

// ExeStaged retorna o caminho do executável já baixado e pronto para
// aplicar, se houver algum. String vazia se nada estiver baixado.
func ExeStaged() string {
	pasta, err := pastaUpdates()
	if err != nil {
		return ""
	}
	caminho := filepath.Join(pasta, nomeExecutavel)
	if info, err := os.Stat(caminho); err == nil && !info.IsDir() {
		return caminho
	}
	return ""
}

// AbrirPastaUpdates abre no Explorer a pasta das atualizações baixadas.
func AbrirPastaUpdates() error {
	pasta, err := pastaUpdates()
	if err != nil {
		return err
	}
	return exec.Command("explorer", pasta).Start()
}

// Baixar baixa o instalador da release informada para a pasta de updates,
// confere a integridade (SHA-256, quando o GitHub o publica) e deixa o
// executável extraído e pronto para aplicar. Retorna o caminho do .exe.
func Baixar(info Info) (string, error) {
	if info.URLAsset == "" {
		return "", errors.New("esta release não tem um arquivo de instalação (.zip) anexado")
	}

	pasta, err := pastaUpdates()
	if err != nil {
		return "", fmt.Errorf("preparar pasta de atualizações: %w", err)
	}

	nomeZip := info.NomeAsset
	if nomeZip == "" {
		nomeZip = "ControleVendas.zip"
	}
	caminhoZip := filepath.Join(pasta, nomeZip)
	caminhoParcial := caminhoZip + ".part"

	if err := baixarArquivo(info.URLAsset, caminhoParcial, info.SHA256Asset); err != nil {
		os.Remove(caminhoParcial)
		return "", err
	}
	if err := os.Rename(caminhoParcial, caminhoZip); err != nil {
		return "", fmt.Errorf("finalizar download: %w", err)
	}

	return extrairExe(caminhoZip, pasta)
}

func baixarArquivo(url, destino, sha256Esperado string) error {
	cliente := &http.Client{Timeout: 3 * time.Minute}
	resp, err := cliente.Get(url)
	if err != nil {
		return errors.New("não foi possível baixar a atualização — confira sua conexão com a internet")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("falha ao baixar a atualização (HTTP %d)", resp.StatusCode)
	}

	arquivo, err := os.Create(destino)
	if err != nil {
		return fmt.Errorf("criar arquivo de destino: %w", err)
	}
	defer arquivo.Close()

	hash := sha256.New()
	if _, err := io.Copy(io.MultiWriter(arquivo, hash), resp.Body); err != nil {
		return fmt.Errorf("baixar dados: %w", err)
	}

	if sha256Esperado != "" {
		obtido := hex.EncodeToString(hash.Sum(nil))
		if !strings.EqualFold(obtido, sha256Esperado) {
			return errors.New("o arquivo baixado não confere com o publicado no GitHub (possível download corrompido) — tente novamente")
		}
	}
	return nil
}

// extrairExe abre o .zip baixado e extrai o primeiro .exe encontrado para
// dentro de pastaDestino, pronto para a troca.
func extrairExe(caminhoZip, pastaDestino string) (string, error) {
	leitor, err := zip.OpenReader(caminhoZip)
	if err != nil {
		return "", fmt.Errorf("abrir pacote baixado: %w", err)
	}
	defer leitor.Close()

	for _, arquivo := range leitor.File {
		if !strings.HasSuffix(strings.ToLower(arquivo.Name), ".exe") {
			continue
		}

		origem, err := arquivo.Open()
		if err != nil {
			return "", fmt.Errorf("abrir executável dentro do pacote: %w", err)
		}
		defer origem.Close()

		destino := filepath.Join(pastaDestino, nomeExecutavel)
		saida, err := os.OpenFile(destino, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o755)
		if err != nil {
			return "", fmt.Errorf("criar executável extraído: %w", err)
		}
		defer saida.Close()

		if _, err := io.Copy(saida, origem); err != nil {
			return "", fmt.Errorf("extrair executável: %w", err)
		}
		return destino, nil
	}
	return "", errors.New("nenhum executável encontrado dentro do pacote baixado")
}

// Aplicar prepara a troca do executável em execução: faz backup da versão
// atual (sobrescrevendo o backup anterior, sem acumular), grava um script
// auxiliar que espera este processo encerrar, troca o .exe e reabre o
// app, e o inicia em segundo plano. O chamador ainda precisa encerrar o
// próprio processo logo em seguida (ex.: runtime.Quit do Wails) para o
// arquivo ser destravado no Windows.
func Aplicar() error {
	exeNovo := ExeStaged()
	if exeNovo == "" {
		return errors.New("nenhuma atualização baixada — baixe antes de aplicar")
	}

	exeAtual, err := os.Executable()
	if err != nil {
		return fmt.Errorf("descobrir o executável atual: %w", err)
	}
	if resolvido, err := filepath.EvalSymlinks(exeAtual); err == nil {
		exeAtual = resolvido
	}

	if err := fazerBackupExeAtual(exeAtual); err != nil {
		return fmt.Errorf("fazer backup da versão atual: %w", err)
	}

	pasta, err := pastaUpdates()
	if err != nil {
		return err
	}

	script, err := gravarScriptDeTroca(exeNovo, exeAtual, pasta)
	if err != nil {
		return err
	}

	cmd := exec.Command("powershell", "-NoProfile", "-WindowStyle", "Hidden",
		"-ExecutionPolicy", "Bypass", "-File", script)
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("iniciar processo de atualização: %w", err)
	}
	// Não espera (cmd.Wait): o script continua rodando depois que este
	// processo — e o app inteiro — encerrar.
	return nil
}

// fazerBackupExeAtual guarda uma única cópia da versão anterior do
// executável em backups/ — nome fixo, sempre sobrescrito na próxima
// atualização, para não acumular um arquivo por versão.
func fazerBackupExeAtual(exeAtual string) error {
	pasta, err := pastaBackups()
	if err != nil {
		return err
	}
	destino := filepath.Join(pasta, "ControleVendas_versao_anterior.exe")
	return copiarArquivoLocal(exeAtual, destino)
}

func copiarArquivoLocal(origem, destino string) error {
	entrada, err := os.Open(origem)
	if err != nil {
		return err
	}
	defer entrada.Close()

	saida, err := os.Create(destino)
	if err != nil {
		return err
	}
	defer saida.Close()

	if _, err := io.Copy(saida, entrada); err != nil {
		return err
	}
	return saida.Sync()
}

// gravarScriptDeTroca gera um script PowerShell autocontido (todos os
// caminhos já embutidos) que: espera este processo (pid atual) encerrar,
// tenta copiar o novo executável por cima do atual (com novas tentativas,
// já que o Windows pode levar um instante para destravar o arquivo),
// reabre o app — a versão nova se a troca deu certo, a antiga (intacta)
// se não deu — limpa a pasta de updates só em caso de sucesso, e por fim
// se autodeleta.
func gravarScriptDeTroca(exeNovo, exeAtual, pastaUpdatesPath string) (string, error) {
	conteudo := fmt.Sprintf(`$ErrorActionPreference = "SilentlyContinue"
$exeNovo = %s
$exeAtual = %s
$pastaUpdates = %s
$pidAntigo = %d

$tentativas = 0
while ((Get-Process -Id $pidAntigo -ErrorAction SilentlyContinue) -and $tentativas -lt 60) {
    Start-Sleep -Milliseconds 500
    $tentativas++
}
Start-Sleep -Milliseconds 500

$trocado = $false
for ($i = 0; $i -lt 10; $i++) {
    try {
        Copy-Item -LiteralPath $exeNovo -Destination $exeAtual -Force -ErrorAction Stop
        $trocado = $true
        break
    } catch {
        Start-Sleep -Milliseconds 500
    }
}

if ($trocado) {
    # Usa rmdir do cmd.exe (via -ArgumentList, sem montar string de
    # comando à mão) em vez de Remove-Item: em alguns Windows, o provider
    # de arquivos do PowerShell falha silenciosamente ao apagar pastas
    # cujo caminho contém um segmento em formato curto 8.3
    # (ex.: "L980D~1.LIN") — o rmdir do cmd.exe não tem esse problema.
    Start-Process -FilePath "cmd.exe" -ArgumentList @("/c", "rmdir", "/s", "/q", $pastaUpdates) -Wait -WindowStyle Hidden
}

Start-Process -FilePath $exeAtual
Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue
`,
		aspasPowerShell(exeNovo), aspasPowerShell(exeAtual), aspasPowerShell(pastaUpdatesPath),
		os.Getpid(),
	)

	caminhoScript := filepath.Join(os.TempDir(), fmt.Sprintf("controle_vendas_atualizar_%d.ps1", time.Now().UnixNano()))
	if err := os.WriteFile(caminhoScript, []byte(conteudo), 0o644); err != nil {
		return "", fmt.Errorf("gravar script de atualização: %w", err)
	}
	return caminhoScript, nil
}

// aspasPowerShell envolve um caminho em aspas simples do PowerShell,
// escapando aspas simples que porventura existam nele.
func aspasPowerShell(caminho string) string {
	return "'" + strings.ReplaceAll(caminho, "'", "''") + "'"
}
