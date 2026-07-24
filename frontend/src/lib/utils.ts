import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatBRL(valor: number): string {
  return brl.format(valor || 0);
}

/** Converte "2026-07-09" para "09/07/2026". */
export function formatDateBR(iso: string): string {
  if (!iso) return "";
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** Data de hoje no formato ISO (YYYY-MM-DD), fuso local. */
export function hojeISO(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mes}-${dia}`;
}

/** Abre um link externo no navegador padrão (via runtime do Wails). */
export function abrirLink(url: string) {
  if (!url) return;
  const destino = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  const runtime = (
    window as unknown as {
      runtime?: { BrowserOpenURL?: (u: string) => void };
    }
  ).runtime;
  if (runtime?.BrowserOpenURL) {
    runtime.BrowserOpenURL(destino);
  } else {
    window.open(destino, "_blank");
  }
}

export const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];
