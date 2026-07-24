import * as React from "react";
import { cn } from "@/lib/utils";

export interface CurrencyInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    "value" | "onChange" | "type"
  > {
  /** Valor em reais (ex.: 1234.56). Nunca uma string formatada. */
  value: number;
  /** Emite sempre um número em reais — nunca uma string para o chamador reprocessar. */
  onValueChange: (value: number) => void;
}

const formatadorCentavos = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Input de moeda no estilo "caixa registradora": o usuário digita apenas
 * dígitos, que preenchem os centavos da direita para a esquerda (digitar
 * "1600" resulta em "16,00"). Isso elimina de raiz três bugs comuns de
 * campos de valor:
 *
 *  1. "Zero fixo" grudando no número digitado — não existe texto cru
 *     editável para o "0" inicial se concatenar; o valor exibido é sempre
 *     recalculado a partir da contagem de dígitos.
 *  2. Vírgula/ponto digitados manualmente quebrando o parser — o usuário
 *     nunca digita separador, só dígitos; a formatação é só exibição.
 *  3. Valores >= R$ 1.000,00 sendo truncados: o número que sai pelo
 *     onValueChange vem direto de `centavos / 100` (um float real), nunca
 *     de um parseFloat sobre a string formatada "1.000,00" — que é
 *     justamente a causa clássica desse bug (parseFloat para no primeiro
 *     separador de milhar e devolve 1).
 */
export const CurrencyInput = React.forwardRef<HTMLInputElement, CurrencyInputProps>(
  ({ value, onValueChange, className, disabled, onFocus, ...props }, ref) => {
    const localRef = React.useRef<HTMLInputElement | null>(null);

    const aoDigitar = (e: React.ChangeEvent<HTMLInputElement>) => {
      const somenteDigitos = e.target.value.replace(/\D/g, "");
      // Remove zeros à esquerda para não travar em "00" ao apagar tudo.
      const centavos = somenteDigitos === "" ? 0 : parseInt(somenteDigitos, 10);
      onValueChange(centavos / 100);
    };

    // Máscara monetária: o cursor sempre fica no fim, como numa calculadora.
    React.useEffect(() => {
      const el = localRef.current;
      if (el && document.activeElement === el) {
        const posicao = el.value.length;
        el.setSelectionRange(posicao, posicao);
      }
    });

    const valorSeguro = Number.isFinite(value) ? value : 0;
    const exibicao = formatadorCentavos.format(valorSeguro);

    return (
      <div
        className={cn(
          "flex h-9 items-center rounded-md border border-input bg-secondary/50 pl-3 shadow-sm transition-colors",
          "focus-within:outline-none focus-within:ring-2 focus-within:ring-ring focus-within:border-transparent",
          disabled && "cursor-not-allowed opacity-50",
          className,
        )}
      >
        <span className="select-none text-sm text-muted-foreground">R$</span>
        <input
          {...props}
          ref={(node) => {
            localRef.current = node;
            if (typeof ref === "function") ref(node);
            else if (ref) (ref as React.MutableRefObject<HTMLInputElement | null>).current = node;
          }}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          value={exibicao}
          onChange={aoDigitar}
          onFocus={(e) => {
            e.target.setSelectionRange(e.target.value.length, e.target.value.length);
            onFocus?.(e);
          }}
          className="h-full w-full bg-transparent px-2 text-right text-sm outline-none disabled:cursor-not-allowed"
        />
      </div>
    );
  },
);
CurrencyInput.displayName = "CurrencyInput";
