import * as React from "react";
import { AlertTriangle } from "lucide-react";

interface Props {
  children: React.ReactNode;
}

interface State {
  erro: Error | null;
}

/**
 * Captura erros de renderização do React que, sem isso, deixariam a tela
 * inteira em branco. Mostra a mensagem real do erro para facilitar o suporte.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { erro: null };

  static getDerivedStateFromError(erro: Error): State {
    return { erro };
  }

  componentDidCatch(erro: Error, info: React.ErrorInfo) {
    console.error("Erro de renderização:", erro, info.componentStack);
  }

  render() {
    if (!this.state.erro) return this.props.children;

    return (
      <div className="mx-auto mt-16 max-w-xl rounded-lg border border-destructive/40 bg-card p-8 text-center shadow-sm">
        <AlertTriangle className="mx-auto size-10 text-destructive" />
        <h2 className="mt-4 text-lg font-semibold">
          Ocorreu um erro nesta tela
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Tire um print desta mensagem e envie para o suporte:
        </p>
        <pre className="mt-4 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-secondary/50 p-4 text-left font-mono text-xs text-destructive">
          {this.state.erro.message}
          {"\n\n"}
          {this.state.erro.stack}
        </pre>
        <button
          type="button"
          onClick={() => this.setState({ erro: null })}
          className="mt-6 inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Tentar novamente
        </button>
      </div>
    );
  }
}
