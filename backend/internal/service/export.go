package service

import (
	"bufio"
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"polygonviewer/internal/repository"
)

func Export(ctx context.Context, db *sql.DB, out io.Writer) error {
	rows, err := db.QueryContext(ctx, repository.Ordered)
	if err != nil {
		return err
	}
	defer rows.Close()
	buffer := bufio.NewWriterSize(out, 64*1024)
	encoder := json.NewEncoder(buffer)
	buffer.WriteByte('{')
	first := true
	last := ""
	for rows.Next() {
		group, _, item, err := repository.Scan(rows)
		if err != nil {
			return err
		}
		if first || last != group {
			if !first {
				buffer.WriteString("],")
			}
			key, _ := json.Marshal(group)
			buffer.Write(key)
			buffer.WriteString(":[")
			last = group
		} else {
			buffer.WriteByte(',')
		}
		first = false
		if err = encoder.Encode(item); err != nil {
			return err
		}
	}
	if err = rows.Err(); err != nil {
		return err
	}
	if !first {
		buffer.WriteByte(']')
	}
	buffer.WriteByte('}')
	return buffer.Flush()
}
