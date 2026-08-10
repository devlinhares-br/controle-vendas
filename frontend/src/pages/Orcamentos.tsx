import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pencil, Plus, Search, Trash2, ArrowRightLeft } from "lucide-react";
import { api, mensagemErro } from "@/lib/api";
import type {
  Cliente,
  Fornecedor,
  ItemPedidoInput,
  OrcamentoDetalhado,
  PedidoInput,
  ProdutoDetalhado,
} from "@/types";
import { formatBRL, formatDateBR, hojeISO } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

interface FormValues {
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
  observacao: string;
}

const FORM_VAZIO: FormValues = {
  num_pedido_cliente: "",
  num_pedido_fornecedor: "",
  rastreio_cliente: "",
  rastreio_fornecedor: "",
  quantidade: 1,
  valor_venda: 0,
  frete_cliente: 0,
  custo_fornecedor: 0,
  frete_fornecedor: 0,
  data_orcamento: hojeISO(),
  observacao: "",
};

export function Orcamentos() {
  const { toast } = useToast();
  const [orcamentos, setOrcamentos] = useState<OrcamentoDetalhado[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [produtos, setProdutos] = useState<ProdutoDetalhado[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [busca, setBusca] = useState("");

  const [dialogAberto, setDialogAberto] = useState(false);
  const [editando, setEditando] = useState<OrcamentoDetalhado | null>(null);
  const [excluindo, setExcluindo] = useState<OrcamentoDetalhado | null>(null);

  // Controle do modal de Transformar em Pedido
  const [transformando, setTransformando] = useState<OrcamentoDetalhado | null>(null);

  const [clienteId, setClienteId] = useState<number | null>(null);
  const [produtoId, setProdutoId] = useState<number | null>(null);
  const [fornecedorId, setFornecedorId] = useState<number | null>(null);
  const [lancarNoCaixa, setLancarNoCaixa] = useState(true);
  const [erroSelecao, setErroSelecao] = useState("");

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    watch,
    control,
    formState: { isSubmitting },
  } = useForm<FormValues>({ defaultValues: FORM_VAZIO });

  const carregar = async () => {
    try {
      const [orcs, clis, prods, forns] = await Promise.all([
        api.listarOrcamentos(),
        api.listarClientes(),
        api.listarProdutos(),
        api.listarFornecedores(),
      ]);
      setOrcamentos(orcs);
      setClientes(clis);
      setProdutos(prods);
      setFornecedores(forns);
    } catch (err) {
      toast({ title: "Erro ao carregar orçamentos", description: mensagemErro(err), variant: "error" });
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
  // Fornecedores desativados ficam fora da lista, exceto o já selecionado
  // (para não sumir ao editar um orçamento antigo).
  const itensFornecedores = useMemo(
    () =>
      fornecedores
        .filter((f) => f.ativo || f.id === fornecedorId)
        .map((f) => ({ value: f.id, label: f.nome })),
    [fornecedores, fornecedorId],
  );

  const aoSelecionarProduto = (id: number) => {
    setProdutoId(id);
    const produto = produtos.find((p) => p.id === id);
    if (!produto) return;
    const qtd = getValues("quantidade") || 1;
    setValue("valor_venda", round2(produto.preco_venda_padrao * qtd));
    setValue("custo_fornecedor", round2(produto.custo_padrao * qtd));
    if (produto.fornecedor_padrao_id) {
      setFornecedorId(produto.fornecedor_padrao_id);
    }
  };

  const aoMudarQuantidade = (qtd: number) => {
    const produto = produtos.find((p) => p.id === produtoId);
    if (!produto || !qtd || qtd < 1) return;
    setValue("valor_venda", round2(produto.preco_venda_padrao * qtd));
    setValue("custo_fornecedor", round2(produto.custo_padrao * qtd));
  };

  const abrirNovo = async () => {
    setEditando(null);
    setTransformando(null);
    setClienteId(null);
    setProdutoId(null);
    setFornecedorId(null);
    setLancarNoCaixa(true);
    setErroSelecao("");
    reset({ ...FORM_VAZIO, data_orcamento: hojeISO() });
    setDialogAberto(true);
    // Sugere o próximo número (compartilhado com Pedidos); o campo
    // continua editável, útil para colar o número real do Shopee depois.
    try {
      const sugestao = await api.proximoNumeroPedido();
      reset({ ...FORM_VAZIO, data_orcamento: hojeISO(), num_pedido_cliente: sugestao });
    } catch {
      // Falha silenciosa: usuário preenche o número manualmente sem sugestão.
    }
  };

  const abrirEdicao = (o: OrcamentoDetalhado) => {
    setEditando(o);
    setTransformando(null);
    setClienteId(o.cliente_id);
    setProdutoId(o.produto_id);
    setFornecedorId(o.fornecedor_id);
    setErroSelecao("");
    reset({
      num_pedido_cliente: o.num_pedido_cliente,
      num_pedido_fornecedor: o.num_pedido_fornecedor,
      rastreio_cliente: o.rastreio_cliente,
      rastreio_fornecedor: o.rastreio_fornecedor,
      quantidade: o.quantidade,
      valor_venda: o.valor_venda,
      frete_cliente: o.frete_cliente,
      custo_fornecedor: o.custo_fornecedor,
      frete_fornecedor: o.frete_fornecedor,
      data_orcamento: o.data_orcamento,
      observacao: o.observacao,
    });
    setDialogAberto(true);
  };

  const abrirTransformacao = (o: OrcamentoDetalhado) => {
    setEditando(null);
    setTransformando(o);
    setClienteId(o.cliente_id);
    setProdutoId(o.produto_id);
    setFornecedorId(o.fornecedor_id);
    setLancarNoCaixa(true);
    setErroSelecao("");
    reset({
      num_pedido_cliente: o.num_pedido_cliente,
      num_pedido_fornecedor: o.num_pedido_fornecedor,
      rastreio_cliente: o.rastreio_cliente,
      rastreio_fornecedor: o.rastreio_fornecedor,
      quantidade: o.quantidade,
      valor_venda: o.valor_venda,
      frete_cliente: o.frete_cliente,
      custo_fornecedor: o.custo_fornecedor,
      frete_fornecedor: o.frete_fornecedor,
      data_orcamento: hojeISO(), // sugere o dia atual para a conversão
      observacao: o.observacao,
    });
    setDialogAberto(true);
  };

  const onSubmit = async (values: FormValues) => {
    if (!clienteId || !produtoId) {
      setErroSelecao("Selecione o cliente e o produto do orçamento.");
      return;
    }
    setErroSelecao("");

    if (transformando) {
      // O orçamento guarda totais (1 produto); o pedido guarda valores
      // unitários por item — divide pela quantidade na conversão.
      const quantidade = values.quantidade || 1;
      const item: ItemPedidoInput = {
        id: 0,
        produto_id: produtoId,
        fornecedor_id: fornecedorId,
        num_pedido_fornecedor: values.num_pedido_fornecedor,
        rastreio_fornecedor: values.rastreio_fornecedor,
        quantidade,
        valor_unitario: (values.valor_venda || 0) / quantidade,
        custo_unitario: (values.custo_fornecedor || 0) / quantidade,
        frete_fornecedor: values.frete_fornecedor || 0,
        observacao: "",
      };
      const payloadPedido: Omit<PedidoInput, "id"> = {
        cliente_id: clienteId,
        num_pedido_cliente: values.num_pedido_cliente,
        rastreio_cliente: values.rastreio_cliente,
        data_pedido: values.data_orcamento,
        status: "pendente",
        frete_cliente: values.frete_cliente || 0,
        desconto: 0,
        desconto_percentual: false,
        // A descrição do orçamento (produto único) vira a descrição do
        // cabeçalho do pedido — não faz sentido duplicá-la no item.
        descricao: values.observacao,
        itens: [item],
      };
      try {
        await api.transformarOrcamentoEmPedido(transformando.id, payloadPedido, lancarNoCaixa);
        toast({
          title: "Orçamento transformado em pedido",
          description: lancarNoCaixa ? "Resultado lançado no caixa." : undefined,
          variant: "success",
        });
        setDialogAberto(false);
        carregar();
      } catch (err) {
        toast({ title: "Erro ao salvar", description: mensagemErro(err), variant: "error" });
      }
      return;
    }

    const payloadOrcamento = {
      cliente_id: clienteId,
      produto_id: produtoId,
      fornecedor_id: fornecedorId,
      num_pedido_cliente: values.num_pedido_cliente,
      num_pedido_fornecedor: values.num_pedido_fornecedor,
      rastreio_cliente: values.rastreio_cliente,
      rastreio_fornecedor: values.rastreio_fornecedor,
      quantidade: values.quantidade || 1,
      valor_venda: values.valor_venda || 0,
      frete_cliente: values.frete_cliente || 0,
      custo_fornecedor: values.custo_fornecedor || 0,
      frete_fornecedor: values.frete_fornecedor || 0,
      data_orcamento: values.data_orcamento,
      observacao: values.observacao,
    };

    try {
      if (editando) {
        await api.atualizarOrcamento({ ...payloadOrcamento, id: editando.id });
        toast({ title: "Orçamento atualizado", variant: "success" });
      } else {
        await api.criarOrcamento(payloadOrcamento);
        toast({ title: "Orçamento registrado", variant: "success" });
      }
      setDialogAberto(false);
      carregar();
    } catch (err) {
      toast({ title: "Erro ao salvar", description: mensagemErro(err), variant: "error" });
    }
  };

  const confirmarExclusao = async (o: OrcamentoDetalhado) => {
    try {
      await api.excluirOrcamento(o.id);
      toast({ title: "Orçamento excluído", variant: "success" });
      carregar();
    } catch (err) {
      toast({ title: "Erro ao excluir", description: mensagemErro(err), variant: "error" });
    }
  };

  const w = watch();
  const lucroPrevia =
    (w.valor_venda || 0) + (w.frete_cliente || 0) -
    (w.custo_fornecedor || 0) - (w.frete_fornecedor || 0);

  const q = busca.trim().toLowerCase();
  const filtrados = q
    ? orcamentos.filter(
        (o) =>
          o.cliente_nome.toLowerCase().includes(q) ||
          o.produto_nome.toLowerCase().includes(q) ||
          o.num_pedido_cliente.toLowerCase().includes(q),
      )
    : orcamentos;

  return (
    <>
      <PageHeader
        title="Orçamentos"
        subtitle={`${orcamentos.length} orçamento(s) pendente(s)`}
        actions={
          <Button onClick={abrirNovo}>
            <Plus /> Novo orçamento
          </Button>
        }
      />

      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por cliente, produto, nº orçamento..."
          className="pl-9"
        />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Data</TableHead>
            <TableHead>Cliente</TableHead>
            <TableHead>Produto</TableHead>
            <TableHead className="text-center">Qtd</TableHead>
            <TableHead className="text-right">Venda + frete</TableHead>
            <TableHead className="text-right">Custo total</TableHead>
            <TableHead className="text-right">Previsão Lucro</TableHead>
            <TableHead className="w-32 text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtrados.length === 0 && (
            <TableRow>
              <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                Nenhum orçamento pendente.
              </TableCell>
            </TableRow>
          )}
          {filtrados.map((o) => (
            <TableRow key={o.id}>
              <TableCell className="whitespace-nowrap text-muted-foreground">
                {formatDateBR(o.data_orcamento)}
              </TableCell>
              <TableCell>
                <p className="font-medium">{o.cliente_nome}</p>
                {o.num_pedido_cliente && (
                  <p className="text-xs text-muted-foreground">
                    Nº {o.num_pedido_cliente}
                  </p>
                )}
              </TableCell>
              <TableCell>
                <p>{o.produto_nome}</p>
              </TableCell>
              <TableCell className="text-center text-muted-foreground">
                {o.quantidade}
              </TableCell>
              <TableCell className="text-right">
                {formatBRL(o.valor_venda + o.frete_cliente)}
              </TableCell>
              <TableCell className="text-right text-muted-foreground">
                {formatBRL(o.custo_fornecedor + o.frete_fornecedor)}
              </TableCell>
              <TableCell className="text-right">
                <Badge variant={o.lucro >= 0 ? "success" : "destructive"}>
                  {formatBRL(o.lucro)}
                </Badge>
              </TableCell>
              <TableCell className="text-right">
                <Button variant="ghost" size="icon" title="Transformar em Pedido" onClick={() => abrirTransformacao(o)}>
                  <ArrowRightLeft className="text-primary" />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => abrirEdicao(o)} aria-label="Editar">
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:text-destructive"
                  onClick={() => setExcluindo(o)}
                  aria-label="Excluir"
                >
                  <Trash2 />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog
        open={dialogAberto}
        onClose={() => setDialogAberto(false)}
        title={
          transformando ? "Transformar Orçamento em Pedido" :
          editando ? `Editar orçamento #${editando.id}` : "Novo orçamento"
        }
        description={
            transformando ? "Confirme ou ajuste os dados antes de gerar o pedido." :
            "Selecione o produto para preencher custo, preço e fornecedor automaticamente."
        }
        className="max-w-2xl"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Cliente *</Label>
              <Combobox
                items={itensClientes}
                value={clienteId}
                onChange={setClienteId}
                placeholder="Selecionar cliente..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Produto *</Label>
              <Combobox
                items={itensProdutos}
                value={produtoId}
                onChange={aoSelecionarProduto}
                placeholder="Selecionar produto..."
              />
            </div>
          </div>
          {erroSelecao && <p className="text-xs text-destructive">{erroSelecao}</p>}

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label>Fornecedor</Label>
              <Combobox
                items={itensFornecedores}
                value={fornecedorId}
                onChange={setFornecedorId}
                placeholder="Selecionar..."
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="o-qtd">Quantidade *</Label>
              <Input
                id="o-qtd"
                type="number"
                min="1"
                step="1"
                {...register("quantidade", {
                  valueAsNumber: true,
                  onChange: (e) => aoMudarQuantidade(Number(e.target.value)),
                })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="o-data">{transformando ? "Data do Pedido *" : "Data do Orçamento *"}</Label>
              <Input
                id="o-data"
                type="date"
                {...register("data_orcamento", { required: true })}
              />
            </div>
          </div>

          <div className="rounded-lg border bg-secondary/30 p-4">
            <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Valores (R$)
            </p>
            <div className="grid grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="o-venda">Valor venda</Label>
                <Controller
                  name="valor_venda"
                  control={control}
                  render={({ field }) => (
                    <CurrencyInput id="o-venda" value={field.value} onValueChange={field.onChange} />
                  )}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="o-frete-cli">Frete cliente</Label>
                <Controller
                  name="frete_cliente"
                  control={control}
                  render={({ field }) => (
                    <CurrencyInput id="o-frete-cli" value={field.value} onValueChange={field.onChange} />
                  )}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="o-custo">Custo fornecedor</Label>
                <Controller
                  name="custo_fornecedor"
                  control={control}
                  render={({ field }) => (
                    <CurrencyInput id="o-custo" value={field.value} onValueChange={field.onChange} />
                  )}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="o-frete-forn">Frete fornecedor</Label>
                <Controller
                  name="frete_fornecedor"
                  control={control}
                  render={({ field }) => (
                    <CurrencyInput id="o-frete-forn" value={field.value} onValueChange={field.onChange} />
                  )}
                />
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between rounded-md bg-background/60 px-4 py-2.5">
              <span className="text-sm text-muted-foreground">Resultado líquido</span>
              <span
                className={
                  "text-sm font-semibold " +
                  (lucroPrevia >= 0 ? "text-success" : "text-destructive")
                }
              >
                {formatBRL(lucroPrevia)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="o-num-cli">Nº pedido cliente</Label>
              <Input id="o-num-cli" {...register("num_pedido_cliente")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="o-num-forn">Nº pedido fornecedor</Label>
              <Input id="o-num-forn" {...register("num_pedido_fornecedor")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="o-rast-cli">Rastreio cliente</Label>
              <Input id="o-rast-cli" {...register("rastreio_cliente")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="o-rast-forn">Rastreio fornecedor</Label>
              <Input id="o-rast-forn" {...register("rastreio_fornecedor")} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="o-observacao">Descrição do pedido</Label>
            <Textarea
              id="o-observacao"
              placeholder="Detalhe de itens avulsos, conteúdo de kits, observações gerais..."
              {...register("observacao")}
            />
          </div>

          {transformando && (
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border bg-secondary/30 px-4 py-3">
              <input
                type="checkbox"
                checked={lancarNoCaixa}
                onChange={(e) => setLancarNoCaixa(e.target.checked)}
                className="size-4 accent-[hsl(var(--primary))]"
              />
              <span className="text-sm">
                Lançar resultado líquido no <strong>caixa</strong> ao registrar pedido
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDialogAberto(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {transformando ? "Registrar Pedido" : editando ? "Salvar alterações" : "Registrar orçamento"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={excluindo !== null}
        onClose={() => setExcluindo(null)}
        onConfirm={() => excluindo && confirmarExclusao(excluindo)}
        title="Excluir orçamento"
        message={`Excluir o orçamento de "${excluindo?.produto_nome}" para "${excluindo?.cliente_nome}"?`}
      />
    </>
  );
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
