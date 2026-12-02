package httpapi

import (
	"crypto/rand"
	"database/sql"
	"fmt"
	"github.com/gin-contrib/gzip"
	"github.com/gin-gonic/gin"
	"github.com/sirupsen/logrus"
	"net/http"
	"polygonviewer/internal/repository"
	"polygonviewer/internal/service"
	"strconv"
	"strings"
	"time"
)

func accepts(header string) bool {
	wild := false
	for _, option := range strings.Split(header, ",") {
		parts := strings.Split(option, ";")
		quality := 1.
		for _, param := range parts[1:] {
			key, value, ok := strings.Cut(strings.TrimSpace(param), "=")
			if ok && strings.EqualFold(key, "q") {
				quality, _ = strconv.ParseFloat(value, 64)
			}
		}
		switch strings.ToLower(strings.TrimSpace(parts[0])) {
		case "gzip":
			return quality > 0 && quality <= 1
		case "*":
			wild = quality > 0 && quality <= 1
		}
	}
	return wild
}

func failure(c *gin.Context, status int, code, message string) {
	c.AbortWithStatusJSON(status, gin.H{"error": gin.H{"code": code, "message": message, "requestId": c.GetString("requestId")}})
}

func New(db *sql.DB, log *logrus.Logger, limit int) *gin.Engine {
	router := gin.New()
	slots := make(chan struct{}, limit)
	router.Use(func(c *gin.Context) {
		start := time.Now()
		id := rand.Text()
		c.Set("requestId", id)
		c.Header("X-Request-ID", id)
		writer := c.Writer
		defer func() {
			problem := recover()
			if problem != nil {
				c.Set("failure", "handler aborted")
				if !writer.Written() {
					failure(c, 500, "internal", "request failed")
				}
			}
			entry := log.WithFields(logrus.Fields{"request_id": id, "method": c.Request.Method, "path": c.Request.URL.Path, "status": writer.Status(), "duration_ms": time.Since(start).Milliseconds(), "wire_body_bytes": writer.Size(), "error": c.GetString("failure")})
			entry.Info("request")
			if problem != nil && writer.Written() && problem == http.ErrAbortHandler {
				panic(http.ErrAbortHandler)
			}
		}()
		c.Next()
	})
	router.GET("/healthz", func(c *gin.Context) { c.JSON(200, gin.H{"status": "ok"}) })
	router.GET("/readyz", func(c *gin.Context) {
		if err := repository.Ready(c.Request.Context(), db); err != nil {
			failure(c, 503, "not_ready", "database unavailable")
			return
		}
		c.JSON(200, gin.H{"status": "ready"})
	})
	router.NoRoute(func(c *gin.Context) { failure(c, 404, "not_found", "route not found") })
	router.GET("/api/v1/polygons", func(c *gin.Context) {
		c.Header("Vary", "Accept-Encoding")
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
			c.Next()
		default:
			c.Header("Retry-After", "2")
			failure(c, 429, "busy", "full export capacity reached")
		}
	}, gzip.Gzip(5, gzip.WithCustomShouldCompressFn(func(c *gin.Context) bool { return accepts(c.GetHeader("Accept-Encoding")) })), func(c *gin.Context) {
		c.Header("Content-Type", "application/json")
		if err := service.Export(c.Request.Context(), db, c.Writer); err != nil {
			c.Set("failure", fmt.Sprint(err))
			if c.Writer.Written() {
				panic(http.ErrAbortHandler)
			}
			failure(c, 503, "export_failed", "database export unavailable")
		}
	})
	return router
}
