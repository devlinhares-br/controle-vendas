import { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  ChevronLeft,
  ChevronRight,
  HandCoins,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { api, mensagemErro } from "@/lib/api";
import type { PedidoDetalhado, ResumoMensal } from "@/types";
import { cn, formatBRL, formatDateBR, MESES } from "@/lib/utils";
import { PageHeader } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";

export function Dashboard() {
  const { toast } = useToast();
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth() + 1); // 1..12
  const [resumo, setResumo] = useState<ResumoMensal | null>(null);
  const [recentes, setRecentes] = useState<PedidoDetalhado[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const [r, pedidos] = await Promise.all([
          api.resumoMensal(ano, mes),
          api.listarPedidos(),
        ]);
        setResumo(r);
        setRecentes(pedidos.slice(0, 5));
      } catch (err) {
        toast({
          title: "Erro ao carregar o resumo",
          description: mensagemErro(err),
          variant: "error",
        });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ano, mes]);

  const mesAnterior = () => {
    if (mes === 1) {
      setMes(12);
      setAno((a) => a - 1);
    } else {
      setMes((m) => m - 1);
    }
  };

  const proximoMes = () => {
    if (mes === 12) {
      setMes(1);
      setAno((a) => a + 1);
    } else {
      setMes((m) => m + 1);
    }
  };

  const lucroPositivo = (resumo?.lucro_real ?? 0) >= 0;

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Visão financeira do mês"
        actions={
          <div className="flex items-center gap-1 rounded-lg border bg-card px-1 py-1">
            <Button variant="ghost" size="icon" onClick={mesAnterior} aria-label="Mês anterior">
              <ChevronLeft />
            </Button>
            <span className="min-w-36 text-center text-sm font-medium">
              {MESES[mes - 1]} {ano}
            </span>
            <Button variant="ghost" size="icon" onClick={proximoMes} aria-label="Próximo mês">
              <ChevronRight />
            </Button>
          </div>
        }
      />

      {/* Indicadores principais */}
      <div className="grid grid-cols-4 gap-4">
        <StatCard
          titulo="Faturamento bruto"
          valor={formatBRL(resumo?.faturamento ?? 0)}
          detalhe="Vendas + frete do cliente"
          icon={<Banknote />}
        />
        <StatCard
          titulo="Custos do fornecedor"
          valor={formatBRL(resumo?.custo_fornecedor ?? 0)}
          detalhe="Produtos + frete do fornecedor"
          icon={<TrendingDown />}
        />
        <StatCard
          titulo="Lucro real"
          valor={formatBRL(resumo?.lucro_real ?? 0)}
          detalhe="Descontadas as saídas avulsas"
          icon={lucroPositivo ? <TrendingUp /> : <TrendingDown />}
          destaque={lucroPositivo ? "positivo" : "negativo"}
        />
        <StatCard
          titulo="Dízimo"
          valor={formatBRL(resumo?.dizimo ?? 0)}
          detalhe="10% sobre o lucro real"
          icon={<HandCoins />}
          destaque="dizimo"
        />
      </div>

      {/* Indicadores secundários */}
      <div className="mt-4 grid grid-cols-4 gap-4">
        <MiniStat
          titulo="Pedidos no mês"
          valor={String(resumo?.total_pedidos ?? 0)}
          icon={<ShoppingCart className="size-4" />}
        />
        <MiniStat
          titulo="Entradas avulsas"
          valor={formatBRL(resumo?.entradas_avulsas ?? 0)}
          icon={<ArrowUpRight className="size-4 text-success" />}
        />
        <MiniStat
          titulo="Saídas avulsas"
          valor={formatBRL(resumo?.saidas_avulsas ?? 0)}
          icon={<ArrowDownRight className="size-4 text-destructive" />}
        />
        <MiniStat
          titulo="Saldo do caixa (geral)"
          valor={formatBRL(resumo?.saldo_caixa ?? 0)}
          icon={<Wallet className="size-4" />}
        />
      </div>

      {/* Últimos pedidos */}
      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Últimos pedidos</CardTitle>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">Data</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Itens</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="pr-5 text-right">Lucro</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentes.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                    Nenhum pedido registrado ainda.
                  </TableCell>
                </TableRow>
              )}
              {recentes.map((p) => {
                const primeiroItem = p.itens[0];
                const outrosItens = p.itens.length - 1;
                return (
                  <TableRow key={p.id}>
                    <TableCell className="whitespace-nowrap pl-5 text-muted-foreground">
                      {formatDateBR(p.data_pedido)}
                    </TableCell>
                    <TableCell className="font-medium">{p.cliente_nome}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {primeiroItem
                        ? `${primeiroItem.produto_nome}${primeiroItem.quantidade > 1 ? ` ×${primeiroItem.quantidade}` : ""}`
                        : "—"}
                      {outrosItens > 0 && ` +${outrosItens}`}
                    </TableCell>
                    <TableCell className="text-right">{formatBRL(p.valor_total)}</TableCell>
                    <TableCell className="pr-5 text-right">
                      <Badge variant={p.lucro >= 0 ? "success" : "destructive"}>
                        {formatBRL(p.lucro)}
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}

function StatCard({
  titulo,
  valor,
  detalhe,
  icon,
  destaque,
}: {
  titulo: string;
  valor: string;
  detalhe: string;
  icon: React.ReactNode;
  destaque?: "positivo" | "negativo" | "dizimo";
}) {
  return (
    <Card
      className={cn(
        destaque === "positivo" && "border-success/40 bg-success/5",
        destaque === "negativo" && "border-destructive/40 bg-destructive/5",
        destaque === "dizimo" && "border-warning/40 bg-warning/5",
      )}
    >
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {titulo}
          </p>
          <span
            className={cn(
              "text-muted-foreground [&_svg]:size-4",
              destaque === "positivo" && "text-success",
              destaque === "negativo" && "text-destructive",
              destaque === "dizimo" && "text-warning",
            )}
          >
            {icon}
          </span>
        </div>
        <p
          className={cn(
            "mt-2 text-2xl font-semibold tracking-tight",
            destaque === "positivo" && "text-success",
            destaque === "negativo" && "text-destructive",
            destaque === "dizimo" && "text-warning",
          )}
        >
          {valor}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{detalhe}</p>
      </CardContent>
    </Card>
  );
}

function MiniStat({
  titulo,
  valor,
  icon,
}: {
  titulo: string;
  valor: string;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-secondary">
          {icon}
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">{titulo}</p>
          <p className="truncate text-sm font-semibold">{valor}</p>
        </div>
      </CardContent>
    </Card>
  );
}
