package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

type NotificationTemplate struct {
	ID           uuid.UUID `json:"id"`
	Channel      string    `json:"channel"`
	EventType    string    `json:"eventType"`
	Subject      string    `json:"subject,omitempty"`
	BodyTemplate string    `json:"bodyTemplate"`
	IsActive     bool      `json:"isActive"`
}

func (api *API) ListNotificationTemplates(w http.ResponseWriter, r *http.Request) {
	rows, err := api.DB.Query(r.Context(), `
		select id, channel, event_type, coalesce(subject,''), body_template, is_active
		from notification_templates order by channel, event_type
	`)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "list_failed"})
		return
	}
	defer rows.Close()
	out := []NotificationTemplate{}
	for rows.Next() {
		var t NotificationTemplate
		if err := rows.Scan(&t.ID, &t.Channel, &t.EventType, &t.Subject, &t.BodyTemplate, &t.IsActive); err != nil {
			WriteJSON(w, http.StatusInternalServerError, APIError{Error: "list_failed"})
			return
		}
		out = append(out, t)
	}
	WriteJSON(w, http.StatusOK, map[string]any{"items": out})
}

type UpdateTemplateRequest struct {
	Subject      string `json:"subject"`
	BodyTemplate string `json:"bodyTemplate"`
	IsActive     bool   `json:"isActive"`
}

func (api *API) UpdateNotificationTemplate(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "templateID"))
	if err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_id"})
		return
	}
	var req UpdateTemplateRequest
	if err := ReadJSON(r, &req); err != nil {
		WriteJSON(w, http.StatusBadRequest, APIError{Error: "invalid_json"})
		return
	}
	_, err = api.DB.Exec(r.Context(), `
		update notification_templates set subject=$2, body_template=$3, is_active=$4 where id=$1
	`, id, req.Subject, req.BodyTemplate, req.IsActive)
	if err != nil {
		WriteJSON(w, http.StatusInternalServerError, APIError{Error: "update_failed"})
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func renderTemplate(tpl string, vars map[string]string) string {
	out := tpl
	for k, v := range vars {
		out = strings.ReplaceAll(out, "{{"+k+"}}", v)
	}
	return out
}

func (api *API) queueNotifications(ctx context.Context, customerID uuid.UUID, eventType string, vars map[string]string, u User) error {
	var prefs []byte
	var phone, email string
	err := api.DB.QueryRow(ctx, `
		select notification_prefs, coalesce(phone,''), coalesce(email,'')
		from customers where id=$1
	`, customerID).Scan(&prefs, &phone, &email)
	if err != nil {
		return err
	}

	prefsMap := map[string]any{}
	if len(prefs) > 0 {
		_ = json.Unmarshal(prefs, &prefsMap)
	}
	if v, ok := prefsMap["phone"].(string); ok && v != "" {
		phone = v
	}
	if v, ok := prefsMap["email"].(string); ok && v != "" {
		email = v
	}

	channels := []struct {
		key       string
		channel   string
		recipient string
	}{
		{"smsEnabled", "sms", phone},
		{"whatsappEnabled", "whatsapp", phone},
		{"emailEnabled", "email", email},
	}

	for _, ch := range channels {
		enabled, _ := prefsMap[ch.key].(bool)
		if !enabled || ch.recipient == "" {
			continue
		}
		var subject, body string
		err := api.DB.QueryRow(ctx, `
			select coalesce(subject,''), body_template from notification_templates
			where channel=$1 and event_type=$2 and is_active=true
		`, ch.channel, eventType).Scan(&subject, &body)
		if err != nil {
			continue
		}
		rendered := renderTemplate(body, vars)
		if ch.channel == "email" && subject != "" {
			rendered = "Subject: " + renderTemplate(subject, vars) + "\n" + rendered
		}
		_, _ = api.DB.Exec(ctx, `
			insert into notification_log (customer_id, channel, event_type, recipient, body, status)
			values ($1,$2,$3,$4,$5,'sent_stub')
		`, customerID, ch.channel, eventType, ch.recipient, rendered)
	}
	return nil
}
