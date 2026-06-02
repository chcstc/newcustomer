package httpapi

import (
	"context"
	"net/http"
	"regexp"
	"strings"
)

var customerCodePattern = regexp.MustCompile(`^CG[0-9]{5}$`)

func normalizeCustomerCode(code string) string {
	return strings.ToUpper(strings.TrimSpace(code))
}

func isValidCustomerCodeFormat(code string) bool {
	return customerCodePattern.MatchString(normalizeCustomerCode(code))
}

func (api *API) peekNextCustomerCode(ctx context.Context) (string, error) {
	var code string
	err := api.DB.QueryRow(ctx, `select peek_next_customer_code()`).Scan(&code)
	return code, err
}

func (api *API) allocateCustomerCode(ctx context.Context) (string, error) {
	var code string
	err := api.DB.QueryRow(ctx, `select allocate_customer_code()`).Scan(&code)
	return code, err
}

func (api *API) GetNextCustomerCode(w http.ResponseWriter, r *http.Request) {
	code, err := api.peekNextCustomerCode(r.Context())
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "next_code_failed"})
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{
		"code":        code,
		"prefix":      "CG",
		"format":      "CG#####",
		"description": "Next available customer code (not reserved until save)",
	})
}

type transactionRef struct {
	Source   string `json:"source"`
	RefCount int64  `json:"refCount"`
}

func (api *API) customerTransactionRefs(ctx context.Context, customerID interface{}) ([]transactionRef, error) {
	rows, err := api.DB.Query(ctx, `select source, ref_count from customer_transaction_usage($1)`, customerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []transactionRef{}
	for rows.Next() {
		var ref transactionRef
		if err := rows.Scan(&ref.Source, &ref.RefCount); err != nil {
			return nil, err
		}
		if ref.RefCount > 0 {
			out = append(out, ref)
		}
	}
	return out, rows.Err()
}

func formatTransactionBlockMessage(refs []transactionRef) string {
	if len(refs) == 0 {
		return "Customer cannot be deleted because it is used in transactions."
	}
	parts := make([]string, 0, len(refs))
	for _, r := range refs {
		switch r.Source {
		case "billing":
			parts = append(parts, "billing")
		case "sales":
			parts = append(parts, "sales")
		case "financial":
			parts = append(parts, "financial")
		default:
			parts = append(parts, r.Source)
		}
	}
	return "Customer cannot be deleted: referenced in " + strings.Join(parts, ", ") + " transaction(s)."
}
