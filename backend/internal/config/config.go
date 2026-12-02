package config

import (
	"fmt"
	"os"
	"strconv"
)

type Settings struct {
	Port, Database, Level string
	Exports               int
}

var defaultDatabase = "../data/polygon.db"

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
func Read() (Settings, error) {
	limit, err := strconv.Atoi(env("MAX_EXPORTS", "2"))
	if err != nil || limit < 1 {
		return Settings{}, fmt.Errorf("invalid MAX_EXPORTS")
	}
	return Settings{env("PORT", "8080"), env("DB_PATH", defaultDatabase), env("LOG_LEVEL", "info"), limit}, nil
}
