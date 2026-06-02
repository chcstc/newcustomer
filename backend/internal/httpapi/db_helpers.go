package httpapi

import "encoding/json"

type jsonRaw = []byte

func nullableText(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func jsonOrNull(v map[string]any) any {
	if v == nil {
		return nil
	}
	b, _ := json.Marshal(v)
	return jsonRaw(b)
}

func jsonOrEmpty(v map[string]any) any {
	if v == nil {
		return jsonRaw([]byte(`{}`))
	}
	b, _ := json.Marshal(v)
	return jsonRaw(b)
}

