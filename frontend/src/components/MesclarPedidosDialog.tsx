import { useEffect, useState } from "react";
import { GitMerge } from "lucide-react";
import { api, mensagemErro } from "@/lib/api";
import type { GrupoPedidosDuplicados, PedidoInput } from "@/types";
import { formatBRL, hojeISO } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

const STATUS_OPCOES = [
  "pendente",
  "enviado para o fornecedor",
  "enviado pelo fornecedor",
  "entregue pelo fornecedor",
  "enviado para cliente",
  "entregue",
];

interface Props {
  grupo: GrupoPedidosDuplicados;
  restantes: number;
  onFechar: () => void;
  onResolvido: () => void;
}

/**
 * Revisão de um grupo de pedidos duplicados antes de mesclar: mostra os
 * itens combinados e deixa o usuário confirmar/ajustar os dados do
 * cabeçalho (frete, desconto herdado não existe aqui de propósito — o
 * usuário revisa manualmente) antes de confirmar a fusão em um só pedido.
 */
export function MesclarPedidosDialog({ grupo, restantes, onFechar, onResolvido }: Props) {
  const { toast } = useToast();
  const [enviando, setEnviando] = useState(false);

  // O pedido mais antigo (menor id) vira o principal — mesma regra do backend.
  const principal = [...grupo.pedidos].sort((a, b) => a.id - b.id)[0];
  const todosItens = grupo.pedidos.flatMap((p) => p.itens);
  const jaEstavaNoCaixa = grupo.pedidos.some((p) => p.no_caixa);

  const [rastreioCliente, setRastreioCliente] = useState(principal.rastreio_cliente);
  const [dataPedido, setDataPedido] = useState(principal.data_pedido || hojeISO());
  const [status, setStatus] = useState(principal.status || "pendente");
  const [freteCliente, setFreteCliente] = useState(principal.frete_cliente);
  const [descricao, setDescricao] = useState(principal.descricao);
  const [lancarNoCaixa, setLancarNoCaixa] = useState(jaEstavaNoCaixa);

  // Reseta os campos ao trocar de grupo (o componente é reaproveitado
  // entre grupos pela tela de Pedidos, não é remontado a cada troca).
  useEffect(() => {
    setRastreioCliente(principal.rastreio_cliente);
    setDataPedido(principal.data_pedido || hojeISO());
    setStatus(principal.status || "pendente");
    setFreteCliente(principal.frete_cliente);
    setDescricao(principal.descricao);
    setLancarNoCaixa(jaEstavaNoCaixa);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grupo.num_pedido_cliente]);

  const subtotal = todosItens.reduce((soma, it) => soma + it.valor_unitario * it.quantidade, 0);
  const custoTotal = todosItens.reduce(
    (soma, it) => soma + it.custo_unitario * it.quantidade + it.frete_fornecedor,
    0,
  );

  const confirmarMesclagem = async () => {
    setEnviando(true);
    const cabecalho: Omit<PedidoInput, "id"> = {
      cliente_id: principal.cliente_id,
      num_pedido_cliente: grupo.num_pedido_cliente,
      rastreio_cliente: rastreioCliente,
      data_pedido: dataPedido,
      status,
      frete_cliente: freteCliente,
      desconto: 0,
      desconto_percentual: false,
      descricao,
      itens: [], // ignorado pelo backend nesta operação — os itens já existentes são reaproveitados
    };
    try {
      await api.mesclarPedidos(
        grupo.pedidos.map((p) => p.id),
        cabecalho,
        lancarNoCaixa,
      );
      toast({
        title: "Pedidos mesclados",
        description: `${grupo.pedidos.length} pedidos viraram um só, com ${todosItens.length} item(ns).`,
        variant: "success",
      });
      onResolvido();
    } catch (err) {
      toast({ title: "Erro ao mesclar", description: mensagemErro(err), variant: "error" });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onFechar}
      title={`Mesclar pedido nº ${grupo.num_pedido_cliente}`}
      description={`${principal.cliente_nome} · ${grupo.pedidos.length} linhas encontradas com o mesmo número${
        restantes > 0 ? ` · mais ${restantes} grupo(s) depois deste` : ""
      }`}
      className="max-w-2xl"
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Na versão anterior, um pedido só aceitava um produto — pedidos com vários itens
          ficavam registrados em várias linhas repetindo o mesmo número. Revise os dados abaixo
          e confirme para juntar tudo em um único pedido.
        </p>

        <div className="rounded-lg border bg-secondary/30 p-3">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Itens que serão combinados ({todosItens.length})
          </p>
          <div className="space-y-1">
            {todosItens.map((it, i) => (
              <div key={i} className="flex items-center justify-between text-sm">
                <span>
                  {it.produto_nome} × {it.quantidade}
                </span>
                <span className="text-muted-foreground">
                  {formatBRL(it.valor_unitario * it.quantidade)}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between border-t pt-2 text-sm font-medium">
            <span>Subtotal</span>
            <span>{formatBRL(subtotal)}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Custo total</span>
            <span>{formatBRL(custoTotal)}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="mesclar-data">Data do pedido</Label>
            <Input
              id="mesclar-data"
              type="date"
              value={dataPedido}
              onChange={(e) => setDataPedido(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mesclar-status">Status</Label>
            <Select id="mesclar-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUS_OPCOES.map((s) => (
                <option key={s} value={s}>
                  {s.charAt(0).toUpperCase() + s.slice(1)}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mesclar-rastreio">Rastreio cliente</Label>
            <Input
              id="mesclar-rastreio"
              value={rastreioCliente}
              onChange={(e) => setRastreioCliente(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Frete cliente</Label>
            <CurrencyInput value={freteCliente} onValueChange={setFreteCliente} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="mesclar-descricao">Descrição do pedido</Label>
          <Textarea
            id="mesclar-descricao"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
          />
        </div>

        <label className="flex cursor-pointer items-center gap-3 rounded-lg border bg-secondary/30 px-4 py-3">
          <input
            type="checkbox"
            checked={lancarNoCaixa}
            onChange={(e) => setLancarNoCaixa(e.target.checked)}
            className="size-4 accent-[hsl(var(--primary))]"
          />
          <span className="text-sm">
            Lançar o resultado líquido consolidado no <strong>caixa</strong> — os lançamentos
            antigos de cada linha separada são substituídos por um só
          </span>
        </label>

        <div className="flex justify-between gap-2 pt-2">
          <Button variant="outline" onClick={onResolvido} disabled={enviando}>
            Pular este grupo
          </Button>
          <Button onClick={confirmarMesclagem} disabled={enviando}>
            <GitMerge /> Mesclar {grupo.pedidos.length} pedidos
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
