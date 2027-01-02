package main

import (
	"os"
	"testing"
)

func TestValidatorKeywords(t *testing.T) {
	for _, c := range []struct{ name, schema, good, bad string }{
		{"$ref", `{"$ref":"#/$defs/a","$defs":{"a":{"type":"string"}}}`, `"x"`, `1`},
		{"nested $ref", `{"$ref":"#/$defs/a/properties/f","$defs":{"a":{"properties":{"f":{"type":"string"}}}}}`, `"x"`, `1`},
		{"type", `{"type":"integer"}`, `1`, `1.5`},
		{"type list", `{"type":["string","boolean"]}`, `false`, `1`},
		{"const", `{"const":"a"}`, `"a"`, `"b"`},
		{"enum", `{"enum":["a",false]}`, `false`, `"false"`},
		{"pattern", `{"pattern":"^a+$"}`, `"aa"`, `"ab"`},
		{"look-ahead pattern", `{"pattern":"^(?!/)(?!.*\\.\\.)[^\\\\:]+$"}`, `"a/b.md"`, `"a/../b"`},
		{"minLength", `{"minLength":2}`, `"éé"`, `"é"`},
		{"minItems", `{"minItems":1}`, `[1]`, `[]`},
		{"maxItems", `{"maxItems":0}`, `[]`, `[1]`},
		{"uniqueItems", `{"uniqueItems":true}`, `[1,"1"]`, `[1,1.0]`},
		{"minimum", `{"minimum":1}`, `1`, `0`},
		{"required", `{"required":["a"]}`, `{"a":1}`, `{}`},
		{"properties", `{"properties":{"a":{"type":"string"}}}`, `{"a":"x"}`, `{"a":1}`},
		{"additionalProperties false", `{"properties":{"a":true},"additionalProperties":false}`, `{"a":1}`, `{"b":1}`},
		{"additionalProperties schema", `{"additionalProperties":{"type":"string"}}`, `{"b":"x"}`, `{"b":1}`},
		{"items", `{"items":{"type":"string"}}`, `["a"]`, `["a",1]`},
		{"oneOf", `{"oneOf":[{"type":"integer"},{"minimum":2}]}`, `1`, `3`},
		{"allOf", `{"allOf":[{"type":"integer"},{"minimum":2}]}`, `2`, `1`},
		{"if then", `{"if":{"const":1},"then":{"type":"string"}}`, `2`, `1`},
		{"else", `{"if":{"const":1},"else":{"type":"string"}}`, `1`, `2`},
		{"false schema", `{"properties":{"q":false}}`, `{}`, `{"q":"x"}`},
	} {
		n, err := loadSchema([]byte(c.schema))
		if err != nil {
			t.Errorf("%s: %v", c.name, err)
			continue
		}
		for text, want := range map[string]bool{c.good: true, c.bad: false} {
			var v any
			if err := parseStrict([]byte(text), &v); err != nil {
				t.Fatal(err)
			}
			if n.ok(v) != want {
				t.Errorf("%s: %s: want valid=%v", c.name, text, want)
			}
		}
	}
}

func TestValidatorRefusesSchemas(t *testing.T) {
	for _, s := range []string{`{"maximum":1}`, `{"properties":{"a":{"format":"uri"}}}`, `{"pattern":"(?=a)"}`,
		`{"$ref":"#/$defs/none"}`, `{"minItems":"1"}`} {
		if _, err := loadSchema([]byte(s)); err == nil {
			t.Errorf("accepted %s", s)
		}
	}
	data, err := os.ReadFile(schema)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := loadSchema(data); err != nil {
		t.Error(err)
	}
}
