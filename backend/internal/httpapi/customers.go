package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"cstc-cms/internal/validate"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type CreditAction string

const (
	CreditIgnore CreditAction = "IGNORE"
	CreditWarn   CreditAction = "WARN"
	CreditBlock  CreditAction = "BLOCK"
)

type CustomerType string

const (
	CustomerOther          CustomerType = "OTHER"
	CustomerProprietorship CustomerType = "PROPRIETORSHIP"
	CustomerPvtLtd         CustomerType = "PVT_LTD"
)

type Customer struct {
	ID   uuid.UUID `json:"id"`
	Code string    `json:"code"`
	Name string    `json:"name"`

	Country      string       `json:"country"`
	CustomerType CustomerType `json:"customerType"`

	PAN           string `json:"pan,omitempty"`
	IsCashCustomer bool  `json:"isCashCustomer"`

	ContactPerson string `json:"contactPerson,omitempty"`
	Phone         string `json:"phone,omitempty"`
	Email         string `json:"email,omitempty"`

	BillingAddress  map[string]any `json:"billingAddress,omitempty"`
	ShippingAddress map[string]any `json:"shippingAddress,omitempty"`

	CreditDays       int         `json:"creditDays"`
	CreditDaysAction CreditAction `json:"creditDaysAction"`
	CreditLimit      float64     `json:"creditLimit"`
	CreditLimitAction CreditAction `json:"creditLimitAction"`

	RateSchemeID *uuid.UUID     `json:"rateSchemeId,omitempty"`
	Notifications map[string]any `json:"notifications"`

	UDFValues map[string]any `json:"udfValues,omitempty"` // udf_id -> value
}

type CreateCustomerRequest struct {
	Code string `json:"code"`
	Name string `json:"name"`

	Country      string       `json:"country"`
	CustomerType CustomerType `json:"customerType"`

	PAN            string `json:"pan"`
	IsCashCustomer bool   `json:"isCashCustomer"`

	ContactPerson string `json:"contactPerson"`
	Phone         string `json:"phone"`
	Email         string `json:"email"`

	BillingAddress  map[string]any `json:"billingAddress"`
	ShippingAddress map[string]any `json:"shippingAddress"`

	CreditDays        int          `json:"creditDays"`
	CreditDaysAction  CreditAction `json:"creditDaysAction"`
	CreditLimit       float64      `json:"creditLimit"`
	CreditLimitAction CreditAction `json:"creditLimitAction"`

	RateSchemeID *uuid.UUID     `json:"rateSchemeId"`
	Notifications map[string]any `json:"notifications"`

	UDFValues map[string]any `json:"udfValues"`

	ConfirmDuplicatePAN bool `json:"confirmDuplicatePAN"`
}

type UpdateCustomerRequest struct {
	Name string `json:"name"`

	Country      string       `json:"country"`
	CustomerType CustomerType `json:"customerType"`

	PAN            string `json:"pan"`
	IsCashCustomer bool   `json:"isCashCustomer"`

	ContactPerson string `json:"contactPerson"`
	Phone         string `json:"phone"`
	Email         string `json:"email"`

	BillingAddress  map[string]any `json:"billingAddress"`
	ShippingAddress map[string]any `json:"shippingAddress"`

	CreditDays        int          `json:"creditDays"`
	CreditDaysAction  CreditAction `json:"creditDaysAction"`
	CreditLimit       float64      `json:"creditLimit"`
	CreditLimitAction CreditAction `json:"creditLimitAction"`

	RateSchemeID *uuid.UUID     `json:"rateSchemeId"`
	Notifications map[string]any `json:"notifications"`

	UDFValues map[string]any `json:"udfValues"`

	ConfirmDuplicatePAN bool `json:"confirmDuplicatePAN"`
}

func (api *API) CreateCustomer(w http.ResponseWriter, r *http.Request) {
	var req CreateCustomerRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}

	req.Code = normalizeCustomerCode(req.Code)
	req.Name = strings.TrimSpace(req.Name)
	req.Country = strings.TrimSpace(req.Country)
	req.PAN = strings.TrimSpace(req.PAN)

	if req.Code == "" {
		code, allocErr := api.allocateCustomerCode(r.Context())
		if allocErr != nil {
			WriteJSON(w, http.StatusInternalServerError, APIError{Error: "code_generation_failed"})
			return
		}
		req.Code = code
	} else if !isValidCustomerCodeFormat(req.Code) {
		WriteJSON(w, http.StatusUnprocessableEntity, APIError{
			Error:   "validation_failed",
			Details: map[string]any{"code": "Customer Code must be CG followed by 5 digits (e.g. CG00001)"},
		})
		return
	}

	if !isValidCreditAction(req.CreditDaysAction) {
		req.CreditDaysAction = CreditIgnore
	}
	if !isValidCreditAction(req.CreditLimitAction) {
		req.CreditLimitAction = CreditIgnore
	}
	if !isValidCustomerType(req.CustomerType) {
		req.CustomerType = CustomerOther
	}

	vr, err := api.validateCustomerSQL(r.Context(), customerPayloadFromCreate(req), true)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "validation_failed"})
		return
	}
	if len(vr.Details) > 0 {
		writeValidationFailed(w, vr)
		return
	}

	// Duplicate PAN warning (FR-018..FR-022)
	if duplicateExists, dupList, elevated, err := api.checkPANDuplicates(r.Context(), req.PAN, req.Country, req.CustomerType, uuid.Nil); err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "pan_check_failed"})
		return
	} else if duplicateExists && !req.ConfirmDuplicatePAN {
		WriteJSON(w, http.StatusConflict, map[string]any{
			"error":            "pan_duplicate",
			"message":          "This PAN is already used in an existing customer. Continue?",
			"duplicates":       dupList,
			"elevatedWarning":  elevated,
			"requiresConfirm":  true,
		})
		return
	}

	u := UserFromContext(r.Context())

	var id uuid.UUID
	err = api.DB.QueryRow(r.Context(), `
		insert into customers (
			code, name, country, customer_type,
			pan, is_cash_customer,
			contact_person, phone, email,
			billing_address, shipping_address,
			credit_days, credit_days_action, credit_limit, credit_limit_action,
			rate_scheme_id, notification_prefs
		)
		values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
		returning id
	`,
		req.Code, req.Name, req.Country, string(req.CustomerType),
		nullableText(req.PAN), req.IsCashCustomer,
		nullableText(req.ContactPerson), nullableText(req.Phone), nullableText(req.Email),
		jsonOrNull(req.BillingAddress), jsonOrNull(req.ShippingAddress),
		req.CreditDays, string(req.CreditDaysAction), req.CreditLimit, string(req.CreditLimitAction),
		req.RateSchemeID, jsonOrEmpty(req.Notifications),
	).Scan(&id)

	if err != nil {
		if strings.Contains(err.Error(), "duplicate key value") {
			WriteJSON(w, http.StatusConflict, APIError{Error: "customer_code_exists"})
			return
		}
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "create_failed"})
		return
	}

	if err := upsertUDFValues(r.Context(), api.DB, id, req.UDFValues); err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "udf_save_failed"})
		return
	}

	// Audit credit configuration changes at creation too (NFR: audit trail)
	_, _ = api.DB.Exec(r.Context(), `
		insert into credit_audit (
			customer_id, user_id, user_name,
			old_credit_days, new_credit_days,
			old_credit_limit, new_credit_limit,
			old_credit_days_action, new_credit_days_action,
			old_credit_limit_action, new_credit_limit_action
		) values ($1,$2,$3,null,$4,null,$5,null,$6,null,$7)
	`, id, u.ID, u.Name, req.CreditDays, req.CreditLimit, string(req.CreditDaysAction), string(req.CreditLimitAction))

	vr.SQL = append(vr.SQL, SQLStatement{
		Purpose: "credit_audit",
		SQL:     fmt.Sprintf(`INSERT INTO credit_audit (customer_id, user_id, user_name, new_credit_days, new_credit_limit, new_credit_days_action, new_credit_limit_action) VALUES ('%s', '%s', '%s', %d, %g, '%s', '%s');`, id, u.ID, u.Name, req.CreditDays, req.CreditLimit, req.CreditDaysAction, req.CreditLimitAction),
	})
	WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "sql": vr.SQL})
}

func (api *API) ListCustomers(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("query"))
	limit := parseInt(r.URL.Query().Get("limit"), 50)
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	offset := parseInt(r.URL.Query().Get("offset"), 0)
	if offset < 0 {
		offset = 0
	}

	rows, err := api.DB.Query(r.Context(), `
		select id, code, name, country, customer_type, coalesce(pan,''), is_cash_customer
		from customers
		where ($1 = '' or code ilike '%'||$1||'%' or name ilike '%'||$1||'%' or coalesce(pan,'') ilike '%'||$1||'%')
		order by created_at desc
		limit $2 offset $3
	`, q, limit, offset)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "list_failed"})
		return
	}
	defer rows.Close()

	type item struct {
		ID            uuid.UUID    `json:"id"`
		Code          string       `json:"code"`
		Name          string       `json:"name"`
		Country       string       `json:"country"`
		CustomerType  CustomerType `json:"customerType"`
		PAN           string       `json:"pan,omitempty"`
		IsCashCustomer bool        `json:"isCashCustomer"`
	}
	out := []item{}
	for rows.Next() {
		var it item
		var ct string
		if err := rows.Scan(&it.ID, &it.Code, &it.Name, &it.Country, &ct, &it.PAN, &it.IsCashCustomer); err != nil {
			WriteJSON(w, http.StatusInternalServerError, APIError{Error: "list_failed"})
			return
		}
		it.CustomerType = CustomerType(ct)
		out = append(out, it)
	}

	WriteJSON(w, http.StatusOK, map[string]any{"items": out, "limit": limit, "offset": offset})
}

func (api *API) GetCustomer(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "customerID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}

	row := api.DB.QueryRow(r.Context(), `
		select
			id, code, name, country, customer_type,
			coalesce(pan,''), is_cash_customer,
			coalesce(contact_person,''), coalesce(phone,''), coalesce(email,''),
			billing_address, shipping_address,
			credit_days, credit_days_action, credit_limit, credit_limit_action,
			rate_scheme_id,
			notification_prefs
		from customers
		where id = $1
	`, id)

	var c Customer
	var ct string
	var cdAct string
	var clAct string
	err = row.Scan(
		&c.ID, &c.Code, &c.Name, &c.Country, &ct,
		&c.PAN, &c.IsCashCustomer,
		&c.ContactPerson, &c.Phone, &c.Email,
		&c.BillingAddress, &c.ShippingAddress,
		&c.CreditDays, &cdAct, &c.CreditLimit, &clAct,
		&c.RateSchemeID,
		&c.Notifications,
	)
	if err != nil {
		if err == pgx.ErrNoRows {
			WriteJSON(w, http.StatusNotFound, APIError{Error: "not_found"})
			return
		}
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "get_failed"})
		return
	}
	c.CustomerType = CustomerType(ct)
	c.CreditDaysAction = CreditAction(cdAct)
	c.CreditLimitAction = CreditAction(clAct)

	udfs, err := getUDFValues(r.Context(), api.DB, id)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "udf_fetch_failed"})
		return
	}
	c.UDFValues = udfs

	WriteJSON(w, http.StatusOK, c)
}

func (api *API) UpdateCustomer(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "customerID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}

	var req UpdateCustomerRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	req.Country = strings.TrimSpace(req.Country)
	req.PAN = strings.TrimSpace(req.PAN)

	if !isValidCreditAction(req.CreditDaysAction) {
		req.CreditDaysAction = CreditIgnore
	}
	if !isValidCreditAction(req.CreditLimitAction) {
		req.CreditLimitAction = CreditIgnore
	}
	if !isValidCustomerType(req.CustomerType) {
		req.CustomerType = CustomerOther
	}

	vr, err := api.validateCustomerSQL(r.Context(), customerPayloadFromUpdate(id, req), false)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "validation_failed"})
		return
	}
	if len(vr.Details) > 0 {
		writeValidationFailed(w, vr)
		return
	}

	// Duplicate PAN warning (exclude self)
	if duplicateExists, dupList, elevated, err := api.checkPANDuplicates(r.Context(), req.PAN, req.Country, req.CustomerType, id); err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "pan_check_failed"})
		return
	} else if duplicateExists && !req.ConfirmDuplicatePAN {
		WriteJSON(w, http.StatusConflict, map[string]any{
			"error":            "pan_duplicate",
			"message":          "This PAN is already used in an existing customer. Continue?",
			"duplicates":       dupList,
			"elevatedWarning":  elevated,
			"requiresConfirm":  true,
		})
		return
	}

	oldAuditRow, err := fetchCustomerAuditRow(r.Context(), api.DB, id)
	if err != nil {
		if err == pgx.ErrNoRows {
			WriteJSON(w, http.StatusNotFound, APIError{Error: "not_found"})
			return
		}
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "update_failed"})
		return
	}

	var oldCD int
	var oldCL float64
	var oldCDA string
	var oldCLA string
	oldCD, _ = oldAuditRow["credit_days"].(int)
	if f, ok := oldAuditRow["credit_limit"].(float64); ok {
		oldCL = f
	}
	oldCDA, _ = oldAuditRow["credit_days_action"].(string)
	oldCLA, _ = oldAuditRow["credit_limit_action"].(string)

	_, err = api.DB.Exec(r.Context(), `
		update customers set
			name=$2,
			country=$3,
			customer_type=$4,
			pan=$5,
			is_cash_customer=$6,
			contact_person=$7,
			phone=$8,
			email=$9,
			billing_address=$10,
			shipping_address=$11,
			credit_days=$12,
			credit_days_action=$13,
			credit_limit=$14,
			credit_limit_action=$15,
			rate_scheme_id=$16,
			notification_prefs=$17
		where id=$1
	`, id,
		req.Name,
		req.Country,
		string(req.CustomerType),
		nullableText(req.PAN),
		req.IsCashCustomer,
		nullableText(req.ContactPerson),
		nullableText(req.Phone),
		nullableText(req.Email),
		jsonOrNull(req.BillingAddress),
		jsonOrNull(req.ShippingAddress),
		req.CreditDays,
		string(req.CreditDaysAction),
		req.CreditLimit,
		string(req.CreditLimitAction),
		req.RateSchemeID,
		jsonOrEmpty(req.Notifications),
	)
	if err != nil {
		if strings.Contains(err.Error(), "immutable") || strings.Contains(err.Error(), "CBMS") {
			WriteJSON(w, http.StatusConflict, APIError{Error: "immutable_field", Details: map[string]any{"message": err.Error()}})
			return
		}
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "update_failed"})
		return
	}

	if err := upsertUDFValues(r.Context(), api.DB, id, req.UDFValues); err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "udf_save_failed"})
		return
	}

	u := UserFromContext(r.Context())
	newAuditRow := map[string]any{
		"name": req.Name, "country": req.Country, "customer_type": string(req.CustomerType),
		"pan": req.PAN, "is_cash_customer": req.IsCashCustomer,
		"contact_person": req.ContactPerson, "phone": req.Phone, "email": req.Email,
		"credit_days": req.CreditDays, "credit_limit": req.CreditLimit,
		"credit_days_action": string(req.CreditDaysAction), "credit_limit_action": string(req.CreditLimitAction),
	}
	logFieldChanges(r.Context(), api.DB, id, u.ID, u.Name, oldAuditRow, newAuditRow)

	if oldCD != req.CreditDays || oldCL != req.CreditLimit || oldCDA != string(req.CreditDaysAction) || oldCLA != string(req.CreditLimitAction) {
		_, _ = api.DB.Exec(r.Context(), `
			insert into credit_audit (
				customer_id, user_id, user_name,
				old_credit_days, new_credit_days,
				old_credit_limit, new_credit_limit,
				old_credit_days_action, new_credit_days_action,
				old_credit_limit_action, new_credit_limit_action
			) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
		`, id, u.ID, u.Name,
			oldCD, req.CreditDays,
			oldCL, req.CreditLimit,
			oldCDA, string(req.CreditDaysAction),
			oldCLA, string(req.CreditLimitAction),
		)
	}

	WriteJSON(w, http.StatusOK, map[string]any{"ok": true, "sql": vr.SQL})
}

func (api *API) DeleteCustomer(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "customerID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}

	refs, err := api.customerTransactionRefs(r.Context(), id)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "delete_failed"})
		return
	}
	if len(refs) > 0 {
		WriteJSON(w, http.StatusConflict, map[string]any{
			"error":      "customer_in_use",
			"message":    formatTransactionBlockMessage(refs),
			"references": refs,
		})
		return
	}

	ct, err := api.DB.Exec(r.Context(), `delete from customers where id=$1`, id)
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

type PanCheckRequest struct {
	Country      string       `json:"country"`
	PAN          string       `json:"pan"`
	CustomerType CustomerType `json:"customerType"`
	CustomerID   *uuid.UUID   `json:"customerId,omitempty"`
}

func (api *API) CheckPAN(w http.ResponseWriter, r *http.Request) {
	var req PanCheckRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}
	req.Country = strings.TrimSpace(req.Country)
	req.PAN = strings.TrimSpace(req.PAN)
	if !isValidCustomerType(req.CustomerType) {
		req.CustomerType = CustomerOther
	}

	exclude := uuid.Nil
	if req.CustomerID != nil {
		exclude = *req.CustomerID
	}

	dupExists, dupList, elevated, err := api.checkPANDuplicates(r.Context(), req.PAN, req.Country, req.CustomerType, exclude)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "pan_check_failed"})
		return
	}

	WriteJSON(w, http.StatusOK, map[string]any{
		"duplicate":       dupExists,
		"duplicates":      dupList,
		"elevatedWarning": elevated,
	})
}

func (api *API) checkPANDuplicates(ctx context.Context, pan string, country string, customerType CustomerType, excludeCustomerID uuid.UUID) (bool, []map[string]any, bool, error) {
	// Only meaningful for Nepal strict PAN; foreign can be any format and isn't mandatory.
	required, ok := validate.ValidatePAN(country, pan, false)
	if !required || !ok || pan == "" {
		return false, nil, false, nil
	}

	rows, err := api.DB.Query(ctx, `
		select id, code, name, customer_type
		from customers
		where pan = $1 and id <> $2
		order by created_at desc
		limit 20
	`, pan, excludeCustomerID)
	if err != nil {
		return false, nil, false, err
	}
	defer rows.Close()

	dups := []map[string]any{}
	for rows.Next() {
		var id uuid.UUID
		var code string
		var name string
		var ct string
		if err := rows.Scan(&id, &code, &name, &ct); err != nil {
			return false, nil, false, err
		}
		dups = append(dups, map[string]any{
			"id":           id,
			"code":         code,
			"name":         name,
			"customerType": ct,
		})
	}

	elevated := customerType == CustomerPvtLtd && len(dups) > 0 // FR-021/BR-005
	return len(dups) > 0, dups, elevated, nil
}

func isValidCreditAction(a CreditAction) bool {
	return a == CreditIgnore || a == CreditWarn || a == CreditBlock || a == ""
}

func isValidCustomerType(t CustomerType) bool {
	return t == CustomerOther || t == CustomerProprietorship || t == CustomerPvtLtd || t == ""
}

func parseInt(v string, def int) int {
	if v == "" {
		return def
	}
	i, err := strconv.Atoi(v)
	if err != nil {
		return def
	}
	return i
}

