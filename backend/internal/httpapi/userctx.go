package httpapi

import (
	"context"
	"net/http"
)

type User struct {
	ID   string
	Name string
}

type userKey struct{}

func UserContextMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// PRD requires audit trail with user/timestamp; we keep this simple and header-based.
		// Replace with your auth solution (JWT/session/SSO) later.
		u := User{
			ID:   r.Header.Get("X-User-Id"),
			Name: r.Header.Get("X-User-Name"),
		}
		if u.ID == "" {
			u.ID = "anonymous"
		}
		if u.Name == "" {
			u.Name = "Anonymous"
		}

		ctx := context.WithValue(r.Context(), userKey{}, u)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func UserFromContext(ctx context.Context) User {
	u, _ := ctx.Value(userKey{}).(User)
	return u
}

