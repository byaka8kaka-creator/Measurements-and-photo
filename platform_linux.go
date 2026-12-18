// Local integration test harness.
package main

import (
	"errors"
	"fmt"
)

func directory(dir string, _ bool) (string, error) {
	if dir == "" {
		return "", errors.New("specify -dir")
	}
	return dir, nil
}
func rememberFolder(string) error { return nil }
func launch(url string) error     { fmt.Println(url); return nil }
func showError(err error)         { fmt.Println(err) }
