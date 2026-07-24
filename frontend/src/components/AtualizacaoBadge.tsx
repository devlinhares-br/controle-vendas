import { useEffect, useState } from "react";
import { CheckCircle2, Download, Loader2, Sparkles } from "lucide-react";
import { api, mensagemErro } from "@/lib/api";
import type { InfoAtualizacao } from "@/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";

type Status =
  | "verificando"
  | "nenhuma"
  | "disponivel"
  | "baixando"
  | "pronta"
  | "aplicando";

/**
 * Badge de versão no rodapé da sidebar: verifica atualizações ao abrir o
 * app e, quando há uma nova, guia o usuário por baixar → revisar → aplicar.
 * Aplicar fecha o app e um script auxiliar troca o executável e reabre a
 * nova versão sozinho — ver internal/atualizacao/aplicar.go.
 */
export function AtualizacaoBadge() {
  const { toast } = useToast();
  const [versaoAtual, setVersaoAtual] = useState("");
  const [status, setStatus] = useState<Status>("verificando");
  const [info, setInfo] = useState<InfoAtualizacao | null>(null);
  const [caminhoBaixado, setCaminhoBaixado] = useState("");
  const [modalAberto, setModalAberto] = useState(false);

  useEffect(() => {
    api.versaoAtual().then(setVersaoAtual).catch(() => {});

    (async () => {
      try {
        const resultado = await api.verificarAtualizacao();
        if (!resultado.tem_atualizacao) {
          setStatus("nenhuma");
          return;
        }
        setInfo(resultado);
        // Já baixada em uma sessão anterior? Pula direto para "pronta".
        const jaBaixado = await api.atualizacaoBaixada().catch(() => "");
        if (jaBaixado) {
          setCaminhoBaixado(jaBaixado);
          setStatus("pronta");
        } else {
          setStatus("disponivel");
        }
      } catch {
        // Checagem em segundo plano: offline ou sem release publicada não
        // deve incomodar ninguém com um erro — só não mostra nada.
        setStatus("nenhuma");
      }
    })();
  }, []);

  const baixar = async () => {
    if (!info) return;
    setStatus("baixando");
    try {
      const caminho = await api.baixarAtualizacao(info);
      setCaminhoBaixado(caminho);
      setStatus("pronta");
    } catch (err) {
      toast({ title: "Erro ao baixar atualização", description: mensagemErro(err), variant: "error" });
      setStatus("disponivel");
    }
  };

  const abrirPasta = async () => {
    try {
      await api.abrirPastaAtualizacoes();
    } catch (err) {
      toast({ title: "Erro ao abrir pasta", description: mensagemErro(err), variant: "error" });
    }
  };

  const aplicar = () => {
    setStatus("aplicando");
    // Pequeno atraso só para a mensagem "Fechando..." ter a chance de
    // aparecer antes do app encerrar.
    setTimeout(() => {
      api.aplicarAtualizacao().catch((err) => {
        toast({ title: "Erro ao aplicar atualização", description: mensagemErro(err), variant: "error" });
        setStatus("pronta");
      });
    }, 300);
  };

  if (status === "verificando" || status === "nenhuma") {
    return (
      <p className="text-xs text-muted-foreground">
        v{versaoAtual || "…"} · 100% offline · SQLite
      </p>
    );
  }

  const pronta = status === "pronta" || status === "aplicando";

  return (
    <>
      <button
        type="button"
        onClick={() => setModalAberto(true)}
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors",
          pronta
            ? "bg-success/10 text-success hover:bg-success/15"
            : "bg-primary/10 text-primary hover:bg-primary/15",
        )}
      >
        {pronta ? (
          <CheckCircle2 className="size-3.5 shrink-0" />
        ) : (
          <Sparkles className="size-3.5 shrink-0" />
        )}
        <span>
          {pronta
            ? `Atualização v${info?.versao_disponivel} pronta`
            : `Nova versão v${info?.versao_disponivel} disponível`}
        </span>
      </button>

      {info && (
        <Dialog
          open={modalAberto}
          onClose={() => status !== "aplicando" && setModalAberto(false)}
          title={
            pronta
              ? `Atualização pronta: v${info.versao_disponivel}`
              : `Nova versão disponível: v${info.versao_disponivel}`
          }
          description={`Você está usando a v${info.versao_atual}.`}
          className="max-w-lg"
        >
          <div className="space-y-4">
            {info.notas && (
              <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md bg-secondary/50 p-3 text-sm text-muted-foreground">
                {info.notas}
              </div>
            )}

            {status === "disponivel" && (
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setModalAberto(false)}>
                  Depois
                </Button>
                <Button onClick={baixar}>
                  <Download /> Baixar agora
                </Button>
              </div>
            )}

            {status === "baixando" && (
              <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Baixando atualização...
              </div>
            )}

            {status === "pronta" && (
              <>
                <div className="rounded-md border bg-secondary/30 p-3 text-xs text-muted-foreground">
                  <p className="mb-1 font-medium text-foreground">Arquivo pronto em:</p>
                  <p className="break-all font-mono">{caminhoBaixado}</p>
                  <button
                    type="button"
                    onClick={abrirPasta}
                    className="mt-2 text-primary hover:underline"
                  >
                    Abrir pasta
                  </button>
                </div>
                <p className="text-sm text-muted-foreground">
                  O aplicativo vai <strong>fechar</strong> para aplicar a atualização e abrir a
                  nova versão sozinho.
                </p>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setModalAberto(false)}>
                    Depois
                  </Button>
                  <Button onClick={aplicar}>
                    <CheckCircle2 /> Atualizar agora
                  </Button>
                </div>
              </>
            )}

            {status === "aplicando" && (
              <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Fechando para atualizar...
              </div>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
