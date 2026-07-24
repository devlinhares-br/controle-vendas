import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  ArrowDownRight,
  ArrowUpRight,
  Link2,
  Plus,
  Trash2,
  Wallet,
} from "lucide-react";
import { api, mensagemErro } from "@/lib/api";
import type { MovimentoCaixa, TipoMovimento } from "@/types";
import { formatBRL, formatDateBR, hojeISO } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
  tipo: TipoMovimento;
  data: string;
  descricao: string;
  valor: number;
}

export function Caixa() {
  const { toast } = useToast();
  const [movimentos, setMovimentos] = useState<MovimentoCaixa[]>([]);
  const [saldo, setSaldo] = useState(0);
  const [dialogAberto, setDialogAberto] = useState(false);
  const [excluindo, setExcluindo] = useState<MovimentoCaixa | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    defaultValues: { tipo: "entrada", data: hojeISO(), descricao: "", valor: 0 },
  });

  const carregar = async () => {
    try {
      const [movs, s] = await Promise.all([
        api.listarMovimentosCaixa(),
        api.saldoCaixa(),
      ]);
      setMovimentos(movs);
      setSaldo(s);
    } catch (err) {
      toast({ title: "Erro ao carregar o caixa", description: mensagemErro(err), variant: "error" });
    }
  };

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const abrirNovo = () => {
    reset({ tipo: "entrada", data: hojeISO(), descricao: "", valor: 0 });
    setDialogAberto(true);
  };

  const onSubmit = async (values: FormValues) => {
    try {
      await api.criarMovimentoCaixa({
        tipo: values.tipo,
        data: values.data,
        descricao: values.descricao,
        valor: values.valor,
        pedido_id: null,
      });
      toast({ title: "Movimento registrado", variant: "success" });
      setDialogAberto(false);
      carregar();
    } catch (err) {
      toast({ title: "Erro ao salvar", description: mensagemErro(err), variant: "error" });
    }
  };

  const confirmarExclusao = async (m: MovimentoCaixa) => {
    try {
      await api.excluirMovimentoCaixa(m.id);
      toast({ title: "Movimento excluído", variant: "success" });
      carregar();
    } catch (err) {
      toast({ title: "Erro ao excluir", description: mensagemErro(err), variant: "error" });
    }
  };

  const entradas = movimentos
    .filter((m) => m.tipo === "entrada")
    .reduce((acc, m) => acc + m.valor, 0);
  const saidas = movimentos
    .filter((m) => m.tipo === "saida")
    .reduce((acc, m) => acc + m.valor, 0);

  return (
    <>
      <PageHeader
        title="Caixa"
        subtitle="Fluxo de entradas e saídas"
        actions={
          <Button onClick={abrirNovo}>
            <Plus /> Novo lançamento
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-3 gap-4">
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="flex items-center gap-3 p-5">
            <div className="flex size-10 items-center justify-center rounded-md bg-primary/15">
              <Wallet className="size-5 text-primary" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Saldo atual
              </p>
              <p className="text-xl font-semibold text-primary">{formatBRL(saldo)}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-5">
            <div className="flex size-10 items-center justify-center rounded-md bg-secondary">
              <ArrowUpRight className="size-5 text-success" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Total de entradas
              </p>
              <p className="text-xl font-semibold">{formatBRL(entradas)}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-5">
            <div className="flex size-10 items-center justify-center rounded-md bg-secondary">
              <ArrowDownRight className="size-5 text-destructive" />
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Total de saídas
              </p>
              <p className="text-xl font-semibold">{formatBRL(saidas)}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Data</TableHead>
            <TableHead>Tipo</TableHead>
            <TableHead>Descrição</TableHead>
            <TableHead className="text-right">Valor</TableHead>
            <TableHead className="w-16 text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {movimentos.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                Nenhum movimento registrado.
              </TableCell>
            </TableRow>
          )}
          {movimentos.map((m) => (
            <TableRow key={m.id}>
              <TableCell className="whitespace-nowrap text-muted-foreground">
                {formatDateBR(m.data)}
              </TableCell>
              <TableCell>
                <Badge variant={m.tipo === "entrada" ? "success" : "destructive"}>
                  {m.tipo === "entrada" ? "Entrada" : "Saída"}
                </Badge>
              </TableCell>
              <TableCell>
                <span className="flex items-center gap-2">
                  {m.descricao || "—"}
                  {m.pedido_id !== null && (
                    <Badge variant="outline" className="gap-1">
                      <Link2 className="size-3" /> Pedido #{m.pedido_id}
                    </Badge>
                  )}
                </span>
              </TableCell>
              <TableCell
                className={
                  "text-right font-medium " +
                  (m.tipo === "entrada" ? "text-success" : "text-destructive")
                }
              >
                {m.tipo === "entrada" ? "+" : "−"} {formatBRL(m.valor)}
              </TableCell>
              <TableCell className="text-right">
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:text-destructive"
                  onClick={() => setExcluindo(m)}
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
        title="Novo lançamento"
        description="Movimentos avulsos entram no cálculo do lucro real do mês."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="cx-tipo">Tipo</Label>
              <Select id="cx-tipo" {...register("tipo")}>
                <option value="entrada">Entrada</option>
                <option value="saida">Saída</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cx-data">Data</Label>
              <Input id="cx-data" type="date" {...register("data", { required: true })} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cx-descricao">Descrição</Label>
            <Input
              id="cx-descricao"
              placeholder="Embalagens, etiquetas, taxa..."
              {...register("descricao")}
            />
          </div>

          <div className="max-w-[200px] space-y-1.5">
            <Label htmlFor="cx-valor">Valor *</Label>
            <Controller
              name="valor"
              control={control}
              rules={{
                validate: (v) => v > 0 || "O valor deve ser maior que zero",
              }}
              render={({ field }) => (
                <CurrencyInput
                  id="cx-valor"
                  value={field.value}
                  onValueChange={field.onChange}
                />
              )}
            />
            {errors.valor && <p className="text-xs text-destructive">{errors.valor.message}</p>}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDialogAberto(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              Registrar
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={excluindo !== null}
        onClose={() => setExcluindo(null)}
        onConfirm={() => excluindo && confirmarExclusao(excluindo)}
        title="Excluir movimento"
        message={`Excluir o movimento de ${formatBRL(excluindo?.valor ?? 0)}${excluindo?.pedido_id ? " (vinculado a um pedido)" : ""}?`}
      />
    </>
  );
}
