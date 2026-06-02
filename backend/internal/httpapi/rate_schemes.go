package httpapi

import (
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type RateScheme struct {
	ID     uuid.UUID          `json:"id"`
	Name   string             `json:"name"`
	Prices []RateSchemePrice  `json:"prices,omitempty"`
}

type RateSchemePrice struct {
	ProductCode string  `json:"productCode"`
	Price       float64 `json:"price"`
}

type CreateRateSchemeRequest struct {
	Name   string            `json:"name"`
	Prices []RateSchemePrice `json:"prices"`
}

func (api *API) CreateRateScheme(w http.ResponseWriter, r *http.Request) {
	var req CreateRateSchemeRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		WriteJSON(w, http.StatusUnprocessableEntity, APIError{Error: "validation_failed", Details: map[string]any{"name": "required"}})
		return
	}

	tx, err := api.DB.Begin(r.Context())
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "create_failed"})
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	var id uuid.UUID
	if err := tx.QueryRow(r.Context(), `insert into rate_schemes (name) values ($1) returning id`, req.Name).Scan(&id); err != nil {
		if strings.Contains(err.Error(), "duplicate") {
			WriteJSON(w, http.StatusConflict, APIError{Error: "rate_scheme_exists"})
			return
		}
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "create_failed"})
		return
	}

	for _, p := range req.Prices {
		if strings.TrimSpace(p.ProductCode) == "" {
			continue
		}
		if p.Price < 0 {
			continue
		}
		_, err := tx.Exec(r.Context(), `
			insert into rate_scheme_prices (scheme_id, product_code, price)
			values ($1,$2,$3)
			on conflict (scheme_id, product_code) do update set price=excluded.price
		`, id, strings.TrimSpace(p.ProductCode), p.Price)
		if err != nil {
			WriteJSON(w, http.StatusInternalServerError, APIError{Error: "create_failed"})
			return
		}
	}

	if err := tx.Commit(r.Context()); err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "create_failed"})
		return
	}

	WriteJSON(w, http.StatusCreated, map[string]any{"id": id})
}

func (api *API) ListRateSchemes(w http.ResponseWriter, r *http.Request) {
	rows, err := api.DB.Query(r.Context(), `select id, name from rate_schemes order by name asc`)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "list_failed"})
		return
	}
	defer rows.Close()

	out := []RateScheme{}
	for rows.Next() {
		var s RateScheme
		if err := rows.Scan(&s.ID, &s.Name); err != nil {
			WriteJSON(w, http.StatusInternalServerError, APIError{Error: "list_failed"})
			return
		}
		out = append(out, s)
	}
	WriteJSON(w, http.StatusOK, map[string]any{"items": out})
}

func (api *API) GetRateScheme(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "schemeID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}

	var s RateScheme
	err = api.DB.QueryRow(r.Context(), `select id, name from rate_schemes where id=$1`, id).Scan(&s.ID, &s.Name)
	if err != nil {
		if err == pgx.ErrNoRows {
			WriteJSON(w, http.StatusNotFound, APIError{Error: "not_found"})
			return
		}
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "get_failed"})
		return
	}

	rows, err := api.DB.Query(r.Context(), `
		select product_code, price
		from rate_scheme_prices
		where scheme_id=$1
		order by product_code asc
	`, id)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "get_failed"})
		return
	}
	defer rows.Close()

	for rows.Next() {
		var p RateSchemePrice
		if err := rows.Scan(&p.ProductCode, &p.Price); err != nil {
			WriteJSON(w, http.StatusInternalServerError, APIError{Error: "get_failed"})
			return
		}
		s.Prices = append(s.Prices, p)
	}

	WriteJSON(w, http.StatusOK, s)
}

func (api *API) UpdateRateScheme(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "schemeID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}
	var req CreateRateSchemeRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		WriteJSON(w, http.StatusUnprocessableEntity, APIError{Error: "validation_failed", Details: map[string]any{"name": "required"}})
		return
	}

	tx, err := api.DB.Begin(r.Context())
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "update_failed"})
		return
	}
	defer func() { _ = tx.Rollback(r.Context()) }()

	ct, err := tx.Exec(r.Context(), `update rate_schemes set name=$2 where id=$1`, id, req.Name)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "update_failed"})
		return
	}
	if ct.RowsAffected() == 0 {
		WriteJSON(w, http.StatusNotFound, APIError{Error: "not_found"})
		return
	}

	_, err = tx.Exec(r.Context(), `delete from rate_scheme_prices where scheme_id=$1`, id)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "update_failed"})
		return
	}
	for _, p := range req.Prices {
		if strings.TrimSpace(p.ProductCode) == "" || p.Price < 0 {
			continue
		}
		_, err := tx.Exec(r.Context(), `
			insert into rate_scheme_prices (scheme_id, product_code, price)
			values ($1,$2,$3)
		`, id, strings.TrimSpace(p.ProductCode), p.Price)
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

func (api *API) DeleteRateScheme(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "schemeID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}

	ct, err := api.DB.Exec(r.Context(), `delete from rate_schemes where id=$1`, id)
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

