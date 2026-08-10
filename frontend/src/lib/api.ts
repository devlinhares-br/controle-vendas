import type {
  Cliente,
  Fornecedor,
  GrupoPedidosDuplicados,
  InfoAtualizacao,
  MovimentoCaixa,
  Orcamento,
  OrcamentoDetalhado,
  PedidoDetalhado,
  PedidoInput,
  Produto,
  ProdutoDetalhado,
  ResultadoCEP,
  ResumoMensal,
} from "@/types";

/*
 * Ponte tipada para os bindings do Wails (window.go.main.App).
 * Não depende dos arquivos gerados em frontend/wailsjs, então o projeto
 * compila mesmo antes do primeiro `wails dev`.
 */

type Bindings = Record<string, (...args: unknown[]) => Promise<unknown>>;

function backend(): Bindings {
  const app = (window as unknown as { go?: { main?: { App?: Bindings } } }).go
    ?.main?.App;
  if (!app) {
    throw new Error(
      "Backend indisponível. Execute o aplicativo via `wails dev` ou pelo executável gerado.",
    );
  }
  return app;
}

function call<T>(method: string, ...args: unknown[]): Promise<T> {
  return backend()[method](...args) as Promise<T>;
}

// Slices nil no Go chegam como null — normaliza para lista vazia para as
// telas nunca quebrarem em banco recém-criado.
async function listar<T>(method: string, ...args: unknown[]): Promise<T[]> {
  return (await call<T[] | null>(method, ...args)) ?? [];
}

export const api = {
  // Clientes
  listarClientes: () => listar<Cliente>("ListarClientes"),
  criarCliente: (c: Omit<Cliente, "id">) => call<Cliente>("CriarCliente", c),
  atualizarCliente: (c: Cliente) => call<void>("AtualizarCliente", c),
  excluirCliente: (id: number) => call<void>("ExcluirCliente", id),

  // Fornecedores
  listarFornecedores: () => listar<Fornecedor>("ListarFornecedores"),
  criarFornecedor: (f: Omit<Fornecedor, "id">) =>
    call<Fornecedor>("CriarFornecedor", f),
  atualizarFornecedor: (f: Fornecedor) =>
    call<void>("AtualizarFornecedor", f),
  excluirFornecedor: (id: number) => call<void>("ExcluirFornecedor", id),
  definirFornecedorAtivo: (id: number, ativo: boolean) =>
    call<void>("DefinirFornecedorAtivo", id, ativo),

  // Produtos
  listarProdutos: () => listar<ProdutoDetalhado>("ListarProdutos"),
  criarProduto: (p: Omit<Produto, "id">) => call<Produto>("CriarProduto", p),
  atualizarProduto: (p: Produto) => call<void>("AtualizarProduto", p),
  excluirProduto: (id: number) => call<void>("ExcluirProduto", id),
  proximoSKU: () => call<string>("ProximoSKU"),
  proximoNumeroPedido: () => call<string>("ProximoNumeroPedido"),

  // Pedidos
  listarPedidos: () => listar<PedidoDetalhado>("ListarPedidos"),
  criarPedido: (p: Omit<PedidoInput, "id">, lancarNoCaixa: boolean) =>
    call<PedidoDetalhado>("CriarPedido", p, lancarNoCaixa),
  atualizarPedido: (p: PedidoInput) => call<void>("AtualizarPedido", p),
  excluirPedido: (id: number) => call<void>("ExcluirPedido", id),
  detectarPedidosDuplicados: () =>
    listar<GrupoPedidosDuplicados>("DetectarPedidosDuplicados"),
  mesclarPedidos: (
    idsOrigem: number[],
    cabecalho: Omit<PedidoInput, "id">,
    lancarNoCaixa: boolean,
  ) => call<PedidoDetalhado>("MesclarPedidos", idsOrigem, cabecalho, lancarNoCaixa),

  // Orçamentos
  listarOrcamentos: () => listar<OrcamentoDetalhado>("ListarOrcamentos"),
  criarOrcamento: (o: Omit<Orcamento, "id">) =>
    call<Orcamento>("CriarOrcamento", o),
  atualizarOrcamento: (o: Orcamento) => call<void>("AtualizarOrcamento", o),
  excluirOrcamento: (id: number) => call<void>("ExcluirOrcamento", id),
  transformarOrcamentoEmPedido: (
    orcamentoId: number,
    p: Omit<PedidoInput, "id">,
    lancarNoCaixa: boolean,
  ) => call<PedidoDetalhado>("TransformarOrcamentoEmPedido", orcamentoId, p, lancarNoCaixa),

  // Caixa
  listarMovimentosCaixa: () =>
    listar<MovimentoCaixa>("ListarMovimentosCaixa"),
  criarMovimentoCaixa: (m: Omit<MovimentoCaixa, "id">) =>
    call<MovimentoCaixa>("CriarMovimentoCaixa", m),
  excluirMovimentoCaixa: (id: number) =>
    call<void>("ExcluirMovimentoCaixa", id),
  saldoCaixa: () => call<number>("SaldoCaixa"),

  // Dashboard
  resumoMensal: (ano: number, mes: number) =>
    call<ResumoMensal>("ResumoMensal", ano, mes),

  // Utilidades
  buscarCEP: (cep: string) => call<ResultadoCEP>("BuscarCEP", cep),
  verificarConexao: () => call<boolean>("VerificarConexao"),
  verificarBanco: () => call<boolean>("VerificarBanco"),
  versaoAtual: () => call<string>("VersaoAtual"),
  verificarAtualizacao: () => call<InfoAtualizacao>("VerificarAtualizacao"),
  baixarAtualizacao: (info: InfoAtualizacao) =>
    call<string>("BaixarAtualizacao", info),
  atualizacaoBaixada: () => call<string>("AtualizacaoBaixada"),
  abrirPastaAtualizacoes: () => call<void>("AbrirPastaAtualizacoes"),
  aplicarAtualizacao: () => call<void>("AplicarAtualizacao"),
};

/** Extrai mensagem legível de erros vindos do Go (rejeição de Promise). */
export function mensagemErro(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  return "Ocorreu um erro inesperado.";
}
