//go:build !windows

package main

import "fmt"

var version = "dev"

// Wakey (Windows) ne sert que sous Windows : ailleurs, ouvre simplement https://wakey-bot.fr
func main() { fmt.Println("Wakey", version, ": ouvre https://wakey-bot.fr dans ton navigateur.") }
