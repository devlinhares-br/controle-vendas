import { useState } from "react";
import { Layout, type Page } from "@/components/Layout";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ToastProvider } from "@/components/ui/toast";
import { Dashboard } from "@/pages/Dashboard";
import { Orcamentos } from "@/pages/Orcamentos";
import { Pedidos } from "@/pages/Pedidos";
import { Clientes } from "@/pages/Clientes";
import { Produtos } from "@/pages/Produtos";
import { Fornecedores } from "@/pages/Fornecedores";
import { Caixa } from "@/pages/Caixa";

const PAGES: Record<Page, React.ComponentType> = {
  dashboard: Dashboard,
  orcamentos: Orcamentos,
  pedidos: Pedidos,
  clientes: Clientes,
  produtos: Produtos,
  fornecedores: Fornecedores,
  caixa: Caixa,
};

export default function App() {
  const [page, setPage] = useState<Page>("dashboard");
  const Current = PAGES[page];

  return (
    <ToastProvider>
      <Layout page={page} onNavigate={setPage}>
        {/* key força remontagem ao navegar, recarregando os dados da página;
            o ErrorBoundary evita tela branca se uma página quebrar */}
        <ErrorBoundary key={page}>
          <Current />
        </ErrorBoundary>
      </Layout>
    </ToastProvider>
  );
}
