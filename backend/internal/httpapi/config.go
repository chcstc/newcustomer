package httpapi

import (
	"os"

	"github.com/joho/godotenv"
)

type Config struct {
	Addr        string
	DatabaseURL string
	CorsOrigin  string
}

func LoadConfig() Config {
	_ = godotenv.Load()

	addr := envOr("ADDR", ":8080")
	dbURL := envOr("DATABASE_URL", "postgres://cms:P12ab%23@localhost:5433/cms?sslmode=disable")
	origin := envOr("CORS_ORIGIN", "http://localhost:5173")

	return Config{
		Addr:        addr,
		DatabaseURL: dbURL,
		CorsOrigin:  origin,
	}
}

func envOr(key, def string) string {
	v := os.Getenv(key)
	if v == "" {
		return def
	}
	return v
}

