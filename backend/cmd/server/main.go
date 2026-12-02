package main

import (
	"context"
	"errors"
	"net"
	"net/http"
	"os"
	"os/signal"
	"polygonviewer/internal/config"
	"polygonviewer/internal/httpapi"
	"polygonviewer/internal/repository"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/sirupsen/logrus"
)

func run(log *logrus.Logger) error {
	settings, err := config.Read()
	if err != nil {
		return err
	}
	level, err := logrus.ParseLevel(settings.Level)
	if err != nil {
		return err
	}
	log.SetLevel(level)
	lock, err := repository.Lock(settings.Database, false)
	if err != nil {
		return err
	}
	defer lock.Close()
	db, err := repository.Open(settings.Database, true)
	if err != nil {
		return err
	}
	defer db.Close()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err = repository.Ready(ctx, db); err != nil {
		return err
	}
	gin.SetMode(gin.ReleaseMode)
	router := httpapi.New(db, log, settings.Exports)
	mountFrontend(router)
	server := http.Server{Addr: net.JoinHostPort("127.0.0.1", settings.Port), Handler: router, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 5 * time.Minute, IdleTimeout: 60 * time.Second}
	done := make(chan error, 1)
	go func() { done <- server.ListenAndServe() }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}
func main() {
	log := logrus.New()
	log.SetFormatter(&logrus.JSONFormatter{})
	if err := run(log); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
