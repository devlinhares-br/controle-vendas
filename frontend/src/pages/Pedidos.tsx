import { useEffect, useMemo, useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import {
  AlertTriangle,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { api, mensagemErro } from "@/lib/api";
import type {
  Cliente,
  Fornecedor,
  GrupoPedidosDuplicados,
  ItemPedidoInput,
  PedidoDetalhado,
  PedidoInput,
  ProdutoDetalhado,
} from "@/types";
import { formatBRL, formatDateBR, hojeISO } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { MesclarPedidosDialog } from "@/components/MesclarPedidosDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Combobox } from "@/components/ui/combobox";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Dialog, ConfirmDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

// Uma linha do carrinho. produto_id/fornecedor_id ficam null até o usuário
// escolher no Combobox — por isso não usam o tipo ItemPedidoInput direto.
interface ItemForm {
  produto_id: number | null;
  fornecedor_id: number | null;
  quantidade: number;
  valor_unitario: number;
  custo_unitario: number;
  frete_fornecedor: number;
  num_pedido_fornecedor: string;
  rastreio_fornecedor: string;
  observacao: string;
}

interface FormValues {
  num_pedido_cliente: string;
  rastreio_cliente: string;
  data_pedido: string;
  status: string;
  frete_cliente: number;
  desconto: number;
  desconto_percentual: boolean;
  itens: ItemForm[];
  descricao: string;
}

const ITEM_VAZIO: ItemForm = {
  produto_id: null,
  fornecedor_id: null,
  quantidade: 1,
  valor_unitario: 0,
  custo_unitario: 0,
  frete_fornecedor: 0,
  num_pedido_fornecedor: "",
  rastreio_fornecedor: "",
  observacao: "",
};

const FORM_VAZIO: FormValues = {
  num_pedido_cliente: "",
  rastreio_cliente: "",
  data_pedido: hojeISO(),
  status: "pendente",
  frete_cliente: 0,
  desconto: 0,
  desconto_percentual: false,
  itens: [ITEM_VAZIO],
  descricao: "",
};

const STATUS_OPCOES = [
  "pendente",
  "enviado para o fornecedor",
  "enviado pelo fornecedor",
  "entregue pelo fornecedor",
  "enviado para cliente",
  "entregue",
];

/** Espelha o cálculo de totais do backend (repository/pedidos.go: totalizar) — mantém a prévia do formulário fiel ao que será salvo. */
function calcularTotais(
  itens: ItemForm[],
  freteCliente: number,
  desconto: number,
  descontoPercentual: boolean,
) {
  let subtotal = 0;
  let custoTotal = 0;
  for (const it of itens) {
    subtotal += (it.valor_unitario || 0) * (it.quantidade || 0);
    custoTotal += (it.custo_unitario || 0) * (it.quantidade || 0) + (it.frete_fornecedor || 0);
  }
  let valorDesconto = descontoPercentual
    ? subtotal * ((desconto || 0) / 100)
    : desconto || 0;
  valorDesconto = Math.max(0, Math.min(valorDesconto, subtotal));
  const valorTotal = subtotal + (freteCliente || 0) - valorDesconto;
  const lucro = valorTotal - custoTotal;
  return { subtotal, custoTotal, valorDesconto, valorTotal, lucro };
}

export function Pedidos() {
  const { toast } = useToast();
  const [pedidos, setPedidos] = useState<PedidoDetalhado[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [produtos, setProdutos] = useState<ProdutoDetalhado[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [busca, setBusca] = useState("");

  const [dialogAberto, setDialogAberto] = useState(false);
  const [editando, setEditando] = useState<PedidoDetalhado | null>(null);
  const [excluindo, setExcluindo] = useState<PedidoDetalhado | null>(null);

  const [clienteId, setClienteId] = useState<number | null>(null);
  const [lancarNoCaixa, setLancarNoCaixa] = useState(true);
  const [erroSelecao, setErroSelecao] = useState("");

  // Pedidos duplicados (mesmo cliente + número) herdados da versão
  // anterior, que só aceitava um produto por pedido — fila de grupos para
  // o usuário revisar e, se quiser, mesclar em um pedido só.
  const [duplicados, setDuplicados] = useState<GrupoPedidosDuplicados[]>([]);
  const [revisandoDuplicados, setRevisandoDuplicados] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    control,
    formState: { isSubmitting },
  } = useForm<FormValues>({ defaultValues: FORM_VAZIO });

  const { fields, append, remove } = useFieldArray({ control, name: "itens" });

  const carregar = async () => {
    try {
      const [peds, clis, prods, forns, grupos] = await Promise.all([
        api.listarPedidos(),
        api.listarClientes(),
        api.listarProdutos(),
        api.listarFornecedores(),
        // Não bloqueia a tela principal se essa checagem falhar por algum motivo.
        api.detectarPedidosDuplicados().catch(() => []),
      ]);
      setPedidos(peds);
      setClientes(clis);
      setProdutos(prods);
      setFornecedores(forns);
      setDuplicados(grupos);
    } catch (err) {
      toast({ title: "Erro ao carregar pedidos", description: mensagemErro(err), variant: "error" });
    }
  };

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const itensClientes = useMemo(
    () => clientes.map((c) => ({ value: c.id, label: c.nome, sublabel: c.cpf })),
    [clientes],
  );
  const itensProdutos = useMemo(
    () =>
      produtos.map((p) => ({
        value: p.id,
        label: p.nome,
        sublabel: `${p.sku_codigo || "sem SKU"} · venda ${formatBRL(p.preco_venda_padrao)}`,
      })),
    [produtos],
  );

  const itensAtuais = watch("itens");

  /** Fornecedores desativados somem da lista, exceto o já escolhido nesta linha. */
  const fornecedoresParaLinha = (index: number) => {
    const selecionado = itensAtuais?.[index]?.fornecedor_id ?? null;
    return fornecedores
      .filter((f) => f.ativo || f.id === selecionado)
      .map((f) => ({ value: f.id, label: f.nome }));
  };

  /** Autopreenchimento: ao escolher o produto de uma linha, puxa custo, preço e fornecedor padrão — tudo editável depois. */
  const aoSelecionarProdutoItem = (index: number, produtoId: number) => {
    setValue(`itens.${index}.produto_id`, produtoId);
    const produto = produtos.find((p) => p.id === produtoId);
    if (!produto) return;
    setValue(`itens.${index}.valor_unitario`, produto.preco_venda_padrao);
    setValue(`itens.${index}.custo_unitario`, produto.custo_padrao);
    if (produto.fornecedor_padrao_id) {
      setValue(`itens.${index}.fornecedor_id`, produto.fornecedor_padrao_id);
    }
  };

  const abrirNovo = async () => {
    setEditando(null);
    setClienteId(null);
    setLancarNoCaixa(true);
    setErroSelecao("");
    reset({ ...FORM_VAZIO, data_pedido: hojeISO(), itens: [ITEM_VAZIO] });
    setDialogAberto(true);
    // Sugere o próximo número (compartilhado com Orçamentos); o campo
    // continua editável, útil para colar o número real do Shopee depois.
    try {
      const sugestao = await api.proximoNumeroPedido();
      reset({ ...FORM_VAZIO, data_pedido: hojeISO(), itens: [ITEM_VAZIO], num_pedido_cliente: sugestao });
    } catch {
      // Falha silenciosa: usuário preenche o número manualmente sem sugestão.
    }
  };

  const abrirEdicao = (p: PedidoDetalhado) => {
    setEditando(p);
    setClienteId(p.cliente_id);
    setErroSelecao("");
    reset({
      num_pedido_cliente: p.num_pedido_cliente,
      rastreio_cliente: p.rastreio_cliente,
      data_pedido: p.data_pedido,
      status: p.status || "pendente",
      frete_cliente: p.frete_cliente,
      desconto: p.desconto,
      desconto_percentual: p.desconto_percentual,
      descricao: p.descricao,
      itens: p.itens.map((it) => ({
        produto_id: it.produto_id,
        fornecedor_id: it.fornecedor_id,
        quantidade: it.quantidade,
        valor_unitario: it.valor_unitario,
        custo_unitario: it.custo_unitario,
        frete_fornecedor: it.frete_fornecedor,
        num_pedido_fornecedor: it.num_pedido_fornecedor,
        rastreio_fornecedor: it.rastreio_fornecedor,
        observacao: it.observacao,
      })),
    });
    setDialogAberto(true);
  };

  const alternarModoDesconto = (percentual: boolean) => {
    setValue("desconto_percentual", percentual);
    setValue("desconto", 0); // evita reinterpretar um valor de um modo no outro
  };

  // Validação rigorosa de duplicidade: checa em tempo real contra os
  // pedidos já carregados, sem esperar o backend rejeitar ao salvar.
  const numPedidoCliente = watch("num_pedido_cliente");
  const numeroPedidoDuplicado = useMemo(() => {
    const numero = numPedidoCliente?.trim();
    if (!numero) return false;
    // Editando sem alterar o número, ele não conta como duplicidade nova —
    // o app já estava em uso antes dessa validação existir, então pode
    // haver pedidos antigos com números repetidos entre si. Só bloqueia
    // quando o número está de fato sendo alterado para um que já existe.
    if (editando && editando.num_pedido_cliente.trim() === numero) return false;
    return pedidos.some((p) => p.num_pedido_cliente.trim() === numero && p.id !== editando?.id);
  }, [pedidos, numPedidoCliente, editando]);

  const onSubmit = async (values: FormValues) => {
    if (!clienteId) {
      setErroSelecao("Selecione o cliente do pedido.");
      return;
    }
    if (values.itens.some((it) => !it.produto_id)) {
      setErroSelecao("Selecione o produto em todas as linhas do carrinho.");
      return;
    }
    if (numeroPedidoDuplicado) {
      setErroSelecao("Já existe um pedido com esse número — confira antes de salvar.");
      return;
    }
    setErroSelecao("");

    const itens: ItemPedidoInput[] = values.itens.map((it) => ({
      id: 0,
      produto_id: it.produto_id as number,
      fornecedor_id: it.fornecedor_id,
      num_pedido_fornecedor: it.num_pedido_fornecedor,
      rastreio_fornecedor: it.rastreio_fornecedor,
      quantidade: it.quantidade || 1,
      valor_unitario: it.valor_unitario || 0,
      custo_unitario: it.custo_unitario || 0,
      frete_fornecedor: it.frete_fornecedor || 0,
      observacao: it.observacao,
    }));

    const payload: Omit<PedidoInput, "id"> = {
      cliente_id: clienteId,
      num_pedido_cliente: values.num_pedido_cliente,
      rastreio_cliente: values.rastreio_cliente,
      data_pedido: values.data_pedido,
      status: values.status || "pendente",
      frete_cliente: values.frete_cliente || 0,
      desconto: values.desconto || 0,
      desconto_percentual: values.desconto_percentual,
      descricao: values.descricao,
      itens,
    };

    try {
      if (editando) {
        await api.atualizarPedido({ ...payload, id: editando.id });
        toast({ title: "Pedido atualizado", variant: "success" });
      } else {
        await api.criarPedido(payload, lancarNoCaixa);
        toast({
          title: "Pedido registrado",
          description: lancarNoCaixa ? "Resultado lançado no caixa." : undefined,
          variant: "success",
        });
      }
      setDialogAberto(false);
      carregar();
    } catch (err) {
      toast({ title: "Erro ao salvar pedido", description: mensagemErro(err), variant: "error" });
    }
  };

  const confirmarExclusao = async (p: PedidoDetalhado) => {
    try {
      await api.excluirPedido(p.id);
      toast({ title: "Pedido excluído", variant: "success" });
      carregar();
    } catch (err) {
      toast({ title: "Erro ao excluir", description: mensagemErro(err), variant: "error" });
    }
  };

  const w = watch();
  const totaisPrevia = calcularTotais(w.itens || [], w.frete_cliente, w.desconto, w.desconto_percentual);

  const q = busca.trim().toLowerCase();
  const filtrados = q
    ? pedidos.filter(
        (p) =>
          p.cliente_nome.toLowerCase().includes(q) ||
          p.num_pedido_cliente.toLowerCase().includes(q) ||
          p.itens.some((it) => it.produto_nome.toLowerCase().includes(q)),
      )
    : pedidos;

  return (
    <>
      <PageHeader
        title="Pedidos"
        subtitle={`${pedidos.length} pedido(s) registrado(s)`}
        actions={
          <Button onClick={abrirNovo}>
            <Plus /> Novo pedido
          </Button>
        }
      />

      {duplicados.length > 0 && (
        <div className="mb-4 flex items-center justify-between rounded-lg border border-warning/40 bg-warning/5 px-4 py-3">
          <div className="flex items-center gap-2 text-sm">
            <AlertTriangle className="size-4 shrink-0 text-warning" />
            <span>
              Encontramos <strong>{duplicados.length}</strong> pedido(s) com número repetido —
              provavelmente da versão anterior, que só aceitava um produto por pedido.
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={() => setRevisandoDuplicados(true)}>
            Revisar e mesclar
          </Button>
        </div>
      )}

      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por cliente, produto, nº pedido..."
          className="pl-9"
        />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Data</TableHead>
            <TableHead>Cliente</TableHead>
            <TableHead>Itens</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Custo</TableHead>
            <TableHead className="text-right">Lucro</TableHead>
            <TableHead className="text-center">Status</TableHead>
            <TableHead className="text-center">Caixa</TableHead>
            <TableHead className="w-24 text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtrados.length === 0 && (
            <TableRow>
              <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                Nenhum pedido encontrado. Clique em “Novo pedido” para começar.
              </TableCell>
            </TableRow>
          )}
          {filtrados.map((p) => {
            const nomesItens = p.itens.map((it) => it.produto_nome);
            const restantes = nomesItens.length - 2;
            return (
              <TableRow key={p.id}>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {formatDateBR(p.data_pedido)}
                </TableCell>
                <TableCell>
                  <p className="font-medium">{p.cliente_nome}</p>
                  {p.num_pedido_cliente && (
                    <p className="text-xs text-muted-foreground">Nº {p.num_pedido_cliente}</p>
                  )}
                </TableCell>
                <TableCell>
                  <p className="max-w-[220px] truncate">{nomesItens.slice(0, 2).join(", ") || "—"}</p>
                  {restantes > 0 && (
                    <Badge variant="outline" className="mt-1">
                      +{restantes} item(ns)
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-right">{formatBRL(p.valor_total)}</TableCell>
                <TableCell className="text-right text-muted-foreground">
                  {formatBRL(p.custo_total)}
                </TableCell>
                <TableCell className="text-right">
                  <Badge variant={p.lucro >= 0 ? "success" : "destructive"}>
                    {formatBRL(p.lucro)}
                  </Badge>
                </TableCell>
                <TableCell className="text-center">
                  <Badge variant="outline">{p.status || "pendente"}</Badge>
                </TableCell>
                <TableCell className="text-center">
                  {p.no_caixa ? (
                    <Badge variant="default">Lançado</Badge>
                  ) : (
                    <Badge variant="outline">—</Badge>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="icon" onClick={() => abrirEdicao(p)} aria-label="Editar">
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setExcluindo(p)}
                    aria-label="Excluir"
                  >
                    <Trash2 />
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Dialog
        open={dialogAberto}
        onClose={() => setDialogAberto(false)}
        title={editando ? `Editar pedido #${editando.id}` : "Novo pedido"}
        description="Adicione quantos produtos precisar ao carrinho — cada um pode ter seu próprio fornecedor."
        className="max-w-3xl"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label>Cliente *</Label>
              <Combobox
                items={itensClientes}
                value={clienteId}
                onChange={setClienteId}
                placeholder="Selecionar cliente..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pd-data">Data do pedido *</Label>
              <Input id="pd-data" type="date" {...register("data_pedido", { required: true })} />
            </div>
          </div>

          {/* Carrinho de produtos */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Produtos do pedido *</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => append(ITEM_VAZIO)}
              >
                <Plus /> Adicionar produto
              </Button>
            </div>

            {fields.map((field, index) => {
              const item = itensAtuais?.[index];
              const subtotalItem = (item?.valor_unitario || 0) * (item?.quantidade || 0);
              const custoItem =
                (item?.custo_unitario || 0) * (item?.quantidade || 0) + (item?.frete_fornecedor || 0);
              return (
                <div key={field.id} className="rounded-lg border bg-secondary/30 p-3">
                  <div className="flex items-start gap-2">
                    <div className="flex-1 space-y-1.5">
                      <Label>Produto</Label>
                      <Controller
                        name={`itens.${index}.produto_id`}
                        control={control}
                        render={({ field: f }) => (
                          <Combobox
                            items={itensProdutos}
                            value={f.value}
                            onChange={(id) => aoSelecionarProdutoItem(index, id)}
                            placeholder="Selecionar produto..."
                          />
                        )}
                      />
                    </div>
                    <div className="w-20 space-y-1.5">
                      <Label htmlFor={`pd-qtd-${index}`}>Qtd</Label>
                      <Input
                        id={`pd-qtd-${index}`}
                        type="number"
                        min="1"
                        step="1"
                        {...register(`itens.${index}.quantidade`, { valueAsNumber: true })}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="mt-6 text-destructive hover:text-destructive disabled:opacity-30"
                      onClick={() => remove(index)}
                      disabled={fields.length <= 1}
                      aria-label="Remover produto"
                    >
                      <Trash2 />
                    </Button>
                  </div>

                  <div className="mt-3 grid grid-cols-4 gap-3">
                    <div className="space-y-1.5">
                      <Label>Valor unitário</Label>
                      <Controller
                        name={`itens.${index}.valor_unitario`}
                        control={control}
                        render={({ field: f }) => (
                          <CurrencyInput value={f.value} onValueChange={f.onChange} />
                        )}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Custo unitário</Label>
                      <Controller
                        name={`itens.${index}.custo_unitario`}
                        control={control}
                        render={({ field: f }) => (
                          <CurrencyInput value={f.value} onValueChange={f.onChange} />
                        )}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Frete fornecedor</Label>
                      <Controller
                        name={`itens.${index}.frete_fornecedor`}
                        control={control}
                        render={({ field: f }) => (
                          <CurrencyInput value={f.value} onValueChange={f.onChange} />
                        )}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Fornecedor</Label>
                      <Controller
                        name={`itens.${index}.fornecedor_id`}
                        control={control}
                        render={({ field: f }) => (
                          <Combobox
                            items={fornecedoresParaLinha(index)}
                            value={f.value}
                            onChange={f.onChange}
                            placeholder="Selecionar..."
                          />
                        )}
                      />
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label>Nº pedido fornecedor</Label>
                      <Input {...register(`itens.${index}.num_pedido_fornecedor`)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Rastreio fornecedor</Label>
                      <Input {...register(`itens.${index}.rastreio_fornecedor`)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Observação</Label>
                      <Input
                        placeholder="Detalhe do item ou kit..."
                        {...register(`itens.${index}.observacao`)}
                      />
                    </div>
                  </div>

                  <p className="mt-2 text-right text-xs text-muted-foreground">
                    Subtotal {formatBRL(subtotalItem)} · Custo {formatBRL(custoItem)}
                  </p>
                </div>
              );
            })}
          </div>

          {erroSelecao && (
            <p className="flex items-center gap-1.5 text-xs text-destructive">
              <AlertTriangle className="size-3.5 shrink-0" /> {erroSelecao}
            </p>
          )}

          {/* Frete, desconto e resumo do pedido */}
          <div className="rounded-lg border bg-secondary/30 p-4">
            <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Frete e desconto
            </p>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Frete cliente</Label>
                <Controller
                  name="frete_cliente"
                  control={control}
                  render={({ field }) => (
                    <CurrencyInput value={field.value} onValueChange={field.onChange} />
                  )}
                />
              </div>
              <div className="col-span-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label>Desconto</Label>
                  <div className="flex overflow-hidden rounded-md border">
                    <button
                      type="button"
                      onClick={() => alternarModoDesconto(false)}
                      className={`px-2 py-0.5 text-xs ${!w.desconto_percentual ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                    >
                      R$
                    </button>
                    <button
                      type="button"
                      onClick={() => alternarModoDesconto(true)}
                      className={`px-2 py-0.5 text-xs ${w.desconto_percentual ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                    >
                      %
                    </button>
                  </div>
                </div>
                {w.desconto_percentual ? (
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    placeholder="0"
                    {...register("desconto", { valueAsNumber: true, min: 0, max: 100 })}
                  />
                ) : (
                  <Controller
                    name="desconto"
                    control={control}
                    render={({ field }) => (
                      <CurrencyInput value={field.value} onValueChange={field.onChange} />
                    )}
                  />
                )}
              </div>
            </div>

            <div className="mt-4 space-y-1.5 rounded-md bg-background/60 px-4 py-3">
              <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span>Subtotal dos produtos</span>
                <span>{formatBRL(totaisPrevia.subtotal)}</span>
              </div>
              {totaisPrevia.valorDesconto > 0 && (
                <div className="flex items-center justify-between text-sm text-destructive">
                  <span>Desconto</span>
                  <span>− {formatBRL(totaisPrevia.valorDesconto)}</span>
                </div>
              )}
              <div className="flex items-center justify-between border-t pt-1.5 text-sm font-semibold">
                <span>Total do pedido</span>
                <span>{formatBRL(totaisPrevia.valorTotal)}</span>
              </div>
              <div className="flex items-center justify-between pt-1.5 text-sm">
                <span className="text-muted-foreground">Resultado líquido</span>
                <span className={totaisPrevia.lucro >= 0 ? "font-semibold text-success" : "font-semibold text-destructive"}>
                  {formatBRL(totaisPrevia.lucro)}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="pd-num-cli">Nº pedido cliente</Label>
              <Input
                id="pd-num-cli"
                className={numeroPedidoDuplicado ? "border-destructive" : undefined}
                {...register("num_pedido_cliente")}
              />
              {numeroPedidoDuplicado && (
                <p className="flex items-center gap-1 text-xs text-destructive">
                  <AlertTriangle className="size-3 shrink-0" /> Já existe um pedido com esse número.
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pd-rast-cli">Rastreio cliente</Label>
              <Input id="pd-rast-cli" {...register("rastreio_cliente")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pd-status">Status</Label>
              <Select id="pd-status" {...register("status")}>
                {STATUS_OPCOES.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pd-descricao">Descrição do pedido</Label>
            <Textarea
              id="pd-descricao"
              placeholder="Observações gerais sobre o pedido, detalhe de kits, combinações com o cliente..."
              {...register("descricao")}
            />
          </div>

          {!editando && (
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border bg-secondary/30 px-4 py-3">
              <input
                type="checkbox"
                checked={lancarNoCaixa}
                onChange={(e) => setLancarNoCaixa(e.target.checked)}
                className="size-4 accent-[hsl(var(--primary))]"
              />
              <span className="text-sm">
                Lançar resultado líquido no <strong>caixa</strong> ao salvar
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDialogAberto(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting || numeroPedidoDuplicado}>
              {editando ? "Salvar alterações" : "Registrar pedido"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={excluindo !== null}
        onClose={() => setExcluindo(null)}
        onConfirm={() => excluindo && confirmarExclusao(excluindo)}
        title="Excluir pedido"
        message={`Excluir o pedido #${excluindo?.id} de "${excluindo?.cliente_nome}"? Os ${excluindo?.itens.length ?? 0} item(ns) do carrinho e o lançamento vinculado no caixa também serão removidos.`}
      />

      {revisandoDuplicados && duplicados[0] && (
        <MesclarPedidosDialog
          grupo={duplicados[0]}
          restantes={duplicados.length - 1}
          onFechar={() => setRevisandoDuplicados(false)}
          onResolvido={() => {
            setDuplicados((prev) => {
              const restante = prev.slice(1);
              if (restante.length === 0) setRevisandoDuplicados(false);
              return restante;
            });
            carregar();
          }}
        />
      )}
    </>
  );
}
