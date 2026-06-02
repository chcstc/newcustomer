package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

func (api *API) EvaluateCustomerCredit(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "customerID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}

	amount := parseFloatQuery(r.URL.Query().Get("amount"), 0)

	result, err := api.evaluateCredit(r.Context(), id, amount)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "credit_check_failed"})
		return
	}
	WriteJSON(w, http.StatusOK, result)
}

func (api *API) evaluateCredit(ctx context.Context, customerID uuid.UUID, newInvoiceAmount float64) (map[string]any, error) {
	var raw []byte
	err := api.DB.QueryRow(ctx, `select evaluate_customer_credit($1, $2)`, customerID, newInvoiceAmount).Scan(&raw)
	if err != nil {
		return nil, err
	}
	out := map[string]any{}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, err
	}
	return out, nil
}

func parseFloatQuery(v string, def float64) float64 {
	if v == "" {
		return def
	}
	f, err := strconv.ParseFloat(v, 64)
	if err != nil {
		return def
	}
	return f
}
