#!/bin/sh
set -eu
mkdir -p build dist
go mod download
go mod verify
go test ./...
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -buildvcs=false -trimpath -ldflags="-s -w -H windowsgui" -o build/Measurements.exe .
cat "$(go env GOROOT)/LICENSE" "$(go list -m -f '{{.Dir}}' go.etcd.io/bbolt)/LICENSE" "$(go list -m -f '{{.Dir}}' golang.org/x/sys)/LICENSE" assets/LICENSE* > build/Notices.txt
makensis -V2 -INPUTCHARSET UTF8 setup.nsi
sha256sum dist/Measurements-1.0-Setup.exe
