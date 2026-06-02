package httpapi

import (
	"context"
	"net/http"
)

type FeatureToggle struct {
	Key     string `json:"key"`
	Label   string `json:"label"`
	Enabled bool   `json:"enabled"`
}

func (api *API) ListFeatureToggles(w http.ResponseWriter, r *http.Request) {
	rows, err := api.DB.Query(r.Context(), `select key, label, enabled from feature_toggles order by key`)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "list_failed"})
		return
	}
	defer rows.Close()
	items := []FeatureToggle{}
	for rows.Next() {
		var t FeatureToggle
		if err := rows.Scan(&t.Key, &t.Label, &t.Enabled); err != nil {
			WriteJSON(w, http.StatusInternalServerError, APIError{Error: "list_failed"})
			return
		}
		items = append(items, t)
	}
	WriteJSON(w, http.StatusOK, map[string]any{"items": items})
}

type UpdateFeatureTogglesRequest struct {
	Items []FeatureToggle `json:"items"`
}

func (api *API) UpdateFeatureToggles(w http.ResponseWriter, r *http.Request) {
	var req UpdateFeatureTogglesRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}
	for _, it := range req.Items {
		_, _ = api.DB.Exec(r.Context(), `
			update feature_toggles set enabled=$2, updated_at=now() where key=$1
		`, it.Key, it.Enabled)
	}
	WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (api *API) IsFeatureEnabled(ctx context.Context, key string) bool {
	var enabled bool
	err := api.DB.QueryRow(ctx, `select enabled from feature_toggles where key=$1`, key).Scan(&enabled)
	return err == nil && enabled
}
