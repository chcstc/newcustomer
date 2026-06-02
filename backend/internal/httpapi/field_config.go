package httpapi

import (
	"net/http"
	"strings"
)

type FieldConfig struct {
	Key     string `json:"key"`
	Visible bool   `json:"visible"`
}

func (api *API) GetFieldConfig(w http.ResponseWriter, r *http.Request) {
	rows, err := api.DB.Query(r.Context(), `select key, visible from field_config order by key asc`)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "get_failed"})
		return
	}
	defer rows.Close()

	out := []FieldConfig{}
	for rows.Next() {
		var fc FieldConfig
		if err := rows.Scan(&fc.Key, &fc.Visible); err != nil {
			WriteJSON(w, http.StatusInternalServerError, APIError{Error: "get_failed"})
			return
		}
		out = append(out, fc)
	}
	WriteJSON(w, http.StatusOK, map[string]any{"items": out})
}

type UpdateFieldConfigRequest struct {
	Items []FieldConfig `json:"items"`
}

func (api *API) UpdateFieldConfig(w http.ResponseWriter, r *http.Request) {
	var req UpdateFieldConfigRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}

	tx, err := api.DB.Begin(r.Context())
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "update_failed"})
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	for _, it := range req.Items {
		k := strings.TrimSpace(it.Key)
		if k == "" {
			continue
		}
		_, err := tx.Exec(r.Context(), `
			insert into field_config (key, visible)
			values ($1,$2)
			on conflict (key) do update set visible=excluded.visible
		`, k, it.Visible)
		if err != nil {
			WriteJSON(w, http.StatusInternalServerError, APIError{Error: "update_failed"})
			return
		}
	}

	if err := tx.Commit(r.Context()); err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "update_failed"})
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

