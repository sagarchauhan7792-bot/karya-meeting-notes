package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

func popup(text string, kind uintptr) uintptr {
	message, _ := syscall.UTF16PtrFromString(text)
	title, _ := syscall.UTF16PtrFromString("Karya | Import recordings")
	choice, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(message)), uintptr(unsafe.Pointer(title)), kind)
	return choice
}
func setup() error {
	dir := filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "SendTo")
	if _, err := os.Stat(dir); err != nil {
		return err
	}
	target := filepath.Join(dir, "Karya Auto.exe")
	if _, err := os.Stat(target); err == nil {
		if popup("Karya Auto is already in Send to. Remove it from this menu?", 36) == 6 {
			return os.Remove(target)
		}
		return nil
	}
	if popup("Add Karya Auto to your personal Send to menu? This copies this program to your Windows SendTo folder.", 36) != 6 {
		return nil
	}
	path, err := os.Executable()
	if err != nil {
		return err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	if err = os.WriteFile(target, data, 0700); err != nil {
		return err
	}
	popup("Ready. Right-click recordings, choose Show more options, then Send to > Karya Auto. Run this installer again to remove the menu entry.", 64)
	return nil
}
func run() error {
	if len(os.Args) == 1 {
		return setup()
	}
	if popup(fmt.Sprintf("Package %d selected file(s) into a local, unencrypted .karya file in Downloads? No upload is performed.", len(os.Args)-1), 36) != 6 {
		return nil
	}
	folder := filepath.Join(os.Getenv("USERPROFILE"), "Downloads")
	if err := os.MkdirAll(folder, 0700); err != nil {
		return err
	}
	out, err := pack(os.Args[1:], folder)
	if err != nil {
		return err
	}
	exec.Command(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe"), "/select,", out).Start()
	popup("Saved to "+out+"\n\nOn Android use Karya Auto > Import. On web use More > Transfer devices. Check meeting dates after import.", 64)
	return nil
}
func main() {
	if err := run(); err != nil {
		popup(err.Error(), 16)
	}
}
