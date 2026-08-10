package db

import (
	"database/sql"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite" // driver SQLite puro Go (sem CGO)
)

// currentSchemaVersion identifica a versão do schema que esta versão do
// app espera. Sempre que uma migração estrutural for adicionada dentro de
// migrate() (nova tabela, coluna, ou — como a que separou pedidos em
// pedidos + pedido_itens — uma reorganização de dados), incremente este
// número. Isso faz o Open() detectar automaticamente que um banco antigo
// está prestes a ser atualizado e tirar um backup antes de tocar nele.
const currentSchemaVersion = 1

// Open cria/abre o arquivo vendas.db em %APPDATA%\ControleVendas e aplica as
// migrations. O driver modernc.org/sqlite aceita pragmas na própria DSN.
//
// Antes de qualquer migração estrutural em um banco já existente, uma
// cópia de segurança é salva em %APPDATA%\ControleVendas\backups — se
// algo der errado, basta fechar o app, apagar o vendas.db novo e renomear
// o arquivo de backup de volta para vendas.db para voltar exatamente ao
// estado anterior à atualização.
func Open() (*sql.DB, error) {
	configDir, err := os.UserConfigDir()
	if err != nil {
		return nil, fmt.Errorf("descobrir diretório de configuração: %w", err)
	}
	appDir := filepath.Join(configDir, "ControleVendas")
	if err := os.MkdirAll(appDir, 0o755); err != nil {
		return nil, fmt.Errorf("criar diretório %s: %w", appDir, err)
	}

	dbPath := filepath.Join(appDir, "vendas.db")
	dsn := dbPath + "?_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)"

	conn, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("abrir banco: %w", err)
	}
	// SQLite embutido: uma única conexão evita SQLITE_BUSY em escritas concorrentes.
	conn.SetMaxOpenConns(1)

	var versaoAtual int
	if err := conn.QueryRow(`PRAGMA user_version`).Scan(&versaoAtual); err != nil {
		conn.Close()
		return nil, fmt.Errorf("ler versão do schema: %w", err)
	}
	var tabelasExistentes int
	if err := conn.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table'`).Scan(&tabelasExistentes); err != nil {
		conn.Close()
		return nil, fmt.Errorf("verificar tabelas existentes: %w", err)
	}

	// Só existe algo para proteger se o banco já tinha tabelas de uma
	// versão anterior. Um banco recém-criado (instalação nova) não precisa
	// de backup — não há dados antigos para perder.
	atualizando := versaoAtual < currentSchemaVersion && tabelasExistentes > 0
	if atualizando {
		if err := fazerBackup(conn, dbPath, appDir, versaoAtual); err != nil {
			conn.Close()
			return nil, fmt.Errorf("criar backup de segurança antes de atualizar o banco: %w", err)
		}
	}

	if err := migrate(conn); err != nil {
		conn.Close()
		return nil, fmt.Errorf("migrar schema: %w", err)
	}

	if versaoAtual != currentSchemaVersion {
		if _, err := conn.Exec(fmt.Sprintf(`PRAGMA user_version = %d`, currentSchemaVersion)); err != nil {
			conn.Close()
			return nil, fmt.Errorf("gravar versão do schema: %w", err)
		}
	}

	return conn, nil
}

// fazerBackup salva uma cópia íntegra do banco em appDir/backups antes de
// aplicar mudanças estruturais.
func fazerBackup(conn *sql.DB, dbPath, appDir string, versaoAntiga int) error {
	// Consolida o WAL dentro do arquivo principal antes de copiar — sem
	// isso, uma cópia simples do .db pode ficar incompleta (em journal_mode
	// WAL, escritas recentes podem estar só no arquivo -wal).
	if _, err := conn.Exec(`PRAGMA wal_checkpoint(TRUNCATE)`); err != nil {
		return fmt.Errorf("consolidar WAL antes do backup: %w", err)
	}

	backupsDir := filepath.Join(appDir, "backups")
	if err := os.MkdirAll(backupsDir, 0o755); err != nil {
		return fmt.Errorf("criar diretório de backups: %w", err)
	}

	nomeBackup := fmt.Sprintf("vendas_backup_v%d_%s.db", versaoAntiga, time.Now().Format("2006-01-02_15-04-05"))
	return copiarArquivo(dbPath, filepath.Join(backupsDir, nomeBackup))
}

func copiarArquivo(origem, destino string) error {
	entrada, err := os.Open(origem)
	if err != nil {
		return fmt.Errorf("abrir origem %s: %w", origem, err)
	}
	defer entrada.Close()

	saida, err := os.Create(destino)
	if err != nil {
		return fmt.Errorf("criar destino %s: %w", destino, err)
	}
	defer saida.Close()

	if _, err := io.Copy(saida, entrada); err != nil {
		return fmt.Errorf("copiar dados: %w", err)
	}
	return saida.Sync()
}

func migrate(conn *sql.DB) error {
	const schema = `
CREATE TABLE IF NOT EXISTS clientes (
	id          INTEGER PRIMARY KEY AUTOINCREMENT,
	nome        TEXT NOT NULL,
	cep         TEXT NOT NULL DEFAULT '',
	rua         TEXT NOT NULL DEFAULT '',
	numero      TEXT NOT NULL DEFAULT '',
	complemento TEXT NOT NULL DEFAULT '',
	bairro      TEXT NOT NULL DEFAULT '',
	cidade      TEXT NOT NULL DEFAULT '',
	uf          TEXT NOT NULL DEFAULT '',
	cpf         TEXT UNIQUE,
	telefone    TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS fornecedores (
	id          INTEGER PRIMARY KEY AUTOINCREMENT,
	nome        TEXT NOT NULL,
	telefone    TEXT NOT NULL DEFAULT '',
	link_loja   TEXT NOT NULL DEFAULT '',
	detalhes    TEXT NOT NULL DEFAULT '',
	cep         TEXT NOT NULL DEFAULT '',
	rua         TEXT NOT NULL DEFAULT '',
	numero      TEXT NOT NULL DEFAULT '',
	complemento TEXT NOT NULL DEFAULT '',
	bairro      TEXT NOT NULL DEFAULT '',
	cidade      TEXT NOT NULL DEFAULT '',
	uf          TEXT NOT NULL DEFAULT '',
	ativo       INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS produtos (
	id                   INTEGER PRIMARY KEY AUTOINCREMENT,
	sku_codigo           TEXT NOT NULL DEFAULT '',
	nome                 TEXT NOT NULL,
	descricao            TEXT NOT NULL DEFAULT '',
	fornecedor_padrao_id INTEGER REFERENCES fornecedores(id) ON DELETE SET NULL,
	custo_padrao         REAL NOT NULL DEFAULT 0,
	preco_venda_padrao   REAL NOT NULL DEFAULT 0
);

-- pedidos é o CABEÇALHO do pedido (um por venda ao cliente). Os produtos
-- comprados ficam em pedido_itens — um pedido pode reunir vários produtos,
-- inclusive de fornecedores diferentes, cada um com seu próprio custo,
-- frete e rastreio de fornecedor.
CREATE TABLE IF NOT EXISTS pedidos (
	id                    INTEGER PRIMARY KEY AUTOINCREMENT,
	cliente_id            INTEGER NOT NULL REFERENCES clientes(id),
	num_pedido_cliente    TEXT NOT NULL DEFAULT '',
	rastreio_cliente      TEXT NOT NULL DEFAULT '',
	data_pedido           TEXT NOT NULL,
	status                TEXT NOT NULL DEFAULT 'pendente',
	frete_cliente         REAL NOT NULL DEFAULT 0,
	desconto              REAL NOT NULL DEFAULT 0,
	desconto_percentual   INTEGER NOT NULL DEFAULT 0,
	descricao             TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS pedido_itens (
	id                    INTEGER PRIMARY KEY AUTOINCREMENT,
	pedido_id             INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
	produto_id            INTEGER NOT NULL REFERENCES produtos(id),
	fornecedor_id         INTEGER REFERENCES fornecedores(id),
	num_pedido_fornecedor TEXT NOT NULL DEFAULT '',
	rastreio_fornecedor   TEXT NOT NULL DEFAULT '',
	quantidade            INTEGER NOT NULL DEFAULT 1,
	valor_unitario        REAL NOT NULL DEFAULT 0,
	custo_unitario        REAL NOT NULL DEFAULT 0,
	frete_fornecedor      REAL NOT NULL DEFAULT 0,
	observacao            TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_pedido_itens_pedido ON pedido_itens(pedido_id);

CREATE TABLE IF NOT EXISTS caixa (
	id        INTEGER PRIMARY KEY AUTOINCREMENT,
	tipo      TEXT NOT NULL CHECK (tipo IN ('entrada', 'saida')),
	data      TEXT NOT NULL,
	descricao TEXT NOT NULL DEFAULT '',
	valor     REAL NOT NULL,
	pedido_id INTEGER REFERENCES pedidos(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS orcamentos (
	id                    INTEGER PRIMARY KEY AUTOINCREMENT,
	cliente_id            INTEGER NOT NULL REFERENCES clientes(id),
	produto_id            INTEGER NOT NULL REFERENCES produtos(id),
	fornecedor_id         INTEGER REFERENCES fornecedores(id),
	num_pedido_cliente    TEXT NOT NULL DEFAULT '',
	num_pedido_fornecedor TEXT NOT NULL DEFAULT '',
	rastreio_cliente      TEXT NOT NULL DEFAULT '',
	rastreio_fornecedor   TEXT NOT NULL DEFAULT '',
	quantidade            INTEGER NOT NULL DEFAULT 1,
	valor_venda           REAL NOT NULL DEFAULT 0,
	frete_cliente         REAL NOT NULL DEFAULT 0,
	custo_fornecedor      REAL NOT NULL DEFAULT 0,
	frete_fornecedor      REAL NOT NULL DEFAULT 0,
	data_orcamento        TEXT NOT NULL,
	observacao            TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_pedidos_data    ON pedidos(data_pedido);
CREATE INDEX IF NOT EXISTS idx_orcamentos_data ON orcamentos(data_orcamento);
CREATE INDEX IF NOT EXISTS idx_caixa_data      ON caixa(data);
CREATE INDEX IF NOT EXISTS idx_caixa_pedido_id ON caixa(pedido_id);
`
	if _, err := conn.Exec(schema); err != nil {
		return err
	}

	// Migrações incrementais para bancos criados em versões anteriores.
	alteracoes := []string{
		`ALTER TABLE fornecedores ADD COLUMN link_loja TEXT NOT NULL DEFAULT ''`,
		`CREATE TABLE IF NOT EXISTS orcamentos (
			id                    INTEGER PRIMARY KEY AUTOINCREMENT,
			cliente_id            INTEGER NOT NULL REFERENCES clientes(id),
			produto_id            INTEGER NOT NULL REFERENCES produtos(id),
			fornecedor_id         INTEGER REFERENCES fornecedores(id),
			num_pedido_cliente    TEXT NOT NULL DEFAULT '',
			num_pedido_fornecedor TEXT NOT NULL DEFAULT '',
			rastreio_cliente      TEXT NOT NULL DEFAULT '',
			rastreio_fornecedor   TEXT NOT NULL DEFAULT '',
			quantidade            INTEGER NOT NULL DEFAULT 1,
			valor_venda           REAL NOT NULL DEFAULT 0,
			frete_cliente         REAL NOT NULL DEFAULT 0,
			custo_fornecedor      REAL NOT NULL DEFAULT 0,
			frete_fornecedor      REAL NOT NULL DEFAULT 0,
			data_orcamento        TEXT NOT NULL
		)`,
		`CREATE INDEX IF NOT EXISTS idx_orcamentos_data ON orcamentos(data_orcamento)`,
		`ALTER TABLE pedidos ADD COLUMN status TEXT NOT NULL DEFAULT 'pendente'`,
		`ALTER TABLE fornecedores ADD COLUMN cep TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE fornecedores ADD COLUMN rua TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE fornecedores ADD COLUMN numero TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE fornecedores ADD COLUMN complemento TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE fornecedores ADD COLUMN bairro TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE fornecedores ADD COLUMN cidade TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE fornecedores ADD COLUMN uf TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE fornecedores ADD COLUMN ativo INTEGER NOT NULL DEFAULT 1`,
		// Corrige pedidos antigos criados sem status (ex.: transformação de orçamento).
		`UPDATE pedidos SET status = 'pendente' WHERE TRIM(status) = ''`,
		`ALTER TABLE orcamentos ADD COLUMN observacao TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE pedidos ADD COLUMN descricao TEXT NOT NULL DEFAULT ''`,
	}
	for _, stmt := range alteracoes {
		if _, err := conn.Exec(stmt); err != nil &&
			!strings.Contains(err.Error(), "duplicate column") {
			return err
		}
	}

	if err := migrarClientes(conn); err != nil {
		return err
	}
	if err := migrarPedidosParaItens(conn); err != nil {
		return err
	}

	// Índice de unicidade do nº de pedido do cliente: melhor esforço. Se o
	// banco já tiver pedidos duplicados de antes dessa validação existir, a
	// criação falha silenciosamente e é ignorada — o app não pode deixar de
	// abrir por causa disso. A checagem em Go (repository/pedidos.go) é a
	// proteção principal contra duplicidade e continua valendo de qualquer forma.
	_, _ = conn.Exec(`
		CREATE UNIQUE INDEX IF NOT EXISTS idx_pedidos_num_cliente_unico
		ON pedidos(num_pedido_cliente) WHERE num_pedido_cliente <> ''`)

	return nil
}

// migrarClientes reconstrói a tabela clientes de versões antigas (sem os
// campos completos de endereço e com CPF obrigatório). SQLite não permite
// remover NOT NULL via ALTER, então a tabela é recriada preservando os dados.
func migrarClientes(conn *sql.DB) error {
	var temComplemento int
	err := conn.QueryRow(
		`SELECT COUNT(*) FROM pragma_table_info('clientes') WHERE name = 'complemento'`,
	).Scan(&temComplemento)
	if err != nil {
		return err
	}
	if temComplemento > 0 {
		return nil
	}

	const rebuild = `
PRAGMA foreign_keys = OFF;
BEGIN;
CREATE TABLE clientes_nova (
	id          INTEGER PRIMARY KEY AUTOINCREMENT,
	nome        TEXT NOT NULL,
	cep         TEXT NOT NULL DEFAULT '',
	rua         TEXT NOT NULL DEFAULT '',
	numero      TEXT NOT NULL DEFAULT '',
	complemento TEXT NOT NULL DEFAULT '',
	bairro      TEXT NOT NULL DEFAULT '',
	cidade      TEXT NOT NULL DEFAULT '',
	uf          TEXT NOT NULL DEFAULT '',
	cpf         TEXT UNIQUE,
	telefone    TEXT NOT NULL DEFAULT ''
);
INSERT INTO clientes_nova (id, nome, cep, rua, numero, cpf, telefone)
	SELECT id, nome, cep, rua, numero, NULLIF(cpf, ''), telefone FROM clientes;
DROP TABLE clientes;
ALTER TABLE clientes_nova RENAME TO clientes;
COMMIT;
PRAGMA foreign_keys = ON;
`
	_, err = conn.Exec(rebuild)
	return err
}

// migrarPedidosParaItens converte pedidos de versões antigas — um produto
// por pedido, com valores TOTAIS direto nas colunas do cabeçalho — para o
// modelo de carrinho atual (pedidos = cabeçalho, pedido_itens = produtos
// comprados, um por linha, com valores UNITÁRIOS). Idempotente: só roda
// enquanto a tabela pedidos ainda estiver no formato antigo.
func migrarPedidosParaItens(conn *sql.DB) error {
	var temColunaAntiga int
	err := conn.QueryRow(
		`SELECT COUNT(*) FROM pragma_table_info('pedidos') WHERE name = 'produto_id'`,
	).Scan(&temColunaAntiga)
	if err != nil {
		return err
	}
	if temColunaAntiga == 0 {
		return nil // já está no formato novo (ou banco recém-criado)
	}

	const rebuild = `
PRAGMA foreign_keys = OFF;
BEGIN;
INSERT INTO pedido_itens (pedido_id, produto_id, fornecedor_id,
	num_pedido_fornecedor, rastreio_fornecedor, quantidade,
	valor_unitario, custo_unitario, frete_fornecedor, observacao)
SELECT id, produto_id, fornecedor_id,
	num_pedido_fornecedor, rastreio_fornecedor, quantidade,
	CASE WHEN quantidade > 0 THEN valor_venda / quantidade ELSE valor_venda END,
	CASE WHEN quantidade > 0 THEN custo_fornecedor / quantidade ELSE custo_fornecedor END,
	frete_fornecedor, ''
FROM pedidos;

CREATE TABLE pedidos_nova (
	id                  INTEGER PRIMARY KEY AUTOINCREMENT,
	cliente_id          INTEGER NOT NULL REFERENCES clientes(id),
	num_pedido_cliente  TEXT NOT NULL DEFAULT '',
	rastreio_cliente    TEXT NOT NULL DEFAULT '',
	data_pedido         TEXT NOT NULL,
	status              TEXT NOT NULL DEFAULT 'pendente',
	frete_cliente       REAL NOT NULL DEFAULT 0,
	desconto            REAL NOT NULL DEFAULT 0,
	desconto_percentual INTEGER NOT NULL DEFAULT 0,
	descricao           TEXT NOT NULL DEFAULT ''
);
INSERT INTO pedidos_nova (id, cliente_id, num_pedido_cliente, rastreio_cliente, data_pedido, status, frete_cliente, descricao)
	SELECT id, cliente_id, num_pedido_cliente, rastreio_cliente, data_pedido, status, frete_cliente, descricao FROM pedidos;
DROP TABLE pedidos;
ALTER TABLE pedidos_nova RENAME TO pedidos;
CREATE INDEX IF NOT EXISTS idx_pedidos_data ON pedidos(data_pedido);
COMMIT;
PRAGMA foreign_keys = ON;
`
	_, err = conn.Exec(rebuild)
	return err
}
