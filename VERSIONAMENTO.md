# Versionamento

Este projeto usa [versionamento semântico](https://semver.org/lang/pt-BR/) (semver): `MAJOR.MINOR.PATCH`, por exemplo `1.2.0`.

O número aparece em dois lugares, que precisam sempre bater:

- **`internal/version/version.go`** — a constante `Current`, embutida no `.exe` compilado.
- **A tag da Release no GitHub** — mesmo número, prefixado com `v` (ex.: constante `"1.2.0"` → tag `v1.2.0`).

É a comparação entre esses dois números que decide se o app mostra o aviso "Nova versão disponível" (veja `internal/atualizacao/`).

## O que cada número significa

| Posição | Nome | Quando sobe | Volta a zero |
|---|---|---|---|
| 1º | **Major** | Mudança que quebra compatibilidade — ex.: formato de banco que não migra automaticamente, remoção de uma tela/recurso que alguém dependia | Minor e Patch |
| 2º | **Minor** | Funcionalidade nova, sem quebrar o que já existia | Patch |
| 3º | **Patch** | Correção de bug ou ajuste pequeno, sem funcionalidade nova | — |

Regra prática: ao subir um número, os da **direita voltam a zero**. Corrigiu um bug na `1.2.0`? Vira `1.2.1`. Foi funcionalidade nova? Vira `1.3.0`.

Na dúvida entre patch e minor, prefira **minor** — é a escolha mais segura.

## Histórico deste projeto

| Versão | O que mudou |
|---|---|
| `1.0.0` | Primeira versão publicada |
| `1.0.1` | Teste da checagem de atualização (patch) |
| `1.1.0` | Autoatualização: baixar, verificar integridade e trocar o `.exe` sozinho (minor) |
| `1.2.0` | Indicadores de status no rodapé: conectividade e saúde do banco (minor) |

## Como o app compara as versões

A função `comparar()` em `internal/atualizacao/atualizacao.go` olha os três números em ordem e compara qual é numericamente maior — **não entende o significado** da mudança (se foi funcionalidade ou correção), só faz aritmética simples:

```go
1.2.0 vs 1.1.0  →  "1"="1" (empate) → "2">"1" → tem atualização
```

Por ser comparação numérica (não texto), `1.0.10` é reconhecido como maior que `1.0.9`, e `2.0.0` como maior que `1.99.0`.

## Publicando uma versão nova — checklist

1. Decida o número seguindo a tabela acima.
2. Atualize `internal/version/version.go` (`Current = "X.Y.Z"`).
3. Recompile: `wails build` → gera `build/bin/ControleVendas.exe`.
4. Gere o zip de distribuição: `Compress-Archive -Path ControleVendas.exe -DestinationPath ControleVendas.zip -Force` (dentro de `build/bin`).
5. Commit + push do `version.go`.
6. No GitHub, crie uma [nova Release](https://github.com/devlinhares-br/controle-vendas/releases/new):
   - Tag: `vX.Y.Z` (precisa bater com o passo 2)
   - Target: `main`
   - Anexe o `.zip` gerado no passo 4
   - Marque **Latest** (nunca "Pre-release" — pre-releases ficam invisíveis para a checagem do app)
   - Publique

A partir daí, qualquer instalação mais antiga detecta a atualização sozinha e pode baixar/aplicar direto pelo app.
