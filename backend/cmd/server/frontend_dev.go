//go:build !webapp

package main

import "github.com/gin-gonic/gin"

func mountFrontend(_ *gin.Engine) {}
