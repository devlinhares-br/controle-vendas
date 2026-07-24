import { useEffect, useState } from "react";
import {
  Download,
  LayoutDashboard,
  Package,
  ShoppingCart,
  Sparkles,
  Truck,
  Users,
  Wallet,
} from "lucide-react";
import { api } from "@/lib/api";
import type { InfoAtualizacao } from "@/types";
import { abrirLink, cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

export type Page =
  | "dashboard"
  | "orcamentos"
  | "pedidos"
  | "clientes"
  | "produtos"
  | "fornecedores"
  | "caixa";

import { FileText } from "lucide-react";
import logoSvg from "@/assets/logo.svg";

const NAV: { id: Page; label: string; icon: any }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "orcamentos", label: "Orçamentos", icon: FileText },
  { id: "pedidos", label: "Pedidos", icon: ShoppingCart },
  { id: "clientes", label: "Clientes", icon: Users },
  { id: "produtos", label: "Produtos", icon: Package },
  { id: "fornecedores", label: "Fornecedores", icon: Truck },
  { id: "caixa", label: "Caixa", icon: Wallet },
];

interface LayoutProps {
  page: Page;
  onNavigate: (page: Page) => void;
  children: React.ReactNode;
}

export function Layout({ page, onNavigate, children }: LayoutProps) {
  const [versaoAtual, setVersaoAtual] = useState("");
  const [atualizacao, setAtualizacao] = useState<InfoAtualizacao | null>(null);
  const [notasAbertas, setNotasAbertas] = useState(false);

  useEffect(() => {
    api.versaoAtual().then(setVersaoAtual).catch(() => {});
    // Checagem em segundo plano: falhar (offline, sem release publicada
    // ainda) não deve incomodar o usuário com um erro — só não mostra nada.
    api
      .verificarAtualizacao()
      .then((info) => {
        if (info.tem_atualizacao) setAtualizacao(info);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col border-r bg-card/50">
        <div className="flex items-center justify-center p-4">
          <img src={logoSvg} alt="Controle de Vendas Logo" className="w-full h-auto object-contain max-h-24" />
        </div>

        <nav className="flex-1 space-y-1 px-3 py-2">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                page === id
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </nav>

        <div className="border-t px-5 py-4">
          {atualizacao ? (
            <button
              type="button"
              onClick={() => setNotasAbertas(true)}
              className="flex w-full items-center gap-2 rounded-md bg-primary/10 px-2.5 py-1.5 text-left text-xs text-primary transition-colors hover:bg-primary/15"
            >
              <Sparkles className="size-3.5 shrink-0" />
              <span>Nova versão v{atualizacao.versao_disponivel} disponível</span>
            </button>
          ) : (
            <p className="text-xs text-muted-foreground">
              v{versaoAtual || "…"} · 100% offline · SQLite
            </p>
          )}
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl animate-fade-in px-8 py-8">
          {children}
        </div>
      </main>

      {atualizacao && (
        <Dialog
          open={notasAbertas}
          onClose={() => setNotasAbertas(false)}
          title={`Nova versão disponível: v${atualizacao.versao_disponivel}`}
          description={`Você está usando a v${atualizacao.versao_atual}.`}
          className="max-w-lg"
        >
          <div className="space-y-4">
            {atualizacao.notas && (
              <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md bg-secondary/50 p-3 text-sm text-muted-foreground">
                {atualizacao.notas}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setNotasAbertas(false)}>
                Depois
              </Button>
              <Button onClick={() => abrirLink(atualizacao.url_download)}>
                <Download /> Baixar agora
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** Cabeçalho padrão das páginas. */
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && (
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  );
}
