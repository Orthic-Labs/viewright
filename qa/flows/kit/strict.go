package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
)

// readStrict reads one JSON file into a value; see parseStrict.
func readStrict(path string, into any) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("%s: cannot read: %w", filepath.Base(path), errors.Unwrap(err))
	}
	if err := parseStrict(data, into); err != nil {
		return fmt.Errorf("%s: %w", filepath.Base(path), err)
	}
	return nil
}

// parseStrict refuses null, a key given twice (case ignored), a field that is not spelled
// exactly as the type has it, and trailing data.
func parseStrict(data []byte, into any) error {
	d := json.NewDecoder(bytes.NewReader(data))
	d.UseNumber()
	if err := checkKeys(d); err != nil {
		return err
	}
	if _, err := d.Token(); err != io.EOF {
		return errors.New("data after the JSON value")
	}
	var any1 any
	d = json.NewDecoder(bytes.NewReader(data))
	d.UseNumber()
	if err := d.Decode(&any1); err != nil {
		return err
	}
	if err := exactKeys(any1, reflect.TypeOf(into)); err != nil {
		return err
	}
	d = json.NewDecoder(bytes.NewReader(data))
	d.DisallowUnknownFields()
	d.UseNumber()
	return d.Decode(into)
}

// checkKeys walks one JSON value.
func checkKeys(d *json.Decoder) error {
	token, err := d.Token()
	if err != nil {
		return err
	}
	switch token {
	case nil:
		return errors.New("null is not allowed; leave the key out")
	case json.Delim('{'):
		seen := map[string]bool{}
		for d.More() {
			k, err := d.Token()
			if err != nil {
				return err
			}
			key, _ := k.(string)
			folded := strings.ToLower(strings.ToUpper(key))
			if seen[folded] {
				return fmt.Errorf("key %q is given twice in one object", key)
			}
			seen[folded] = true
			if err := checkKeys(d); err != nil {
				return err
			}
		}
	case json.Delim('['):
		for d.More() {
			if err := checkKeys(d); err != nil {
				return err
			}
		}
	default:
		return nil
	}
	_, err = d.Token()
	return err
}

// exactKeys compares object keys with the json tags of the type. Raw values are checked elsewhere.
func exactKeys(v any, t reflect.Type) error {
	for t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	if t == reflect.TypeFor[json.RawMessage]() {
		return nil
	}
	switch v := v.(type) {
	case map[string]any:
		switch t.Kind() {
		case reflect.Struct:
			fields := map[string]reflect.Type{}
			for i := range t.NumField() {
				name, _, _ := strings.Cut(t.Field(i).Tag.Get("json"), ",")
				fields[name] = t.Field(i).Type
			}
			for key, x := range v {
				ft, ok := fields[key]
				if !ok {
					return fmt.Errorf("unknown field %q", key)
				}
				if err := exactKeys(x, ft); err != nil {
					return err
				}
			}
		case reflect.Map:
			for _, x := range v {
				if err := exactKeys(x, t.Elem()); err != nil {
					return err
				}
			}
		}
	case []any:
		if t.Kind() == reflect.Slice {
			for _, x := range v {
				if err := exactKeys(x, t.Elem()); err != nil {
					return err
				}
			}
		}
	}
	return nil
}
