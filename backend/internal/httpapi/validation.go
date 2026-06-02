package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type MissingField struct {
	Key     string `json:"key"`
	Label   string `json:"label"`
	Message string `json:"message"`
}

type SQLStatement struct {
	Purpose string `json:"purpose"`
	SQL     string `json:"sql"`
}

type ValidationResult struct {
	Details       map[string]any `json:"details"`
	MissingFields []MissingField `json:"missingFields"`
	SQL           []SQLStatement `json:"sql"`
}

func (api *API) validateCustomerSQL(ctx context.Context, payload map[string]any, isCreate bool) (ValidationResult, error) {
	b, err := json.Marshal(payload)
	if err != nil {
		return ValidationResult{}, err
	}

	var errJSON []byte
	err = api.DB.QueryRow(ctx, `select validate_customer_payload($1::jsonb, $2)`, b, isCreate).Scan(&errJSON)
	if err != nil {
		return ValidationResult{}, err
	}

	details := map[string]any{}
	if len(errJSON) > 0 && string(errJSON) != "{}" && string(errJSON) != "null" {
		_ = json.Unmarshal(errJSON, &details)
	}

	labels, err := api.fieldRuleLabels(ctx)
	if err != nil {
		return ValidationResult{}, err
	}

	missing := []MissingField{}
	for k, v := range details {
		msg := fmt.Sprint(v)
		missing = append(missing, MissingField{
			Key:     k,
			Label:   labels[k],
			Message: msg,
		})
	}

	sqlPreview := []SQLStatement{
		{
			Purpose: "validate",
			SQL:     fmt.Sprintf("SELECT validate_customer_payload('%s'::jsonb, %t);", escapeSQLLiteral(string(b)), isCreate),
		},
	}
	if isCreate {
		sqlPreview = append(sqlPreview, SQLStatement{
			Purpose: "insert",
			SQL:     customerInsertSQLPreview(payload),
		})
	} else if id, ok := payload["id"].(string); ok && id != "" {
		sqlPreview = append(sqlPreview, SQLStatement{
			Purpose: "update",
			SQL:     customerUpdateSQLPreview(id, payload),
		})
	}

	return ValidationResult{
		Details:       details,
		MissingFields: missing,
		SQL:           sqlPreview,
	}, nil
}

func (api *API) fieldRuleLabels(ctx context.Context) (map[string]string, error) {
	rows, err := api.DB.Query(ctx, `select field_key, label from customer_field_rules`)
	if err != nil {
		// migration not applied yet — fallback labels
		return defaultFieldLabels(), nil
	}
	defer rows.Close()

	out := map[string]string{}
	for rows.Next() {
		var k, l string
		if err := rows.Scan(&k, &l); err != nil {
			return nil, err
		}
		out[k] = l
	}
	if len(out) == 0 {
		return defaultFieldLabels(), nil
	}
	return out, nil
}

func defaultFieldLabels() map[string]string {
	return map[string]string{
		"code":            "Customer Code",
		"name":            "Customer Name",
		"country":         "Country",
		"pan":             "PAN",
		"contactPerson":   "Contact Person",
		"phone":           "Phone",
		"email":           "Email",
		"billingAddress1": "Billing Address",
		"billingCity":     "Billing City",
		"notifPhone":      "Notification Phone",
		"notifEmailTo":    "Notification Email",
		"creditDays":      "Credit Days",
		"creditLimit":     "Credit Limit",
	}
}

func writeValidationFailed(w http.ResponseWriter, vr ValidationResult) {
	for i := range vr.MissingFields {
		if vr.MissingFields[i].Label == "" {
			if lbl, ok := defaultFieldLabels()[vr.MissingFields[i].Key]; ok {
				vr.MissingFields[i].Label = lbl
			} else {
				vr.MissingFields[i].Label = vr.MissingFields[i].Key
			}
		}
	}
	WriteJSON(w, 422, map[string]any{
		"error":         "validation_failed",
		"details":       vr.Details,
		"missingFields": vr.MissingFields,
		"sql":           vr.SQL,
	})
}

func customerPayloadFromCreate(req CreateCustomerRequest) map[string]any {
	return map[string]any{
		"code":            req.Code,
		"name":            req.Name,
		"country":         req.Country,
		"customerType":    string(req.CustomerType),
		"pan":             req.PAN,
		"isCashCustomer":  req.IsCashCustomer,
		"contactPerson":   req.ContactPerson,
		"phone":           req.Phone,
		"email":           req.Email,
		"billingAddress":  req.BillingAddress,
		"shippingAddress": req.ShippingAddress,
		"creditDays":      req.CreditDays,
		"creditLimit":     req.CreditLimit,
		"notifications":   req.Notifications,
	}
}

func customerPayloadFromUpdate(id uuid.UUID, req UpdateCustomerRequest) map[string]any {
	return map[string]any{
		"id":               id.String(),
		"name":             req.Name,
		"country":          req.Country,
		"customerType":     string(req.CustomerType),
		"pan":              req.PAN,
		"isCashCustomer":   req.IsCashCustomer,
		"contactPerson":    req.ContactPerson,
		"phone":            req.Phone,
		"email":            req.Email,
		"billingAddress":   req.BillingAddress,
		"shippingAddress":  req.ShippingAddress,
		"creditDays":       req.CreditDays,
		"creditLimit":      req.CreditLimit,
		"notifications":    req.Notifications,
	}
}

func customerInsertSQLPreview(p map[string]any) string {
	code := strVal(p, "code")
	name := strVal(p, "name")
	country := strVal(p, "country")
	ct := strVal(p, "customerType")
	pan := strVal(p, "pan")
	isCash := boolVal(p, "isCashCustomer")
	return fmt.Sprintf(`INSERT INTO customers (
  code, name, country, customer_type,
  pan, is_cash_customer,
  contact_person, phone, email,
  billing_address, shipping_address,
  credit_days, credit_days_action, credit_limit, credit_limit_action,
  rate_scheme_id, notification_prefs
) VALUES (
  %s, %s, %s, %s,
  %s, %t,
  %s, %s, %s,
  %s::jsonb, %s::jsonb,
  %d, %s, %s, %s,
  %s, %s::jsonb
) RETURNING id;`,
		quote(code), quote(name), quote(country), quote(ct),
		quoteOrNull(pan), isCash,
		quote(strVal(p, "contactPerson")), quote(strVal(p, "phone")), quote(strVal(p, "email")),
		jsonPreview(p["billingAddress"]), jsonPreview(p["shippingAddress"]),
		intVal(p, "creditDays"), quote("IGNORE"), fmt.Sprintf("%g", floatVal(p, "creditLimit")), quote("IGNORE"),
		"NULL", jsonPreview(p["notifications"]),
	)
}

func customerUpdateSQLPreview(id string, p map[string]any) string {
	return fmt.Sprintf(`UPDATE customers SET
  name=%s, country=%s, customer_type=%s,
  pan=%s, is_cash_customer=%t,
  contact_person=%s, phone=%s, email=%s,
  billing_address=%s::jsonb, shipping_address=%s::jsonb,
  credit_days=%d, credit_limit=%s,
  notification_prefs=%s::jsonb
WHERE id=%s;`,
		quote(strVal(p, "name")), quote(strVal(p, "country")), quote(strVal(p, "customerType")),
		quoteOrNull(strVal(p, "pan")), boolVal(p, "isCashCustomer"),
		quote(strVal(p, "contactPerson")), quote(strVal(p, "phone")), quote(strVal(p, "email")),
		jsonPreview(p["billingAddress"]), jsonPreview(p["shippingAddress"]),
		intVal(p, "creditDays"), fmt.Sprintf("%g", floatVal(p, "creditLimit")),
		jsonPreview(p["notifications"]),
		quote(id),
	)
}

func escapeSQLLiteral(s string) string {
	return strings.ReplaceAll(s, `'`, `''`)
}

func quote(s string) string {
	return `'` + escapeSQLLiteral(s) + `'`
}

func quoteOrNull(s string) string {
	if strings.TrimSpace(s) == "" {
		return "NULL"
	}
	return quote(s)
}

func strVal(p map[string]any, k string) string {
	if v, ok := p[k]; ok && v != nil {
		return strings.TrimSpace(fmt.Sprint(v))
	}
	return ""
}

func boolVal(p map[string]any, k string) bool {
	if v, ok := p[k].(bool); ok {
		return v
	}
	return false
}

func intVal(p map[string]any, k string) int {
	switch v := p[k].(type) {
	case int:
		return v
	case float64:
		return int(v)
	default:
		return 0
	}
}

func floatVal(p map[string]any, k string) float64 {
	switch v := p[k].(type) {
	case float64:
		return v
	case int:
		return float64(v)
	default:
		return 0
	}
}

func jsonPreview(v any) string {
	if v == nil {
		return `'{}'`
	}
	b, err := json.Marshal(v)
	if err != nil {
		return `'{}'`
	}
	return `'` + escapeSQLLiteral(string(b)) + `'`
}

// ListCustomerFieldRules returns SQL-defined field requirements for the UI.
func (api *API) ListCustomerFieldRules(w http.ResponseWriter, r *http.Request) {
	rows, err := api.DB.Query(r.Context(), `
		select field_key, label, required, section, sort_order, coalesce(help_text,'')
		from customer_field_rules
		order by sort_order asc, field_key asc
	`)
	if err != nil {
		if err == pgx.ErrNoRows {
			WriteJSON(w, http.StatusOK, map[string]any{"items": []any{}, "validationSql": defaultValidationSQL()})
			return
		}
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "field_rules_failed"})
		return
	}
	defer rows.Close()

	type rule struct {
		FieldKey  string `json:"fieldKey"`
		Label     string `json:"label"`
		Required  bool   `json:"required"`
		Section   string `json:"section"`
		SortOrder int    `json:"sortOrder"`
		HelpText  string `json:"helpText,omitempty"`
	}
	items := []rule{}
	for rows.Next() {
		var it rule
		if err := rows.Scan(&it.FieldKey, &it.Label, &it.Required, &it.Section, &it.SortOrder, &it.HelpText); err != nil {
			WriteJSON(w, http.StatusInternalServerError, APIError{Error: "field_rules_failed"})
			return
		}
		items = append(items, it)
	}

	WriteJSON(w, http.StatusOK, map[string]any{
		"items":         items,
		"validationSql": defaultValidationSQL(),
	})
}

func defaultValidationSQL() string {
	return `SELECT validate_customer_payload($1::jsonb, $2);`
}
