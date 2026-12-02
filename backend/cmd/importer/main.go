package main

import (
	"flag"
	"fmt"
	"os"
	"polygonviewer/internal/importer"
)

func main() {
	input := flag.String("input", "../temp_resource/polygon-data.json", "grouped JSON source")
	db := flag.String("db", "../data/polygon.db", "database path")
	replace := flag.Bool("replace", false, "back up and replace existing database")
	flag.Parse()
	if err := importer.Run(*input, *db, *replace, os.Stderr); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
