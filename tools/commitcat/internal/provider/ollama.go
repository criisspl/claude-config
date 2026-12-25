package provider

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
)

const (
	// DefaultOllamaURL is Ollama's default local address.
	DefaultOllamaURL = "http://localhost:11434"
	// DefaultOllamaModel is the default model.
	DefaultOllamaModel = "llama3.2"
)

// Ollama uses a local Ollama server.
type Ollama struct {
	BaseURL string
	Model   string
	Client  *http.Client
}

// Generate implements Provider.
func (o *Ollama) Generate(ctx context.Context, system, diff string) (string, error) {
	base := strings.TrimRight(o.BaseURL, "/")
	if base == "" {
		base = DefaultOllamaURL
	}
	model := o.Model
	if model == "" {
		model = DefaultOllamaModel
	}
	payload, err := json.Marshal(map[string]any{
		"model":  model,
		"stream": false,
		"messages": []map[string]string{
			{"role": "system", "content": system},
			{"role": "user", "content": diff},
		},
	})
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/api/chat", bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	body, err := doJSON(o.Client, req)
	if err != nil {
		return "", fmt.Errorf("ollama: %w (is `ollama serve` running?)", err)
	}
	var out struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return "", fmt.Errorf("ollama: invalid response: %w", err)
	}
	if strings.TrimSpace(out.Message.Content) == "" {
		return "", fmt.Errorf("ollama: empty response")
	}
	return out.Message.Content, nil
}
