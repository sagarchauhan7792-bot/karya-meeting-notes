package main

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"
)

var mediaTypes = map[string]string{".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg", ".opus": "audio/ogg", ".flac": "audio/flac", ".webm": "audio/webm", ".aac": "audio/aac", ".mp4": "video/mp4", ".mkv": "video/x-matroska", ".mov": "video/quicktime", ".3gp": "video/3gpp"}

func pack(paths []string, folder string) (string, error) {
	meetings := []any{}
	audio := []any{}
	sources := []string{}
	seen := map[string]bool{}
	sizes := []int64{}
	for _, path := range paths {
		ext := filepath.Ext(path)
		mime := mediaTypes[strings.ToLower(ext)]
		info, err := os.Stat(path)
		if err != nil || mime == "" || !info.Mode().IsRegular() || info.Size() == 0 {
			return "", fmt.Errorf("Choose audio or video files only. Could not read %s", filepath.Base(path))
		}
		f, err := os.Open(path)
		if err != nil {
			return "", err
		}
		hasher := sha256.New()
		_, err = io.Copy(hasher, f)
		f.Close()
		if err != nil {
			return "", err
		}
		h := hasher.Sum(nil)
		id := fmt.Sprintf("%x-%x-%x-%x-%x", h[:4], h[4:6], h[6:8], h[8:10], h[10:16])
		if seen[id] {
			continue
		}
		seen[id] = true
		meetings = append(meetings, map[string]any{"id": id, "date": info.ModTime().Format("2006-01-02"), "title": strings.TrimSuffix(info.Name(), ext), "text": "", "media": true, "extension": strings.TrimPrefix(ext, ".")})
		audio = append(audio, map[string]any{"id": id, "type": mime, "size": info.Size()})
		sources = append(sources, path)
		sizes = append(sizes, info.Size())
	}
	header, err := json.Marshal(map[string]any{"format": "Karya-transfer-1", "records": map[string]any{"tasks": []any{}, "meetings": meetings, "ideas": []any{}}, "audio": audio})
	if err != nil {
		return "", err
	}
	out, err := os.CreateTemp(folder, "Karya-"+time.Now().Format("20060102-1504")+"-*.karya")
	if err != nil {
		return "", err
	}
	success := false
	defer func() {
		out.Close()
		if !success {
			os.Remove(out.Name())
		}
	}()
	if err = binary.Write(out, binary.BigEndian, uint32(len(header))); err != nil {
		return "", err
	}
	if _, err = out.Write(header); err != nil {
		return "", err
	}
	for i, path := range sources {
		src, err := os.Open(path)
		if err != nil {
			return "", err
		}
		n, err := io.Copy(out, src)
		src.Close()
		if err != nil || n != sizes[i] {
			return "", fmt.Errorf("Recording changed or disk full. Please try again.")
		}
	}
	if err = out.Close(); err != nil {
		return "", err
	}
	success = true
	return out.Name(), nil
}
