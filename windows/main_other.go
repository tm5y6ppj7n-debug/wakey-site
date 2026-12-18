//go:build !windows && !linux

package main

import (
	"errors"
	"fmt"
)

// L'appli ne s'ouvre que sous Windows ; ailleurs, le même contenu est sur https://wakey-bot.fr
func main() { fmt.Println("Wakey", version, ": appli Windows. Le même contenu est sur", siteURL) }

func applyUpdate(*release) error { return errors.New("Windows seulement") }
