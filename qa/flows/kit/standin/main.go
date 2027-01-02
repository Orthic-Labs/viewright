// standin takes the place of the command line program in control runs. Whatever its
// arguments are, STANDIN=refuse refuses and STANDIN=accept accepts.
package main

import (
	"fmt"
	"os"
)

func main() {
	switch os.Getenv("STANDIN") {
	case "refuse":
		fmt.Println(`{"error":{"code":"refused","message":"refused"}}`)
		os.Exit(2)
	case "accept":
		fmt.Println(`{}`)
	default:
		fmt.Fprintln(os.Stderr, "set STANDIN to refuse or accept")
		os.Exit(3)
	}
}
