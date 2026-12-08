package main

import (
	"encoding/json"
	"reflect"
	"sort"
	"strconv"
)

// Only diff two projections already authorized for this connection.
type change struct {
	Op    string          `json:"op"`
	Path  []string        `json:"path"`
	Value json.RawMessage `json:"value,omitempty"`
}

func roomDelta(previous, next map[string]any) []change {
	var patch []change
	child := func(path []string, key string) []string {
		p := make([]string, len(path)+1)
		copy(p, path)
		p[len(path)] = key
		return p
	}
	var diff func([]string, any, any)
	diff = func(path []string, old, value any) {
		if a, ok := old.(map[string]any); ok {
			if b, ok := value.(map[string]any); ok {
				keys := make([]string, 0, len(a)+len(b))
				for key := range a {
					keys = append(keys, key)
				}
				for key := range b {
					if _, exists := a[key]; !exists {
						keys = append(keys, key)
					}
				}
				sort.Strings(keys)
				for _, key := range keys {
					if len(path) == 0 && key == "serverNow" {
						continue
					}
					p := child(path, key)
					before, was := a[key]
					after, is := b[key]
					switch {
					case !is:
						patch = append(patch, change{Op: "remove", Path: p})
					case !was:
						raw, _ := json.Marshal(after)
						patch = append(patch, change{Op: "set", Path: p, Value: raw})
					default:
						diff(p, before, after)
					}
				}
				return
			}
		}
		if a, ok := old.([]any); ok {
			if b, ok := value.([]any); ok && len(a) == len(b) {
				for i := range a {
					diff(child(path, strconv.Itoa(i)), a[i], b[i])
				}
				return
			}
		}
		if reflect.DeepEqual(old, value) {
			return
		}
		raw, _ := json.Marshal(value)
		patch = append(patch, change{Op: "set", Path: path, Value: raw})
	}
	diff(nil, previous, next)
	// Engine time is sampled during every read. A clock-only frame can disclose
	// unrelated private commits, and contributes no change to the client clock.
	if len(patch) > 0 {
		if now, ok := next["serverNow"]; ok && !reflect.DeepEqual(previous["serverNow"], now) {
			raw, _ := json.Marshal(now)
			patch = append(patch, change{Op: "set", Path: []string{"serverNow"}, Value: raw})
		}
	}
	return patch
}
