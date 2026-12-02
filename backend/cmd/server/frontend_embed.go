//go:build webapp

package main

import (
	"embed"
	"io/fs"
	"net/http"

	"github.com/gin-gonic/gin"
)

//go:embed dist/index.html dist/assets
var frontend embed.FS

func mountFrontend(router *gin.Engine) {
	assets, err := fs.Sub(frontend, "dist/assets")
	if err != nil {
		panic(err)
	}
	router.StaticFS("/assets", http.FS(assets))
	index, err := frontend.ReadFile("dist/index.html")
	if err != nil {
		panic(err)
	}
	router.GET("/", func(c *gin.Context) {
		c.Data(http.StatusOK, "text/html; charset=utf-8", index)
	})
}
