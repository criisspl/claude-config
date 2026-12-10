package main

import (
	"fmt"
	"os"

	"github.com/criisspl/claude-config/tools/commitcat/cmd"
)

func main() {
	if err := cmd.Execute(); err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}
