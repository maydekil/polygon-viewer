package geometry

import (
	"errors"
	"math"
	"regexp"
	"strconv"
	"strings"
)

var polygon = regexp.MustCompile(`(?i)^\s*POLYGON\s*\(\s*\(([^()]*(?:\)\s*,\s*\([^()]*)*)\)\s*\)\s*$`)
var separator = regexp.MustCompile(`\)\s*,\s*\(`)
var number = regexp.MustCompile(`^[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$`)

func Validate(text string) error {
	match := polygon.FindStringSubmatch(text)
	if match == nil {
		return errors.New("unsupported or malformed polygon")
	}
	for _, ring := range separator.Split(match[1], -1) {
		points := strings.Split(ring, ",")
		if len(points) < 4 {
			return errors.New("short ring")
		}
		var first, last [2]float64
		for index, point := range points {
			pair := strings.Fields(point)
			if len(pair) != 2 {
				return errors.New("expected coordinate pair")
			}
			for axis, value := range pair {
				if !number.MatchString(value) {
					return errors.New("invalid coordinate")
				}
				coordinate, err := strconv.ParseFloat(value, 64)
				if err != nil || math.Abs(coordinate) > [2]float64{180, 90}[axis] {
					return errors.New("coordinate outside range")
				}
				last[axis] = coordinate
			}
			if index == 0 {
				first = last
			}
		}
		if first != last {
			return errors.New("unclosed ring")
		}
	}
	return nil
}
