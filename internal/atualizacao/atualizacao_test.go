package atualizacao

import "testing"

func TestComparar(t *testing.T) {
	casos := []struct {
		a, b     string
		esperado int
	}{
		{"1.1.0", "1.0.0", 1},
		{"1.0.0", "1.1.0", -1},
		{"1.0.0", "1.0.0", 0},
		{"2.0.0", "1.9.9", 1},
		{"1.0.10", "1.0.9", 1},
		{"1.0", "1.0.0", 0}, // versão sem patch equivale a .0
		{"1.0.0", "1", 0},   // versão só com major equivale a .0.0
		{"", "1.0.0", -1},   // string vazia vira 0.0.0
	}
	for _, c := range casos {
		if got := comparar(c.a, c.b); (got > 0) != (c.esperado > 0) || (got < 0) != (c.esperado < 0) || (got == 0) != (c.esperado == 0) {
			t.Errorf("comparar(%q, %q) = %d, esperado sinal equivalente a %d", c.a, c.b, got, c.esperado)
		}
	}
}
