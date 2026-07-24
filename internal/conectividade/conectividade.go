// Package conectividade checa, de forma leve, se a máquina tem acesso à
// internet no momento — usado só para exibir um indicador na interface.
package conectividade

import (
	"net/http"
	"time"
)

// Online faz uma requisição HEAD rápida a um endpoint estável e leve
// (a mesma API do GitHub já usada pela checagem de atualização) para
// confirmar conectividade. Não afeta nada do funcionamento do app — ele é
// 100% offline por padrão; isso é só para exibição.
func Online() bool {
	cliente := &http.Client{Timeout: 4 * time.Second}
	resp, err := cliente.Head("https://api.github.com")
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	return true
}
