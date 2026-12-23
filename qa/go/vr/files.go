package vr

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"hash/crc32"
	"io"
	"os"
	"path/filepath"
	"time"
)

// Write puts a document at Dir/rel and returns its absolute path.
func (s *Session) Write(rel string, content []byte) string {
	s.T.Helper()
	path := filepath.Join(s.Dir, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		s.T.Fatal(err)
	}
	if err := os.WriteFile(path, content, 0o644); err != nil {
		s.T.Fatal(err)
	}
	return path
}

// Read is the file's bytes now.
func (s *Session) Read(path string) []byte {
	s.T.Helper()
	content, err := os.ReadFile(path)
	if err != nil {
		s.T.Fatal(err)
	}
	return content
}

// Copy puts a copy of a repository file at Dir/rel and returns its absolute path.
func (s *Session) Copy(repoFile, rel string) string {
	s.T.Helper()
	return s.Write(rel, s.Read(s.RepoFile(repoFile)))
}

// Unchanged fails the journey when the file no longer holds exactly content.
func (s *Session) Unchanged(path string, content []byte) {
	s.T.Helper()
	if now := s.Read(path); !bytes.Equal(now, content) {
		s.T.Fatalf("%s changed on disk: %d bytes %s, was %d bytes %s", path, len(now), SHA256(now), len(content), SHA256(content))
	}
}

// WaitFile polls the file until check holds and returns its bytes then.
func (s *Session) WaitFile(what, path string, limit time.Duration, check func([]byte) bool) []byte {
	s.T.Helper()
	var last []byte
	if !s.Within(limit, func() bool {
		content, err := os.ReadFile(path)
		last = content
		return err == nil && check(content)
	}) {
		s.T.Fatalf("not on disk within %s: %s; %s holds %d bytes: %.400q", limit, what, path, len(last), last)
	}
	return last
}

// SHA256 is the hash of content in hex.
func SHA256(content []byte) string {
	sum := sha256.Sum256(content)
	return hex.EncodeToString(sum[:])
}

// ZipEntry is one file of a package such as a DOCX.
type ZipEntry struct {
	Name    string
	Content []byte
}

// StoredZip packs entries in order, uncompressed.
func (s *Session) StoredZip(entries []ZipEntry) []byte {
	s.T.Helper()
	var out bytes.Buffer
	w := zip.NewWriter(&out)
	for _, e := range entries {
		// CreateRaw writes size and checksum into the entry's own header, as the Rust fixture does.
		size := uint64(len(e.Content))
		f, err := w.CreateRaw(&zip.FileHeader{
			Name: e.Name, Method: zip.Store, CRC32: crc32.ChecksumIEEE(e.Content),
			CompressedSize64: size, UncompressedSize64: size,
		})
		if err == nil {
			_, err = f.Write(e.Content)
		}
		if err != nil {
			s.T.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		s.T.Fatal(err)
	}
	return out.Bytes()
}

// Unzip reads every file of a package; an unreadable package is an error.
func Unzip(content []byte) (map[string][]byte, error) {
	r, err := zip.NewReader(bytes.NewReader(content), int64(len(content)))
	if err != nil {
		return nil, err
	}
	out := map[string][]byte{}
	for _, f := range r.File {
		body, err := f.Open()
		if err != nil {
			return nil, err
		}
		data, err := io.ReadAll(body)
		body.Close()
		if err != nil {
			return nil, err
		}
		out[f.Name] = data
	}
	return out, nil
}
