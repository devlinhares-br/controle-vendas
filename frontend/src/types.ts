// Tipos espelhando as structs Go (tags JSON snake_case).

export interface Cliente {
  id: number;
  nome: string;
  cep: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  cpf: string; // opcional; único quando informado
  telefone: string;
}

export interface InfoAtualizacao {
  versao_atual: string;
  versao_disponivel: string;
  tem_atualizacao: boolean;
  url_release: string;
  url_asset: string;
  nome_asset: string;
  sha256_asset: string;
  notas: string;
}

export interface ResultadoCEP {
  cep: string;
  rua: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
}

export interface Fornecedor {
  id: number;
  nome: string;
  telefone: string;
  link_loja: string;
  detalhes: string;
  ativo: boolean;
  cep: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
}

export interface Produto {
  id: number;
  sku_codigo: string;
  nome: string;
  descricao: string;
  fornecedor_padrao_id: number | null;
  custo_padrao: number;
  preco_venda_padrao: number;
}

export interface ProdutoDetalhado extends Produto {
  fornecedor_nome: string;
}

/** Uma linha do carrinho enviada ao criar/atualizar um pedido. */
export interface ItemPedidoInput {
  id: number; // 0 para item novo
  produto_id: number;
  fornecedor_id: number | null;
  num_pedido_fornecedor: string;
  rastreio_fornecedor: string;
  quantidade: number;
  valor_unitario: number;
  custo_unitario: number;
  frete_fornecedor: number;
  observacao: string;
}

/** Payload de criação/atualização: cabeçalho do pedido + carrinho. */
export interface PedidoInput {
  id: number;
  cliente_id: number;
  num_pedido_cliente: string;
  rastreio_cliente: string;
  data_pedido: string;
  status: string;
  frete_cliente: number;
  desconto: number;
  desconto_percentual: boolean;
  itens: ItemPedidoInput[];
  descricao: string;
}

export interface ItemPedidoDetalhado extends ItemPedidoInput {
  produto_nome: string;
  sku_codigo: string;
  fornecedor_nome: string;
}

/** Pedido completo com itens e totais já calculados pelo backend. */
export interface PedidoDetalhado {
  id: number;
  cliente_id: number;
  cliente_nome: string;
  num_pedido_cliente: string;
  rastreio_cliente: string;
  data_pedido: string;
  status: string;
  frete_cliente: number;
  desconto: number;
  desconto_percentual: boolean;
  descricao: string;
  itens: ItemPedidoDetalhado[];
  subtotal: number;
  custo_total: number;
  valor_desconto: number;
  valor_total: number;
  lucro: number;
  no_caixa: boolean;
}

/** Pedidos do mesmo cliente com o mesmo número — sintoma de dados da
 * versão anterior, que só aceitava um produto por pedido. */
export interface GrupoPedidosDuplicados {
  num_pedido_cliente: string;
  pedidos: PedidoDetalhado[];
}

export interface Orcamento {
  id: number;
  cliente_id: number;
  produto_id: number;
  fornecedor_id: number | null;
  num_pedido_cliente: string;
  num_pedido_fornecedor: string;
  rastreio_cliente: string;
  rastreio_fornecedor: string;
  quantidade: number;
  valor_venda: number;
  frete_cliente: number;
  custo_fornecedor: number;
  frete_fornecedor: number;
  data_orcamento: string;
  /** Texto livre: detalhes de itens avulsos ou conteúdo de kits. */
  observacao: string;
}

export interface OrcamentoDetalhado extends Orcamento {
  cliente_nome: string;
  produto_nome: string;
  fornecedor_nome: string;
  lucro: number;
}

export type TipoMovimento = "entrada" | "saida";

export interface MovimentoCaixa {
  id: number;
  tipo: TipoMovimento;
  data: string;
  descricao: string;
  valor: number;
  pedido_id: number | null;
}

export interface ResumoMensal {
  ano: number;
  mes: number;
  faturamento: number;
  custo_fornecedor: number;
  saidas_avulsas: number;
  entradas_avulsas: number;
  lucro_real: number;
  dizimo: number;
  total_pedidos: number;
  saldo_caixa: number;
}
