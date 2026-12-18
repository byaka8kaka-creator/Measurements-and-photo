package main

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image/jpeg"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	bolt "go.etcd.io/bbolt"
)

type storage struct {
	db   *bolt.DB
	root *os.Root
	mu   sync.RWMutex // a reader must finish loading its generation before deletion
}

var products = []byte("products")
var settings = []byte("settings")
var validCode = regexp.MustCompile("^[0-9]{13}$")
var validSize = regexp.MustCompile("^[0-9]{1,12}(,[0-9]{1,2})?$")
var digits = regexp.MustCompile("[1-9]")
var photoNames = []string{"width.jpg", "height.jpg", "depth.jpg"}

const prefix = "data:image/jpeg;base64,"

type photo struct {
	URL   string    `json:"url,omitempty"`
	Stamp string    `json:"stamp"`
	Date  time.Time `json:"date"`
	W     int       `json:"w"`
	H     int       `json:"h"`
}
type product struct {
	Code       string     `json:"barcode"`
	Sizes      []string   `json:"sizes"`
	Unit       string     `json:"unit"`
	Revision   string     `json:"revision"`
	Saved      time.Time  `json:"savedAt"`
	Edited     *time.Time `json:"editedAt,omitempty"`
	Photos     []photo    `json:"photos,omitempty"`
	Generation string     `json:"generation,omitempty"`
}

func openStorage(dir string) (*storage, error) {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	db, err := bolt.Open(filepath.Join(dir, "measurements.db"), 0600, &bolt.Options{Timeout: time.Second})
	if err != nil {
		root.Close()
		return nil, fmt.Errorf("Не удалось открыть базу. Проверьте права на папку и закройте другие экземпляры приложения. %w", err)
	}
	s := &storage{db: db, root: root}
	err = db.Update(func(tx *bolt.Tx) error {
		for _, key := range [][]byte{products, settings} {
			if _, e := tx.CreateBucketIfNotExists(key); e != nil {
				return e
			}
		}
		return nil
	})
	if err != nil {
		s.close()
		return nil, err
	}
	return s, nil
}
func (s *storage) close() { s.db.Close(); s.root.Close() }
func (s *storage) read(code string) (p *product, err error) {
	err = s.db.View(func(tx *bolt.Tx) error {
		value := tx.Bucket(products).Get([]byte(code))
		if value == nil {
			return nil
		}
		return json.Unmarshal(value, &p)
	})
	return
}
func (p *product) dir() string { return filepath.Join("Photos", p.Code, p.Generation) }
func (s *storage) load(code string) (*product, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	p, err := s.read(code)
	if err != nil || p == nil {
		return p, err
	}
	if len(p.Photos) != 3 {
		return nil, errors.New("Неполная карточка")
	}
	for i, name := range photoNames {
		b, e := s.root.ReadFile(filepath.Join(p.dir(), name))
		if e != nil {
			return nil, fmt.Errorf("Ошибка чтения снимка %s: %w", code, e)
		}
		p.Photos[i].URL = prefix + base64.StdEncoding.EncodeToString(b)
	}
	return p, nil
}
func (s *storage) removePhotos(p *product) {
	for _, name := range photoNames {
		_ = s.root.Remove(filepath.Join(p.dir(), name))
	}
	_ = s.root.Remove(p.dir())
}
func (s *storage) writePhotos(p *product) error {
	if err := s.root.MkdirAll(filepath.Dir(p.dir()), 0700); err != nil {
		return err
	}
	if err := s.root.Mkdir(p.dir(), 0700); err != nil {
		return err
	}
	for i, name := range photoNames {
		img := &p.Photos[i]
		data, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(img.URL, prefix))
		if err != nil || !strings.HasPrefix(img.URL, prefix) {
			return errors.New("Ожидается JPEG")
		}
		cfg, err := jpeg.DecodeConfig(bytes.NewReader(data))
		if err != nil || cfg.Width*cfg.Height > 64000000 {
			return errors.New("Ошибка формата фотографии")
		}
		if _, err = jpeg.Decode(bytes.NewReader(data)); err != nil {
			return err
		}
		img.W, img.H = cfg.Width, cfg.Height
		img.URL = ""
		file, err := s.root.OpenFile(filepath.Join(p.dir(), name), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return err
		}
		if _, err = file.Write(data); err == nil {
			err = file.Sync()
		}
		err = errors.Join(err, file.Close())
		if err != nil {
			return err
		}
	}
	return nil
}
func (s *storage) save(p *product, expected string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !validCode.MatchString(p.Code) {
		return errors.New("Некорректный ШК")
	}
	old, err := s.read(p.Code)
	if err != nil {
		return err
	}
	if (old == nil && expected != "") || (old != nil && old.Revision != expected) {
		return errors.New("Карточка изменилась в другой вкладке. Повторите сканирование.")
	}
	if len(p.Sizes) != 3 || len(p.Photos) != 3 || p.Revision == "" || p.Revision == expected || p.Saved.IsZero() || (p.Unit != "мм" && p.Unit != "см") {
		return errors.New("Требуются три замера с фотографиями")
	}
	for _, v := range p.Sizes {
		if !validSize.MatchString(v) || !digits.MatchString(v) || (p.Unit == "мм" && strings.Contains(v, ",")) {
			return errors.New("Некорректный размер")
		}
	}
	edit := p.Edited != nil
	if edit {
		if old == nil || p.Unit != old.Unit {
			return errors.New("Карточка не найдена или изменена")
		}
		p.Generation, p.Photos, p.Saved = old.Generation, old.Photos, old.Saved
	} else {
		// New files are durable before the single atomic DB update publishes them.
		p.Generation = rand.Text()
		if err = s.writePhotos(p); err != nil {
			s.removePhotos(p)
			return err
		}
	}
	b, err := json.Marshal(p)
	if err == nil {
		err = s.db.Update(func(tx *bolt.Tx) error { return tx.Bucket(products).Put([]byte(p.Code), b) })
	}
	if err != nil {
		return err
	}
	if old != nil && !edit {
		s.removePhotos(old)
	}
	return nil
}
func (s *storage) list() (any, error) {
	items := []product{}
	err := s.db.View(func(tx *bolt.Tx) error {
		return tx.Bucket(products).ForEach(func(_, data []byte) error {
			var p product
			if err := json.Unmarshal(data, &p); err != nil {
				return err
			}
			p.Photos = nil
			items = append(items, p)
			return nil
		})
	})
	return items, err
}

type dictionary struct {
	Version string           `json:"version"`
	Entries map[string]entry `json:"entries"`
}
type entry struct {
	SKU  string `json:"sku"`
	Name string `json:"name"`
}
type change struct {
	Code string `json:"code"`
	entry
}

func (s *storage) links(version string, changes []change) (any, error) {
	d := dictionary{Entries: make(map[string]entry)}
	key := []byte("links")
	action := func(tx *bolt.Tx) error {
		bucket := tx.Bucket(settings)
		if raw := bucket.Get(key); raw != nil {
			if err := json.Unmarshal(raw, &d); err != nil {
				return err
			}
		}
		if len(changes) == 0 {
			return nil
		}
		if version != d.Version {
			return errors.New("Справочник изменён. Откройте импорт заново.")
		}
		for _, c := range changes {
			if !validCode.MatchString(c.Code) || c.SKU == "" {
				return errors.New("Некорректная связка")
			}
			d.Entries[c.Code] = c.entry
		}
		d.Version = rand.Text()
		data, err := json.Marshal(d)
		if err != nil {
			return err
		}
		return bucket.Put(key, data)
	}
	if len(changes) == 0 {
		err := s.db.View(action)
		return d, err
	}
	err := s.db.Update(action)
	return d, err
}
