package httpapi

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"
)

func NewRouter(pool *pgxpool.Pool, cfg Config) http.Handler {
	r := chi.NewRouter()

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   []string{cfg.CorsOrigin},
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-User-Id", "X-User-Name"},
		ExposedHeaders:   []string{"Link"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	api := &API{DB: pool}
	r.Route("/api", func(r chi.Router) {
		r.Use(UserContextMiddleware)

		r.Route("/customers", func(r chi.Router) {
			r.Post("/", api.CreateCustomer)
			r.Get("/", api.ListCustomers)
			r.Get("/field-rules", api.ListCustomerFieldRules)
			r.Get("/next-code", api.GetNextCustomerCode)
			r.Post("/pan-check", api.CheckPAN)

			r.Route("/{customerID}", func(r chi.Router) {
				r.Get("/", api.GetCustomer)
				r.Put("/", api.UpdateCustomer)
				r.Delete("/", api.DeleteCustomer)
				r.Get("/credit-check", api.EvaluateCustomerCredit)
				r.Get("/audit", api.GetCustomerAudit)
			})
		})

		r.Route("/billing", func(r chi.Router) {
			r.Post("/invoices/check-credit", api.CheckInvoiceCredit)
			r.Post("/invoices", api.CreateInvoice)
			r.Post("/invoices/{invoiceID}/payments", api.RecordPayment)
		})

		r.Route("/admin", func(r chi.Router) {
			r.Get("/feature-toggles", api.ListFeatureToggles)
			r.Put("/feature-toggles", api.UpdateFeatureToggles)
			r.Get("/notification-templates", api.ListNotificationTemplates)
			r.Put("/notification-templates/{templateID}", api.UpdateNotificationTemplate)
		})

		r.Route("/rate-schemes", func(r chi.Router) {
			r.Post("/", api.CreateRateScheme)
			r.Get("/", api.ListRateSchemes)
			r.Route("/{schemeID}", func(r chi.Router) {
				r.Get("/", api.GetRateScheme)
				r.Put("/", api.UpdateRateScheme)
				r.Delete("/", api.DeleteRateScheme)
			})
		})

		r.Route("/udf", func(r chi.Router) {
			r.Post("/definitions", api.CreateUDFDefinition)
			r.Get("/definitions", api.ListUDFDefinitions)
			r.Put("/definitions/{udfID}", api.UpdateUDFDefinition)
			r.Delete("/definitions/{udfID}", api.DeleteUDFDefinition)
		})

		r.Route("/field-config", func(r chi.Router) {
			r.Get("/", api.GetFieldConfig)
			r.Put("/", api.UpdateFieldConfig)
		})
	})

	return r
}

