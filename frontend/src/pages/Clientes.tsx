import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { api, mensagemErro } from "@/lib/api";
import type { Cliente } from "@/types";
import { PageHeader } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

type FormValues = Omit<Cliente, "id">;

const FORM_VAZIO: FormValues = {
  nome: "",
  cep: "",
  rua: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  uf: "",
  cpf: "",
  telefone: "",
};

export function Clientes() {
  const { toast } = useToast();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [busca, setBusca] = useState("");
  const [dialogAberto, setDialogAberto] = useState(false);
  const [editando, setEditando] = useState<Cliente | null>(null);
  const [excluindo, setExcluindo] = useState<Cliente | null>(null);
  const [buscandoCep, setBuscandoCep] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ defaultValues: FORM_VAZIO });

  const carregar = async () => {
    try {
      setClientes(await api.listarClientes());
    } catch (err) {
      toast({ title: "Erro ao carregar clientes", description: mensagemErro(err), variant: "error" });
    }
  };

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Busca gratuita de CEP (ViaCEP, via backend Go): dispara automaticamente
   * quando o campo atinge 8 dígitos e preenche o endereço.
   */
  const aoDigitarCep = async (valor: string) => {
    const digitos = valor.replace(/\D/g, "");
    if (digitos.length !== 8 || buscandoCep) return;
    setBuscandoCep(true);
    try {
      const r = await api.buscarCEP(digitos);
      setValue("rua", r.rua);
      setValue("bairro", r.bairro);
      setValue("cidade", r.cidade);
      setValue("uf", r.uf);
      if (r.complemento && !getValues("complemento")) {
        setValue("complemento", r.complemento);
      }
      setFocus("numero");
    } catch (err) {
      toast({ title: "Busca de CEP", description: mensagemErro(err), variant: "error" });
    } finally {
      setBuscandoCep(false);
    }
  };

  const abrirNovo = () => {
    setEditando(null);
    reset(FORM_VAZIO);
    setDialogAberto(true);
  };

  const abrirEdicao = (c: Cliente) => {
    setEditando(c);
    reset(c);
    setDialogAberto(true);
  };

  const onSubmit = async (values: FormValues) => {
    try {
      if (editando) {
        await api.atualizarCliente({ ...values, id: editando.id });
        toast({ title: "Cliente atualizado", variant: "success" });
      } else {
        await api.criarCliente(values);
        toast({ title: "Cliente cadastrado", variant: "success" });
      }
      setDialogAberto(false);
      carregar();
    } catch (err) {
      toast({ title: "Erro ao salvar", description: mensagemErro(err), variant: "error" });
    }
  };

  const confirmarExclusao = async (c: Cliente) => {
    try {
      await api.excluirCliente(c.id);
      toast({ title: "Cliente excluído", variant: "success" });
      carregar();
    } catch (err) {
      toast({ title: "Erro ao excluir", description: mensagemErro(err), variant: "error" });
    }
  };

  const q = busca.trim().toLowerCase();
  const filtrados = q
    ? clientes.filter(
        (c) =>
          c.nome.toLowerCase().includes(q) ||
          c.cpf.includes(q) ||
          c.telefone.includes(q) ||
          c.cidade.toLowerCase().includes(q),
      )
    : clientes;

  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle={`${clientes.length} cliente(s) cadastrado(s)`}
        actions={
          <Button onClick={abrirNovo}>
            <Plus /> Novo cliente
          </Button>
        }
      />

      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, CPF, telefone ou cidade..."
          className="pl-9"
        />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nome</TableHead>
            <TableHead>CPF</TableHead>
            <TableHead>Telefone</TableHead>
            <TableHead>Endereço</TableHead>
            <TableHead className="w-24 text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtrados.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                Nenhum cliente encontrado.
              </TableCell>
            </TableRow>
          )}
          {filtrados.map((c) => (
            <TableRow key={c.id}>
              <TableCell className="font-medium">{c.nome}</TableCell>
              <TableCell className="text-muted-foreground">{c.cpf || "—"}</TableCell>
              <TableCell className="text-muted-foreground">{c.telefone}</TableCell>
              <TableCell>
                <p className="text-sm">
                  {[
                    [c.rua, c.numero].filter(Boolean).join(", "),
                    c.complemento,
                  ]
                    .filter(Boolean)
                    .join(" — ") || "—"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[c.bairro, [c.cidade, c.uf].filter(Boolean).join("/"), c.cep]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </TableCell>
              <TableCell className="text-right">
                <Button variant="ghost" size="icon" onClick={() => abrirEdicao(c)} aria-label="Editar">
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:text-destructive"
                  onClick={() => setExcluindo(c)}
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
        title={editando ? "Editar cliente" : "Novo cliente"}
        description="Digite o CEP para preencher o endereço automaticamente."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="nome">Nome *</Label>
            <Input id="nome" {...register("nome", { required: "Informe o nome" })} />
            {errors.nome && <p className="text-xs text-destructive">{errors.nome.message}</p>}
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="cep">CEP</Label>
              <div className="relative">
                <Input
                  id="cep"
                  placeholder="00000-000"
                  autoComplete="off"
                  {...register("cep", {
                    onChange: (e) => aoDigitarCep(e.target.value),
                  })}
                />
                {buscandoCep && (
                  <Loader2 className="absolute right-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-primary" />
                )}
              </div>
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="rua">Rua</Label>
              <Input id="rua" {...register("rua")} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="numero">Número</Label>
              <Input id="numero" {...register("numero")} />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="complemento">Complemento</Label>
              <Input
                id="complemento"
                placeholder="Apto, bloco, referência..."
                {...register("complemento")}
              />
            </div>
          </div>

          <div className="grid grid-cols-5 gap-4">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="bairro">Bairro</Label>
              <Input id="bairro" {...register("bairro")} />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="cidade">Cidade</Label>
              <Input id="cidade" {...register("cidade")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="uf">UF</Label>
              <Input id="uf" maxLength={2} placeholder="SP" {...register("uf")} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="cpf">CPF</Label>
              <Input id="cpf" placeholder="000.000.000-00" {...register("cpf")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="telefone">Telefone</Label>
              <Input id="telefone" placeholder="(00) 00000-0000" {...register("telefone")} />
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
        title="Excluir cliente"
        message={`Tem certeza que deseja excluir "${excluindo?.nome}"? Esta ação não pode ser desfeita.`}
      />
    </>
  );
}
