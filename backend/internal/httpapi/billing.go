package httpapi

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

type CheckCreditRequest struct {
	CustomerID    uuid.UUID `json:"customerId"`
	InvoiceAmount float64   `json:"invoiceAmount"`
}

type CreateInvoiceRequest struct {
	CustomerID              uuid.UUID      `json:"customerId"`
	Amount                  float64        `json:"amount"`
	ShippingAddress         map[string]any `json:"shippingAddress,omitempty"`
	ConfirmCreditWarning    bool           `json:"confirmCreditWarning"`
	ProductCode             string         `json:"productCode,omitempty"`
}

func (api *API) CheckInvoiceCredit(w http.ResponseWriter, r *http.Request) {
	var req CheckCreditRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}
	result, err := api.evaluateCredit(r.Context(), req.CustomerID, req.InvoiceAmount)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "credit_check_failed"})
		return
	}
	WriteJSON(w, http.StatusOK, result)
}

func (api *API) CreateInvoice(w http.ResponseWriter, r *http.Request) {
	var req CreateInvoiceRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}
	if req.Amount < 0 {
		WriteJSON(w, http.StatusUnprocessableEntity, APIError{Error: "validation_failed", Details: map[string]any{"amount": "must be >= 0"}})
		return
	}

	credit, err := api.evaluateCredit(r.Context(), req.CustomerID, req.Amount)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "credit_check_failed"})
		return
	}

	blocked, _ := credit["blocked"].(bool)
	if blocked {
		WriteJSON(w, http.StatusConflict, map[string]any{
			"error":   "credit_blocked",
			"message": "Invoice creation blocked by credit policy.",
			"credit":  credit,
		})
		return
	}

	requiresWarn, _ := credit["requiresWarning"].(bool)
	if requiresWarn && !req.ConfirmCreditWarning {
		WriteJSON(w, http.StatusConflict, map[string]any{
			"error":            "credit_warning",
			"message":          "Credit policy warning — confirm to continue billing.",
			"credit":           credit,
			"requiresConfirm":  true,
		})
		return
	}

	var cust struct {
		Name            string
		BillingAddress  []byte
		RateSchemeID    *uuid.UUID
		CreditDays      int
		Notifications   []byte
	}
	err = api.DB.QueryRow(r.Context(), `
		select name, billing_address, rate_scheme_id, credit_days, notification_prefs
		from customers where id=$1
	`, req.CustomerID).Scan(&cust.Name, &cust.BillingAddress, &cust.RateSchemeID, &cust.CreditDays, &cust.Notifications)
	if err != nil {
		WriteJSON(w, http.StatusNotFound, APIError{Error: "customer_not_found"})
		return
	}

	amount := req.Amount
	if req.ProductCode != "" && cust.RateSchemeID != nil {
		var price *float64
		_ = api.DB.QueryRow(r.Context(), `
			select price from rate_scheme_prices where scheme_id=$1 and product_code=$2
		`, *cust.RateSchemeID, strings.TrimSpace(req.ProductCode)).Scan(&price)
		if price != nil {
			amount = *price
		}
	}

	dueDate := time.Now().AddDate(0, 0, cust.CreditDays)
	if cust.CreditDays <= 0 {
		dueDate = time.Now().AddDate(0, 0, 30)
	}

	invoiceNo := fmt.Sprintf("INV-%d", time.Now().Unix()%1000000)
	var invoiceID uuid.UUID
	shipping := jsonOrNull(req.ShippingAddress)
	err = api.DB.QueryRow(r.Context(), `
		insert into customer_invoices (
			customer_id, invoice_no, amount, invoice_date, due_date,
			billing_address, shipping_address, rate_scheme_id
		) values ($1,$2,$3,current_date,$4,$5,$6,$7)
		returning id
	`, req.CustomerID, invoiceNo, amount, dueDate.Format("2006-01-02"),
		cust.BillingAddress, shipping, cust.RateSchemeID).Scan(&invoiceID)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "invoice_failed"})
		return
	}

	_, _ = api.DB.Exec(r.Context(), `
		insert into billing_transactions (customer_id) values ($1)
	`, req.CustomerID)

	u := UserFromContext(r.Context())
	_ = api.queueNotifications(r.Context(), req.CustomerID, "bill_created", map[string]string{
		"invoice_no":    invoiceNo,
		"amount":        fmt.Sprintf("%.2f", amount),
		"due_date":      dueDate.Format("2006-01-02"),
		"customer_name": cust.Name,
	}, u)

	WriteJSON(w, http.StatusCreated, map[string]any{
		"id":         invoiceID,
		"invoiceNo":  invoiceNo,
		"amount":     amount,
		"dueDate":    dueDate.Format("2006-01-02"),
		"credit":     credit,
	})
}

func (api *API) RecordPayment(w http.ResponseWriter, r *http.Request) {
	invoiceID, err := uuid.Parse(chi.URLParam(r, "invoiceID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}
	var req struct {
		Amount float64 `json:"amount"`
	}
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}

	var customerID uuid.UUID
	var invoiceNo string
	err = api.DB.QueryRow(r.Context(), `
		update customer_invoices set paid_amount = paid_amount + $2
		where id=$1
		returning customer_id, invoice_no
	`, invoiceID, req.Amount).Scan(&customerID, &invoiceNo)
	if err != nil {
		WriteJSON(w, http.StatusNotFound, APIError{Error: "not_found"})
		return
	}

	u := UserFromContext(r.Context())
	_ = api.queueNotifications(r.Context(), customerID, "payment_receipt", map[string]string{
		"invoice_no": invoiceNo,
		"amount":     fmt.Sprintf("%.2f", req.Amount),
	}, u)

	WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}
