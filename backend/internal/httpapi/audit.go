package httpapi

import (
	"context"
	"fmt"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func logFieldChanges(ctx context.Context, db *pgxpool.Pool, customerID uuid.UUID, userID, userName string, oldRow, newRow map[string]any) {
	fields := []string{"name", "country", "customer_type", "pan", "is_cash_customer", "contact_person", "phone", "email", "credit_days", "credit_limit", "credit_days_action", "credit_limit_action"}
	for _, f := range fields {
		oldV := fmt.Sprint(oldRow[f])
		newV := fmt.Sprint(newRow[f])
		if oldV == newV {
			continue
		}
		_, _ = db.Exec(ctx, `
			insert into customer_field_audit (customer_id, user_id, user_name, field_name, old_value, new_value)
			values ($1,$2,$3,$4,$5,$6)
		`, customerID, userID, userName, f, oldV, newV)
	}
}

func (api *API) GetCustomerAudit(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "customerID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}

	creditRows, _ := api.DB.Query(r.Context(), `
		select changed_at, user_name,
			old_credit_days, new_credit_days,
			old_credit_limit, new_credit_limit,
			old_credit_days_action, new_credit_days_action,
			old_credit_limit_action, new_credit_limit_action
		from credit_audit where customer_id=$1 order by changed_at desc limit 100
	`, id)

	credit := []map[string]any{}
	if creditRows != nil {
		defer creditRows.Close()
		for creditRows.Next() {
			var changedAt any
			var userName string
			var ocd, ncd *int
			var ocl, ncl *float64
			var ocda, ncda, ocla, ncla *string
			_ = creditRows.Scan(&changedAt, &userName, &ocd, &ncd, &ocl, &ncl, &ocda, &ncda, &ocla, &ncla)
			credit = append(credit, map[string]any{
				"changedAt": changedAt, "userName": userName,
				"oldCreditDays": ocd, "newCreditDays": ncd,
				"oldCreditLimit": ocl, "newCreditLimit": ncl,
				"oldCreditDaysAction": ocda, "newCreditDaysAction": ncda,
				"oldCreditLimitAction": ocla, "newCreditLimitAction": ncla,
			})
		}
	}

	fieldRows, err := api.DB.Query(r.Context(), `
		select changed_at, user_name, field_name, old_value, new_value
		from customer_field_audit where customer_id=$1 order by changed_at desc limit 200
	`, id)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "audit_failed"})
		return
	}
	defer fieldRows.Close()

	fields := []map[string]any{}
	for fieldRows.Next() {
		var changedAt any
		var userName, fieldName string
		var oldV, newV *string
		if err := fieldRows.Scan(&changedAt, &userName, &fieldName, &oldV, &newV); err != nil {
			continue
		}
		fields = append(fields, map[string]any{
			"changedAt": changedAt, "userName": userName, "fieldName": fieldName,
			"oldValue": oldV, "newValue": newV,
		})
	}

	WriteJSON(w, http.StatusOK, map[string]any{"creditPolicy": credit, "fieldChanges": fields})
}

func fetchCustomerAuditRow(ctx context.Context, db *pgxpool.Pool, id uuid.UUID) (map[string]any, error) {
	row := db.QueryRow(ctx, `
		select name, country, customer_type::text, coalesce(pan,''), is_cash_customer,
			coalesce(contact_person,''), coalesce(phone,''), coalesce(email,''),
			credit_days, credit_limit, credit_days_action::text, credit_limit_action::text
		from customers where id=$1
	`, id)
	var name, country, ct, pan, cp, phone, email, cda, cla string
	var isCash bool
	var cd int
	var cl float64
	if err := row.Scan(&name, &country, &ct, &pan, &isCash, &cp, &phone, &email, &cd, &cl, &cda, &cla); err != nil {
		return nil, err
	}
	return map[string]any{
		"name": name, "country": country, "customer_type": ct, "pan": pan,
		"is_cash_customer": isCash, "contact_person": cp, "phone": phone, "email": email,
		"credit_days": cd, "credit_limit": cl, "credit_days_action": cda, "credit_limit_action": cla,
	}, nil
}
