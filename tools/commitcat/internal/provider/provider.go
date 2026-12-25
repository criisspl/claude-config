// Package provider defines the generation interface and its implementations.
package provider

import (
	"context"
	"fmt"
	"io"
	"net/http"
)

// Provider generates text from a system prompt and a diff.
type Provider interface {
	// Generate returns the raw model response.
	Generate(ctx context.Context, system, diff string) (string, error)
}

// Valid provider names.
const (
	NameOllama = "ollama"
	NameClaude = "claude"
)

// doJSON runs the request and returns the body if the status is 2xx.
func doJSON(c *http.Client, req *http.Request) ([]byte, error) {
	if c == nil {
		c = http.DefaultClient
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return nil, fmt.Errorf("HTTP response %d: %s", resp.StatusCode, body)
	}
	return body, nil
}
