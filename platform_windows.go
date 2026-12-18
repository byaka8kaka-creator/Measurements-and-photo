package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"
)

func text(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }
func showError(err error) {
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(text(err.Error()))), uintptr(unsafe.Pointer(text("Замеры и фото"))), 0x10)
}
func config() string {
	return filepath.Join(os.Getenv("LOCALAPPDATA"), "MeasurementsAndPhoto", "workspace.txt")
}
func rememberFolder(dir string) error {
	if err := os.MkdirAll(filepath.Dir(config()), 0700); err != nil {
		return err
	}
	return os.WriteFile(config(), []byte(dir), 0600)
}
func directory(dir string, choose bool) (string, error) {
	if dir != "" {
		return filepath.Abs(dir)
	}
	if !choose {
		if b, e := os.ReadFile(config()); e == nil && len(b) > 0 {
			if st, e := os.Stat(string(b)); e == nil && st.IsDir() {
				return string(b), nil
			}
			showError(fmt.Errorf("Папка %s недоступна. Выберите папку с базой или отмените запуск.", string(b)))
		}
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	ole := syscall.NewLazyDLL("ole32.dll")
	hr, _, _ := ole.NewProc("OleInitialize").Call(0)
	if int32(hr) < 0 {
		return "", errors.New("Не удалось открыть выбор папки")
	}
	defer ole.NewProc("OleUninitialize").Call()
	shell := syscall.NewLazyDLL("shell32.dll")
	var buf [260]uint16
	info := struct {
		Owner, Root     uintptr
		Display, Title  *uint16
		Flags           uint32
		Callback, Param uintptr
		Image           int32
	}{Display: &buf[0], Title: text("Выберите локальную папку для базы замеров и фотографий"), Flags: 0x51}
	id, _, _ := shell.NewProc("SHBrowseForFolderW").Call(uintptr(unsafe.Pointer(&info)))
	if id == 0 {
		return "", nil
	}
	defer ole.NewProc("CoTaskMemFree").Call(id)
	ok, _, _ := shell.NewProc("SHGetPathFromIDListW").Call(id, uintptr(unsafe.Pointer(&buf[0])))
	if ok == 0 {
		return "", errors.New("Нужна локальная папка с правом записи")
	}
	return syscall.UTF16ToString(buf[:]), nil
}
func launch(url string) error {
	for _, app := range []string{"Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"} {
		for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			root := os.Getenv(env)
			if !filepath.IsAbs(root) {
				continue
			}
			exe := filepath.Join(root, app)
			if err := exec.Command(exe, "--app="+url).Start(); err == nil {
				return nil
			}
		}
	}
	return errors.New("Установите Microsoft Edge или Google Chrome для отображения окна приложения.")
}
