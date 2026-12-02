package main

import (
	"encoding/json"
	"fmt"
	"io"
	"math"
	"os"
	"strconv"
	"strings"
	"time"
)

type counts map[string]int

func audit(input io.Reader) (map[string]any, error) {
	decoder := json.NewDecoder(input)
	decoder.UseNumber()
	expect := func(want json.Delim) error {
		token, err := decoder.Token()
		if err != nil {
			return err
		}
		if token != want {
			return fmt.Errorf("expected %v at byte %d", want, decoder.InputOffset())
		}
		return nil
	}
	if err := expect('{'); err != nil {
		return nil, err
	}
	groups, zones, states, levels, shapes, fields, formats, dates := counts{}, counts{}, counts{}, counts{}, counts{}, counts{}, counts{}, counts{}
	ids, codes := counts{}, counts{}
	total, mismatches, prefixDiff, invalidCoords, openRings, shortRings := 0, 0, 0, 0, 0, 0
	bounds := [4]float64{180, 90, -180, -90}
	for decoder.More() {
		token, err := decoder.Token()
		if err != nil {
			return nil, err
		}
		group, ok := token.(string)
		if !ok {
			return nil, fmt.Errorf("invalid group")
		}
		if _, seen := groups[group]; seen {
			return nil, fmt.Errorf("duplicate group %q", group)
		}
		groups[group] = 0
		if err := expect('['); err != nil {
			return nil, err
		}
		for decoder.More() {
			var row map[string]any
			if err := decoder.Decode(&row); err != nil {
				return nil, err
			}
			total++
			groups[group]++
			for key, value := range row {
				fields[fmt.Sprintf("%s:%T", key, value)]++
			}
			level := fmt.Sprint(row["type"]) + "_" + fmt.Sprint(row["level"])
			levels[level]++
			if level != group {
				mismatches++
			}
			zone := fmt.Sprint(row["znoCode"])
			zones[zone]++
			states[fmt.Sprint(row["state"])]++
			ids[fmt.Sprint(row["dataId"])]++
			code := fmt.Sprint(row["code"])
			codes[code]++
			if strings.SplitN(code, "-", 2)[0] != zone {
				prefixDiff++
			}
			switch val := row["effectTm"].(type) {
			case string:
				if _, err := time.Parse("2006-01-02", val); err == nil {
					formats["date-only"]++
					dates[val]++
				} else {
					formats["other string"]++
				}
			default:
				formats[fmt.Sprintf("%T", val)]++
			}
			wkt, _ := row["wkt"].(string)
			kind, body, ok := strings.Cut(wkt, "(")
			kind = strings.ToUpper(strings.TrimSpace(kind))
			shapes[kind]++
			if !ok {
				continue
			}
			for _, ring := range strings.Split(body, "(") {
				ring, _, ok := strings.Cut(ring, ")")
				if !ok || strings.TrimSpace(ring) == "" {
					continue
				}
				points := strings.Split(ring, ",")
				if len(points) < 4 {
					shortRings++
				}
				var first, last [2]float64
				for index, point := range points {
					pair := strings.Fields(point)
					if len(pair) != 2 {
						invalidCoords++
						continue
					}
					lng, le := strconv.ParseFloat(pair[0], 64)
					lat, ae := strconv.ParseFloat(pair[1], 64)
					if le != nil || ae != nil || math.IsNaN(lng) || math.IsNaN(lat) || math.Abs(lng) > 180 || math.Abs(lat) > 90 {
						invalidCoords++
						continue
					}
					last = [2]float64{lng, lat}
					if index == 0 {
						first = last
					}
					bounds = [4]float64{math.Min(bounds[0], lng), math.Min(bounds[1], lat), math.Max(bounds[2], lng), math.Max(bounds[3], lat)}
				}
				if first != last {
					openRings++
				}
			}
		}
		if err := expect(']'); err != nil {
			return nil, err
		}
	}
	if err := expect('}'); err != nil {
		return nil, err
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil, fmt.Errorf("trailing input")
	}
	duplicates := func(items counts) int {
		extra := 0
		for _, count := range items {
			extra += count - 1
		}
		return extra
	}
	return map[string]any{"records": total, "groups": groups, "levels": levels, "zones": zones, "states": states, "fields": fields, "effectFormats": formats, "dateValues": dates, "geometry": shapes, "bounds": bounds, "extraIds": duplicates(ids), "extraCodes": duplicates(codes), "groupMismatch": mismatches, "zonePrefixMismatch": prefixDiff, "invalidCoordinates": invalidCoords, "shortRings": shortRings, "openRings": openRings}, nil
}

func main() {
	result, err := audit(os.Stdin)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if err := json.NewEncoder(os.Stdout).Encode(result); err != nil {
		panic(err)
	}
}
