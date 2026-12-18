package main

import (
	"context"
	"crypto/rand"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"strings"
	"sync/atomic"
	"time"

	bolt "go.etcd.io/bbolt"
)

//go:embed Camera.html assets/*.js
var ui embed.FS

type request struct {
	Code        string
	Replacement *product
	Expected    string
	Changes     []change
	Preferences json.RawMessage
}

var prefKey = []byte("preferences")

func (s *storage) api(op string, q request) (any, error) {
	switch op {
	case "data":
		var prefs json.RawMessage
		err := s.db.View(func(tx *bolt.Tx) error {
			prefs = append(prefs, tx.Bucket(settings).Get(prefKey)...)
			return nil
		})
		return map[string]any{"folder": s.root.Name(), "prefs": prefs}, err
	case "preferences":
		if len(q.Preferences) == 0 || len(q.Preferences) > 16384 {
			return nil, errors.New("Ошибка настроек")
		}
		return true, s.db.Update(func(tx *bolt.Tx) error { return tx.Bucket(settings).Put(prefKey, q.Preferences) })
	case "metadata":
		return s.read(q.Code)
	case "product":
		if q.Replacement == nil {
			return s.load(q.Code)
		}
		if q.Code != q.Replacement.Code {
			return nil, errors.New("ШК не совпадает")
		}
		return true, s.save(q.Replacement, q.Expected)
	case "list":
		return s.list()
	case "links":
		return s.links(q.Expected, q.Changes)
	case "counts":
		day := time.Now().Format(time.DateOnly)
		var all, current int
		err := s.db.View(func(tx *bolt.Tx) error {
			return tx.Bucket(products).ForEach(func(_, data []byte) error {
				var row struct {
					Saved time.Time `json:"savedAt"`
				}
				if err := json.Unmarshal(data, &row); err != nil {
					return err
				}
				all++
				if row.Saved.Local().Format(time.DateOnly) == day {
					current++
				}
				return nil
			})
		})
		return []int{all, current}, err
	}
	return nil, errors.New("Неизвестный запрос")
}

func run() error {
	path := flag.String("dir", "", "Рабочая папка")
	choose := flag.Bool("choose", false, "Выбрать рабочую папку")
	flag.Parse()
	dir, err := directory(*path, *choose)
	if err != nil || dir == "" {
		return err
	}
	s, err := openStorage(dir)
	if err != nil {
		return err
	}
	defer s.close()
	if *path == "" {
		if err = rememberFolder(dir); err != nil {
			return err
		}
	}
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	defer ln.Close()
	host := ln.Addr().String()
	base := "/" + rand.Text() + "/"
	url := "http://" + host + base
	var connections atomic.Int32
	var expires atomic.Int64
	expires.Store(time.Now().Add(2 * time.Minute).Unix())
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.Host != host || !strings.HasPrefix(r.URL.Path, base) {
			http.NotFound(w, r)
			return
		}
		route := strings.TrimPrefix(r.URL.Path, base)
		switch {
		case route == "session" && r.Method == "GET":
			connections.Add(1)
			defer func() { expires.Store(time.Now().Add(4 * time.Second).Unix()); connections.Add(-1) }()
			w.Header().Set("Content-Type", "text/event-stream")
			for {
				if _, e := fmt.Fprint(w, ": active\n\n"); e != nil {
					return
				}
				w.(http.Flusher).Flush()
				select {
				case <-r.Context().Done():
					return
				case <-time.After(25 * time.Second):
				}
			}
		case strings.HasPrefix(route, "api/") && r.Method == "POST" && r.Header.Get("X-Measurements") == "1" && r.Header.Get("Origin") == "http://"+host:
			var q request
			if e := json.NewDecoder(http.MaxBytesReader(w, r.Body, 96<<20)).Decode(&q); e != nil {
				http.Error(w, "Некорректный или слишком большой запрос", 400)
				return
			}
			result, e := s.api(strings.TrimPrefix(route, "api/"), q)
			if e != nil {
				http.Error(w, e.Error(), 400)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(result)
		case r.Method == "GET" && (route == "" || strings.HasPrefix(route, "assets/")):
			if route == "" {
				route = "Camera.html"
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
			} else {
				w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
			}
			data, e := ui.ReadFile(route)
			if e != nil {
				http.NotFound(w, r)
				return
			}
			w.Write(data)
		default:
			http.NotFound(w, r)
		}
	})
	server := http.Server{Handler: handler, ReadHeaderTimeout: 10 * time.Second}
	done := make(chan error, 1)
	go func() { done <- server.Serve(ln) }()
	if err = launch(url); err != nil {
		return err
	}
	for {
		select {
		case err = <-done:
			return err
		case <-time.After(time.Second):
			if connections.Load() == 0 && time.Now().Unix() >= expires.Load() {
				return server.Shutdown(context.Background())
			}
		}
	}
}
func main() {
	if err := run(); err != nil {
		showError(err)
		os.Exit(1)
	}
}
