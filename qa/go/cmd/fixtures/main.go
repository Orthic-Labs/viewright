// Command fixtures makes the sample files that the shell and PDF journey pages name. Run it from qa/go:
//
//	go run ./cmd/fixtures big <folder>
//	go run ./cmd/fixtures large-text <file>
//	go run ./cmd/fixtures fed-annual <file>
//
// big makes 5,000 files and a self link in <folder>. large-text writes the 4,000,000-byte text file.
// fed-annual downloads the 2023 annual report and checks it. Each one checks its own result.
package main

import (
	"fmt"
	"os"

	"github.com/bogusyogi/viewright/qa/go/fixture"
)

func main() {
	if len(os.Args) != 3 {
		usage()
	}
	var err error
	switch os.Args[1] {
	case "big":
		err = fixture.WriteBigFolder(os.Args[2])
		if err == nil {
			fmt.Printf("big: %d files and the self link in %s\n", fixture.BigFiles, os.Args[2])
		}
	case "large-text":
		err = fixture.WriteLargeText(os.Args[2])
		if err == nil {
			fmt.Printf("large-text: %d bytes in %s\n", fixture.LargeTextBytes, os.Args[2])
		}
	case "fed-annual":
		err = fixture.FetchFedAnnual(os.Args[2])
		if err == nil {
			fmt.Printf("fed-annual: %d bytes in %s\n", fixture.FedAnnualBytes, os.Args[2])
		}
	default:
		usage()
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "fixtures:", err)
		os.Exit(1)
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: go run ./cmd/fixtures big <folder> | large-text <file> | fed-annual <file>")
	os.Exit(2)
}
