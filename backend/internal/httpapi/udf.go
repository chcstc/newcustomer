package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

type UDFDefinition struct {
	ID       uuid.UUID      `json:"id"`
	Name     string         `json:"name"`
	Type     string         `json:"type"` // text|number|date|dropdown
	Options  map[string]any `json:"options,omitempty"`
	IsActive bool           `json:"isActive"`
}

type CreateUDFDefinitionRequest struct {
	Name    string         `json:"name"`
	Type    string         `json:"type"`
	Options map[string]any `json:"options"`
}

func (api *API) CreateUDFDefinition(w http.ResponseWriter, r *http.Request) {
	var req CreateUDFDefinitionRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	req.Type = strings.TrimSpace(req.Type)
	if req.Name == "" {
		WriteJSON(w, http.StatusUnprocessableEntity, APIError{Error: "validation_failed", Details: map[string]any{"name": "required"}})
		return
	}
	if req.Type != "text" && req.Type != "number" && req.Type != "date" && req.Type != "dropdown" {
		WriteJSON(w, http.StatusUnprocessableEntity, APIError{Error: "validation_failed", Details: map[string]any{"type": "invalid"}})
		return
	}

	var count int
	_ = api.DB.QueryRow(r.Context(), `select count(*) from udf_definitions`).Scan(&count)
	if count >= 20 {
		WriteJSON(w, http.StatusConflict, APIError{Error: "udf_limit_reached", Details: map[string]any{"message": "Maximum 20 UDF definitions allowed"}})
		return
	}

	var id uuid.UUID
	err := api.DB.QueryRow(r.Context(), `
		insert into udf_definitions (name, type, options)
		values ($1,$2,$3)
		returning id
	`, req.Name, req.Type, jsonOrNull(req.Options)).Scan(&id)
	if err != nil {
		if strings.Contains(err.Error(), "duplicate") {
			WriteJSON(w, http.StatusConflict, APIError{Error: "udf_exists"})
			return
		}
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "create_failed"})
		return
	}

	WriteJSON(w, http.StatusCreated, map[string]any{"id": id})
}

func (api *API) ListUDFDefinitions(w http.ResponseWriter, r *http.Request) {
	rows, err := api.DB.Query(r.Context(), `
		select id, name, type, options, is_active
		from udf_definitions
		order by name asc
	`)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "list_failed"})
		return
	}
	defer rows.Close()

	out := []UDFDefinition{}
	for rows.Next() {
		var d UDFDefinition
		if err := rows.Scan(&d.ID, &d.Name, &d.Type, &d.Options, &d.IsActive); err != nil {
			WriteJSON(w, http.StatusInternalServerError, APIError{Error: "list_failed"})
			return
		}
		out = append(out, d)
	}
	WriteJSON(w, http.StatusOK, map[string]any{"items": out})
}

type UpdateUDFDefinitionRequest struct {
	Name     string         `json:"name"`
	Type     string         `json:"type"`
	Options  map[string]any `json:"options"`
	IsActive bool           `json:"isActive"`
}

func (api *API) UpdateUDFDefinition(w http.ResponseWriter, r *http.Request) {
	udfID, err := uuid.Parse(chi.URLParam(r, "udfID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}

	var req UpdateUDFDefinitionRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Type = strings.TrimSpace(req.Type)
	if req.Name == "" {
		WriteJSON(w, http.StatusUnprocessableEntity, APIError{Error: "validation_failed", Details: map[string]any{"name": "required"}})
		return
	}
	if req.Type != "text" && req.Type != "number" && req.Type != "date" && req.Type != "dropdown" {
		WriteJSON(w, http.StatusUnprocessableEntity, APIError{Error: "validation_failed", Details: map[string]any{"type": "invalid"}})
		return
	}

	ct, err := api.DB.Exec(r.Context(), `
		update udf_definitions set name=$2, type=$3, options=$4, is_active=$5
		where id=$1
	`, udfID, req.Name, req.Type, jsonOrNull(req.Options), req.IsActive)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "update_failed"})
		return
	}
	if ct.RowsAffected() == 0 {
		WriteJSON(w, http.StatusNotFound, APIError{Error: "not_found"})
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (api *API) DeleteUDFDefinition(w http.ResponseWriter, r *http.Request) {
	udfID, err := uuid.Parse(chi.URLParam(r, "udfID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}

	ct, err := api.DB.Exec(r.Context(), `delete from udf_definitions where id=$1`, udfID)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "delete_failed"})
		return
	}
	if ct.RowsAffected() == 0 {
		WriteJSON(w, http.StatusNotFound, APIError{Error: "not_found"})
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func upsertUDFValues(ctx context.Context, pool *pgxpool.Pool, customerID uuid.UUID, udfValues map[string]any) error {
	if udfValues == nil {
		return nil
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	for udfIDStr, v := range udfValues {
		udfID, err := uuid.Parse(udfIDStr)
		if err != nil {
			continue
		}
		b, _ := json.Marshal(v)
		_, err = tx.Exec(ctx, `
			insert into customer_udf_values (customer_id, udf_id, value)
			values ($1,$2,$3)
			on conflict (customer_id, udf_id) do update set value=excluded.value
		`, customerID, udfID, jsonRaw(b))
		if err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func getUDFValues(ctx context.Context, pool *pgxpool.Pool, customerID uuid.UUID) (map[string]any, error) {
	rows, err := pool.Query(ctx, `
		select udf_id, value
		from customer_udf_values
		where customer_id = $1
	`, customerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := map[string]any{}
	for rows.Next() {
		var udfID uuid.UUID
		var raw jsonRaw
		if err := rows.Scan(&udfID, &raw); err != nil {
			return nil, err
		}
		var v any
		_ = json.Unmarshal(raw, &v)
		out[udfID.String()] = v
	}
	return out, nil
}

