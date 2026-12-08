package main

import "strings"

// Immutable Aho-Corasick automaton shared by all request readers.
type wordNode struct {
	next  map[rune]int
	fail  int
	match bool
}
type wordFilter []wordNode

func compileWords(words []string) *wordFilter {
	nodes := wordFilter{{next: map[rune]int{}}}
	for _, word := range words {
		word = strings.ToLower(strings.TrimSpace(word))
		if word == "" {
			continue
		}
		at := 0
		for _, ch := range word {
			next := nodes[at].next[ch]
			if next == 0 {
				next = len(nodes)
				nodes = append(nodes, wordNode{next: map[rune]int{}})
				nodes[at].next[ch] = next
			}
			at = next
		}
		nodes[at].match = true
	}
	var queue []int
	for _, idx := range nodes[0].next {
		queue = append(queue, idx)
	}
	for i := 0; i < len(queue); i++ {
		parent := queue[i]
		for ch, child := range nodes[parent].next {
			fallback := nodes[parent].fail
			for fallback != 0 && nodes[fallback].next[ch] == 0 {
				fallback = nodes[fallback].fail
			}
			nodes[child].fail = nodes[fallback].next[ch]
			nodes[child].match = nodes[child].match || nodes[nodes[child].fail].match
			queue = append(queue, child)
		}
	}
	return &nodes
}
func (f *wordFilter) matches(text string) bool {
	if f == nil {
		return false
	}
	nodes := *f
	at := 0
	for _, ch := range strings.ToLower(text) {
		for at != 0 && nodes[at].next[ch] == 0 {
			at = nodes[at].fail
		}
		at = nodes[at].next[ch]
		if nodes[at].match {
			return true
		}
	}
	return false
}
