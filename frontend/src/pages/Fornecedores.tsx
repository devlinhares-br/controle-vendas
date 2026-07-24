import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Ban, ExternalLink, Pencil, Plus, RotateCcw, Search } from "lucide-react";
import { api, mensagemErro } from "@/lib/api";
import { abrirLink } from "@/lib/utils";
import type { Fornecedor } from "@/types";
import { PageHeader } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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

type FormValues = Omit<Fornecedor, "id">;
const FORM_VAZIO: FormValues = {
  nome: "",
  telefone: "",
  link_loja: "",
  detalhes: "",
  cep: "",
  rua: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  uf: "",
  ativo: true,
};

export function Fornecedores() {
  const { toast } = useToast();
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [busca, setBusca] = useState("");
  const [dialogAberto, setDialogAberto] = useState(false);
  const [editando, setEditando] = useState<Fornecedor | null>(null);
  const [desativando, setDesativando] = useState<Fornecedor | null>(null);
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

  const carregar = async () => {
    try {
      setFornecedores(await api.listarFornecedores());
    } catch (err) {
      toast({ title: "Erro ao carregar fornecedores", description: mensagemErro(err), variant: "error" });
    }
  };

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const abrirNovo = () => {
    setEditando(null);
    reset(FORM_VAZIO);
    setDialogAberto(true);
  };

  const abrirEdicao = (f: Fornecedor) => {
    setEditando(f);
    reset(f);
    setDialogAberto(true);
  };

  const onSubmit = async (values: FormValues) => {
    try {
      if (editando) {
        await api.atualizarFornecedor({ ...values, id: editando.id });
        toast({ title: "Fornecedor atualizado", variant: "success" });
      } else {
        await api.criarFornecedor(values);
        toast({ title: "Fornecedor cadastrado", variant: "success" });
      }
      setDialogAberto(false);
      carregar();
    } catch (err) {
      toast({ title: "Erro ao salvar", description: mensagemErro(err), variant: "error" });
    }
  };

  const definirAtivo = async (f: Fornecedor, ativo: boolean) => {
    try {
      await api.definirFornecedorAtivo(f.id, ativo);
      toast({
        title: ativo ? "Fornecedor reativado" : "Fornecedor desativado",
        description: ativo
          ? undefined
          : "Ele deixa de aparecer nos formulários, mas o histórico é mantido.",
        variant: "success",
      });
      carregar();
    } catch (err) {
      toast({ title: "Erro ao atualizar", description: mensagemErro(err), variant: "error" });
    }
  };

  const q = busca.trim().toLowerCase();
  const filtrados = q
    ? fornecedores.filter(
        (f) =>
          f.nome.toLowerCase().includes(q) ||
          f.telefone.includes(q) ||
          f.detalhes.toLowerCase().includes(q),
      )
    : fornecedores;

  return (
    <>
      <PageHeader
        title="Fornecedores"
        subtitle={`${fornecedores.filter((f) => f.ativo).length} ativo(s) · ${fornecedores.length} cadastrado(s)`}
        actions={
          <Button onClick={abrirNovo}>
            <Plus /> Novo fornecedor
          </Button>
        }
      />

      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar fornecedor..."
          className="pl-9"
        />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nome</TableHead>
            <TableHead>Telefone</TableHead>
            <TableHead>Loja</TableHead>
            <TableHead>Detalhes</TableHead>
            <TableHead className="w-24 text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtrados.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                Nenhum fornecedor encontrado.
              </TableCell>
            </TableRow>
          )}
          {filtrados.map((f) => (
            <TableRow key={f.id} className={f.ativo ? undefined : "opacity-60"}>
              <TableCell className="font-medium">
                <span className="flex items-center gap-2">
                  {f.nome}
                  {!f.ativo && <Badge variant="outline">Inativo</Badge>}
                </span>
              </TableCell>
              <TableCell className="text-muted-foreground">{f.telefone}</TableCell>
              <TableCell>
                {f.link_loja ? (
                  <button
                    type="button"
                    onClick={() => abrirLink(f.link_loja)}
                    className="inline-flex max-w-52 items-center gap-1 text-sm text-primary hover:underline"
                    title={f.link_loja}
                  >
                    <ExternalLink className="size-3.5 shrink-0" />
                    <span className="truncate">
                      {f.link_loja.replace(/^https?:\/\//i, "")}
                    </span>
                  </button>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="max-w-md truncate text-muted-foreground">
                {f.detalhes}
              </TableCell>
              <TableCell className="text-right">
                <Button variant="ghost" size="icon" onClick={() => abrirEdicao(f)} aria-label="Editar">
                  <Pencil />
                </Button>
                {f.ativo ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setDesativando(f)}
                    aria-label="Desativar"
                    title="Desativar fornecedor"
                  >
                    <Ban />
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-primary hover:text-primary"
                    onClick={() => definirAtivo(f, true)}
                    aria-label="Reativar"
                    title="Reativar fornecedor"
                  >
                    <RotateCcw />
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog
        open={dialogAberto}
        onClose={() => setDialogAberto(false)}
        title={editando ? "Editar fornecedor" : "Novo fornecedor"}
        description="Fornecedores de onde os produtos são comprados."
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="f-nome">Nome *</Label>
            <Input id="f-nome" {...register("nome", { required: "Informe o nome" })} />
            {errors.nome && <p className="text-xs text-destructive">{errors.nome.message}</p>}
          </div>

          <div className="max-w-[220px] space-y-1.5">
            <Label htmlFor="f-telefone">Telefone</Label>
            <Input id="f-telefone" placeholder="(00) 00000-0000" {...register("telefone")} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="f-link">Link da loja</Label>
            <Input
              id="f-link"
              placeholder="https://linkdaloja.com.br/"
              {...register("link_loja")}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="f-cep">CEP</Label>
              <Input
                id="f-cep"
                placeholder="00000-000"
                {...register("cep", {
                  onChange: (e) => aoDigitarCep(e.target.value),
                })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-cidade">Cidade / UF</Label>
              <div className="flex gap-2">
                <Input id="f-cidade" placeholder="Cidade" {...register("cidade")} />
                <Input
                  id="f-uf"
                  placeholder="UF"
                  maxLength={2}
                  className="w-16 uppercase"
                  {...register("uf")}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-[1fr_100px] gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="f-rua">Rua/Logradouro</Label>
              <Input id="f-rua" placeholder="Nome da rua" {...register("rua")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-numero">Número</Label>
              <Input id="f-numero" {...register("numero")} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="f-bairro">Bairro</Label>
              <Input id="f-bairro" {...register("bairro")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-complemento">Complemento</Label>
              <Input id="f-complemento" {...register("complemento")} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="f-detalhes">Detalhes</Label>
            <Textarea
              id="f-detalhes"
              placeholder="Prazo de envio, condições, observações..."
              {...register("detalhes")}
            />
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
        open={desativando !== null}
        onClose={() => setDesativando(null)}
        onConfirm={() => desativando && definirAtivo(desativando, false)}
        title="Desativar fornecedor"
        message={`Desativar "${desativando?.nome}"? Ele deixará de aparecer ao lançar pedidos e orçamentos, mas o histórico existente é preservado. Você pode reativá-lo quando quiser.`}
        confirmLabel="Desativar"
      />
    </>
  );
}
