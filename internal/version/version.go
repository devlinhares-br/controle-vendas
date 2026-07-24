// Package version guarda a versão instalada deste build.
package version

// Current é a versão deste build (semver: major.minor.patch, sem "v" na
// frente). Atualize aqui a cada release e crie no GitHub uma tag/Release
// com o mesmo número prefixado de "v" (ex.: constante "1.1.0" → tag "v1.1.0")
// — é a tag que o app compara para saber se há uma versão mais nova.
const Current = "1.1.0"
