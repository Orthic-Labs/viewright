// Package fixture makes the sample files that the journeys and the docs name: the 5,000-file folder
// with its self link, the 4,000,000-byte text file and the federal annual report PDF. cmd/fixtures
// makes them, and each file has one generator here.
package fixture

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

const (
	// BigFiles is how many file-NNNN.md files WriteBigFolder makes.
	BigFiles = 5000
	// BigBytes is the size of all of them together: "# File n\n" for n from 0 to 4999.
	BigBytes = 58890

	// LargeTextLines and LargeTextBytes describe the text file: 80,000 lines of 50 bytes.
	LargeTextLines  = 80000
	LargeTextBytes  = 4000000
	LargeTextSHA256 = "2f350b86c6c40135b3d25f2b9c36c1af61ec3de6d33f9a5144d9c7f09e97c4dc"

	// FedAnnualURL is the Federal Reserve's 2023 annual report. It is over 1 MB, so it is fetched, not stored.
	FedAnnualURL    = "https://www.federalreserve.gov/publications/files/2023-annual-report.pdf"
	FedAnnualBytes  = 2255266
	FedAnnualSHA256 = "aacf44d05ebbc21f5e78d029864dc69871f88364b61a2ae405ad4ca43143f666"
)

// WriteBigFolder writes dir/file-0000.md to dir/file-4999.md, each "# File n" and a newline, then
// dir/loop, a link to dir itself (on Windows a junction). A second run on the same folder keeps the
// link. It checks the count and the total size.
func WriteBigFolder(dir string) error {
	abs, err := filepath.Abs(dir)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(abs, 0o755); err != nil {
		return err
	}
	for i := range BigFiles {
		name := filepath.Join(abs, fmt.Sprintf("file-%04d.md", i))
		if err := os.WriteFile(name, []byte(fmt.Sprintf("# File %d\n", i)), 0o644); err != nil {
			return err
		}
	}
	loop := filepath.Join(abs, "loop")
	if _, err := os.Lstat(loop); err == nil {
		return verifyBigFolder(abs)
	}
	if runtime.GOOS == "windows" {
		if out, err := exec.Command("cmd", "/c", "mklink", "/J", loop, abs).CombinedOutput(); err != nil {
			return fmt.Errorf("self junction: %v: %s", err, out)
		}
	} else if err := os.Symlink(".", loop); err != nil {
		return fmt.Errorf("self link: %v", err)
	}
	return verifyBigFolder(abs)
}

// verifyBigFolder fails unless dir holds BigFiles generated files of BigBytes in all, and loop is dir.
func verifyBigFolder(dir string) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	count, total := 0, int64(0)
	for _, e := range entries {
		if !strings.HasPrefix(e.Name(), "file-") || !strings.HasSuffix(e.Name(), ".md") {
			continue
		}
		info, err := e.Info()
		if err != nil {
			return err
		}
		count++
		total += info.Size()
	}
	if count != BigFiles || total != BigBytes {
		return fmt.Errorf("big folder: %d files of %d bytes, want %d files of %d bytes", count, total, BigFiles, BigBytes)
	}
	loopInfo, err := os.Stat(filepath.Join(dir, "loop"))
	if err != nil {
		return fmt.Errorf("self link: %w", err)
	}
	dirInfo, err := os.Stat(dir)
	if err != nil {
		return err
	}
	if !os.SameFile(loopInfo, dirInfo) {
		return fmt.Errorf("loop does not lead back to %s", dir)
	}
	return nil
}

// LargeText is the 4,000,000-byte text file: line i is "line NNNNNN" padded with x to 49 bytes, then a newline.
func LargeText() []byte {
	var b bytes.Buffer
	b.Grow(LargeTextBytes)
	for i := range LargeTextLines {
		line := fmt.Sprintf("line %06d ", i)
		b.WriteString(line)
		b.WriteString(strings.Repeat("x", 49-len(line)))
		b.WriteByte('\n')
	}
	return b.Bytes()
}

// WriteLargeText writes LargeText to path. It checks the size and SHA-256 before it writes anything.
func WriteLargeText(path string) error {
	data := LargeText()
	if err := checkDigest("large text", data, LargeTextBytes, LargeTextSHA256); err != nil {
		return err
	}
	return writeWhole(path, data)
}

// FetchFedAnnual downloads FedAnnualURL to path. The bytes must match the size and SHA-256 before
// the file is put in place.
func FetchFedAnnual(path string) error {
	client := &http.Client{Timeout: 5 * time.Minute}
	req, err := http.NewRequest(http.MethodGet, FedAnnualURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "qa-fixture-fetch")
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("fetch fed-annual: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("fetch fed-annual: HTTP %d", resp.StatusCode)
	}
	// One byte over the known size is enough to refuse a longer answer.
	data, err := io.ReadAll(io.LimitReader(resp.Body, FedAnnualBytes+1))
	if err != nil {
		return fmt.Errorf("fetch fed-annual: %w", err)
	}
	if err := checkDigest("fed-annual", data, FedAnnualBytes, FedAnnualSHA256); err != nil {
		return err
	}
	return writeWhole(path, data)
}

// writeWhole writes a file beside path and renames it, so a broken write leaves no partial path.
func writeWhole(path string, data []byte) error {
	partial := path + ".partial"
	if err := os.WriteFile(partial, data, 0o644); err != nil {
		return err
	}
	return os.Rename(partial, path)
}

// checkDigest fails unless data is size bytes long and its SHA-256 is want.
func checkDigest(what string, data []byte, size int, want string) error {
	sum := sha256.Sum256(data)
	got := hex.EncodeToString(sum[:])
	if len(data) != size || got != want {
		return fmt.Errorf("%s mismatch: %d bytes, sha256 %s; want %d bytes, sha256 %s", what, len(data), got, size, want)
	}
	return nil
}
