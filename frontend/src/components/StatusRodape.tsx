import { useEffect, useState } from "react";
import { Database } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const INTERVALO_CHECAGEM_MS = 30_000;

/**
 * Indicadores discretos no rodapé da sidebar: versão instalada, bolinha de
 * conectividade (cinza/verde) e ícone de saúde do banco (cinza enquanto
 * verifica, vermelho se a conexão com o SQLite falhar, verde se estiver
 * tudo certo). Reverificam periodicamente enquanto o app fica aberto — o
 * app continua 100% funcional offline, isso é só um indicador visual.
 */
export function StatusRodape() {
  const [versaoAtual, setVersaoAtual] = useState("");
  const [online, setOnline] = useState(false);
  const [bancoOk, setBancoOk] = useState<boolean | null>(null);

  useEffect(() => {
    api.versaoAtual().then(setVersaoAtual).catch(() => {});

    let cancelado = false;
    const checar = () => {
      api
        .verificarConexao()
        .then((resultado) => !cancelado && setOnline(resultado))
        .catch(() => !cancelado && setOnline(false));
      api
        .verificarBanco()
        .then((resultado) => !cancelado && setBancoOk(resultado))
        .catch(() => !cancelado && setBancoOk(false));
    };

    checar();
    const intervalo = setInterval(checar, INTERVALO_CHECAGEM_MS);
    return () => {
      cancelado = true;
      clearInterval(intervalo);
    };
  }, []);

  return (
    <div className="flex items-center justify-between text-xs text-muted-foreground">
      <span>v{versaoAtual || "…"}</span>
      <div className="flex items-center gap-3">
        <span
          className="flex items-center gap-1.5"
          title={online ? "Conectado à internet" : "Sem conexão com a internet"}
        >
          <span
            className={cn(
              "size-2 rounded-full",
              online ? "bg-success" : "bg-muted-foreground/40",
            )}
          />
        </span>
        <span
          title={
            bancoOk === null
              ? "Verificando banco de dados..."
              : bancoOk
                ? "Banco de dados OK"
                : "Problema na conexão com o banco de dados"
          }
        >
          <Database
            className={cn(
              "size-3.5",
              bancoOk === null && "text-muted-foreground/40",
              bancoOk === true && "text-success",
              bancoOk === false && "text-destructive",
            )}
          />
        </span>
      </div>
    </div>
  );
}
