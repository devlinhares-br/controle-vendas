import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { api, mensagemErro } from "@/lib/api";
import type { Fornecedor, ProdutoDetalhado } from "@/types";
import { formatBRL } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Badge } from "@/components/ui/badge";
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
  sku_codigo: string;
  nome: string;
  descricao: string;
  fornecedor_padrao_id: string; // valor do <select>; "" = sem fornecedor
  custo_padrao: number;
  preco_venda_padrao: number;
}

const FORM_VAZIO: FormValues = {
  sku_codigo: "",
  nome: "",
  descricao: "",
  fornecedor_padrao_id: "",
  custo_padrao: 0,
  preco_venda_padrao: 0,
};

export function Produtos() {
  const { toast } = useToast();
  const [produtos, setProdutos] = useState<ProdutoDetalhado[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [busca, setBusca] = useState("");
  const [dialogAberto, setDialogAberto] = useState(false);
  const [editando, setEditando] = useState<ProdutoDetalhado | null>(null);
  const [excluindo, setExcluindo] = useState<ProdutoDetalhado | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ defaultValues: FORM_VAZIO });

  const carregar = async () => {
    try {
      const [prods, forns] = await Promise.all([
        api.listarProdutos(),
        api.listarFornecedores(),
      ]);
      setProdutos(prods);
      setFornecedores(forns);
    } catch (err) {
      toast({ title: "Erro ao carregar produtos", description: mensagemErro(err), variant: "error" });
    }
  };

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const abrirNovo = async () => {
    setEditando(null);
    reset(FORM_VAZIO);
    setDialogAberto(true);
    // Sugere o próximo código sequencial; o campo continua editável.
    try {
      const sugestao = await api.proximoSKU();
      reset({ ...FORM_VAZIO, sku_codigo: sugestao });
    } catch {
      // Falha silenciosa: usuário preenche o SKU manualmente sem sugestão.
    }
  };

  const abrirEdicao = (p: ProdutoDetalhado) => {
    setEditando(p);
    reset({
      sku_codigo: p.sku_codigo,
      nome: p.nome,
      descricao: p.descricao,
      fornecedor_padrao_id: p.fornecedor_padrao_id ? String(p.fornecedor_padrao_id) : "",
      custo_padrao: p.custo_padrao,
      preco_venda_padrao: p.preco_venda_padrao,
    });
    setDialogAberto(true);
  };

  const onSubmit = async (values: FormValues) => {
    const payload = {
      sku_codigo: values.sku_codigo,
      nome: values.nome,
      descricao: values.descricao,
      fornecedor_padrao_id: values.fornecedor_padrao_id
        ? Number(values.fornecedor_padrao_id)
        : null,
      custo_padrao: values.custo_padrao || 0,
      preco_venda_padrao: values.preco_venda_padrao || 0,
    };
    try {
      if (editando) {
        await api.atualizarProduto({ ...payload, id: editando.id });
        toast({ title: "Produto atualizado", variant: "success" });
      } else {
        await api.criarProduto(payload);
        toast({ title: "Produto cadastrado", variant: "success" });
      }
      setDialogAberto(false);
      carregar();
    } catch (err) {
      toast({ title: "Erro ao salvar", description: mensagemErro(err), variant: "error" });
    }
  };

  const confirmarExclusao = async (p: ProdutoDetalhado) => {
    try {
      await api.excluirProduto(p.id);
      toast({ title: "Produto excluído", variant: "success" });
      carregar();
    } catch (err) {
      toast({ title: "Erro ao excluir", description: mensagemErro(err), variant: "error" });
    }
  };

  const margem = (p: ProdutoDetalhado) =>
    p.custo_padrao > 0
      ? ((p.preco_venda_padrao - p.custo_padrao) / p.custo_padrao) * 100
      : null;

  const q = busca.trim().toLowerCase();
  const filtrados = q
    ? produtos.filter(
        (p) =>
          p.nome.toLowerCase().includes(q) ||
          p.sku_codigo.toLowerCase().includes(q) ||
          p.fornecedor_nome.toLowerCase().includes(q),
      )
    : produtos;

  return (
    <>
      <PageHeader
        title="Produtos"
        subtitle={`${produtos.length} produto(s) no catálogo`}
        actions={
          <Button onClick={abrirNovo}>
            <Plus /> Novo produto
          </Button>
        }
      />

      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, SKU ou fornecedor..."
          className="pl-9"
        />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>SKU</TableHead>
            <TableHead>Produto</TableHead>
            <TableHead>Fornecedor padrão</TableHead>
            <TableHead className="text-right">Custo</TableHead>
            <TableHead className="text-right">Preço venda</TableHead>
            <TableHead className="text-right">Margem</TableHead>
            <TableHead className="w-24 text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtrados.length === 0 && (
            <TableRow>
              <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                Nenhum produto encontrado.
              </TableCell>
            </TableRow>
          )}
          {filtrados.map((p) => {
            const m = margem(p);
            return (
              <TableRow key={p.id}>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  {p.sku_codigo || "—"}
                </TableCell>
                <TableCell className="font-medium">{p.nome}</TableCell>
                <TableCell className="text-muted-foreground">
                  {p.fornecedor_nome || "—"}
                </TableCell>
                <TableCell className="text-right text-muted-foreground">
                  {formatBRL(p.custo_padrao)}
                </TableCell>
                <TableCell className="text-right font-medium">
                  {formatBRL(p.preco_venda_padrao)}
                </TableCell>
                <TableCell className="text-right">
                  {m === null ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <Badge variant={m >= 0 ? "success" : "destructive"}>
                      {m.toFixed(0)}%
                    </Badge>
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
        title={editando ? "Editar produto" : "Novo produto"}
        description="Custo e preço padrão preenchem automaticamente os novos pedidos."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="p-sku">SKU / Código</Label>
              <Input id="p-sku" placeholder="ABC-001" {...register("sku_codigo")} />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="p-nome">Nome *</Label>
              <Input id="p-nome" {...register("nome", { required: "Informe o nome" })} />
              {errors.nome && <p className="text-xs text-destructive">{errors.nome.message}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="p-descricao">Descrição</Label>
            <Textarea id="p-descricao" {...register("descricao")} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="p-fornecedor">Fornecedor padrão</Label>
            <Select id="p-fornecedor" {...register("fornecedor_padrao_id")}>
              <option value="">Sem fornecedor padrão</option>
              {fornecedores
                .filter((f) => f.ativo || f.id === editando?.fornecedor_padrao_id)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="p-custo">Custo padrão</Label>
              <Controller
                name="custo_padrao"
                control={control}
                render={({ field }) => (
                  <CurrencyInput id="p-custo" value={field.value} onValueChange={field.onChange} />
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-preco">Preço de venda padrão</Label>
              <Controller
                name="preco_venda_padrao"
                control={control}
                render={({ field }) => (
                  <CurrencyInput id="p-preco" value={field.value} onValueChange={field.onChange} />
                )}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDialogAberto(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {editando ? "Salvar alterações" : "Cadastrar"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={excluindo !== null}
        onClose={() => setExcluindo(null)}
        onConfirm={() => excluindo && confirmarExclusao(excluindo)}
        title="Excluir produto"
        message={`Tem certeza que deseja excluir "${excluindo?.nome}"?`}
      />
    </>
  );
}
