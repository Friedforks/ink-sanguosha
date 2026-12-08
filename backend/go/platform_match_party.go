package main

import (
	"math"
	"slices"
	"strings"
)

type matchUnit struct {
	members []int
	score   float64
}

func matchTier(rp float64) int {
	levels := []float64{600, 1000, 1400, 1800, 2200, 2600, 3100, 3600}
	n := 0
	for _, cut := range levels {
		if rp < cut {
			break
		}
		n++
	}
	return n
}

// Every member submits their own ticket; an absent member or a stale roster
// never silently turns the remaining group into solo entries.
func matchUnits(pool []matchCandidate, start int) []matchUnit {
	groups := map[string][]int{}
	for i, c := range pool {
		if c.party != "" {
			groups[c.party] = append(groups[c.party], i)
		}
	}
	units := []matchUnit{}
	for i := start; i < len(pool); i++ {
		c := pool[i]
		ids := []int{i}
		score := c.score
		if c.party != "" {
			ids = groups[c.party]
			if ids[0] != i || len(ids) != c.partySize || len(ids) < 2 {
				continue
			}
			sum, highest, lowest := 0., pool[ids[0]].score, pool[ids[0]].score
			for _, j := range ids {
				s := pool[j].score
				sum += s
				highest = max(highest, s)
				lowest = min(lowest, s)
			}
			if matchTier(highest)-matchTier(lowest) > 2 {
				continue
			}
			score = .65*highest + .35*sum/float64(len(ids)) + 40*float64(len(ids)-1)
		}
		units = append(units, matchUnit{members: ids, score: score})
	}
	return units
}

type partyPacking struct {
	a, b           []int
	pairs, triples int
}
type partyPackingKey struct{ a, b, pairs, triples int }

func addUnit(s partyPacking, ids []int, teamA bool) partyPacking {
	sign := -1
	if teamA {
		s.a = append(slices.Clone(s.a), ids...)
		sign = 1
	} else {
		s.b = append(slices.Clone(s.b), ids...)
	}
	if len(ids) == 2 {
		s.pairs += sign
	}
	if len(ids) == 3 {
		s.triples += sign
	}
	return s
}

// The largest board has eight seats, so bounded subset packing can consider
// both sides while retaining one earliest arrangement per occupancy/signature.
func partySeats(pool []matchCandidate, start int, queue string, f queueFormat, now int64, minHumans int, width float64) []int {
	units := matchUnits(pool, start)
	if len(units) == 0 || units[0].members[0] != start {
		return nil
	}
	team := f.Mode == "team2v2" || f.Mode == "team3v3"
	capacity := f.Size
	if team {
		capacity /= 2
	}
	if len(units[0].members) > capacity {
		return nil
	}
	first := addUnit(partyPacking{}, units[0].members, true)
	states := []partyPacking{first}
	seen := map[partyPackingKey]bool{{len(first.a), 0, first.pairs, first.triples}: true}
	strict := team && strings.HasPrefix(queue, "ranked:") && now-pool[start].entered < 30000
	best := partyPacking{}
	for i := 0; i < len(units); i++ {
		if i > 0 {
			unit := units[i]
			if math.Abs(unit.score-units[0].score) > width {
				continue
			}
			count := len(states)
			for _, s := range states[:count] {
				for side := 0; side < 2; side++ {
					a := side == 0
					if a && len(s.a)+len(unit.members) > capacity || !a && (!team || len(s.b)+len(unit.members) > capacity) {
						continue
					}
					next := addUnit(s, unit.members, a)
					key := partyPackingKey{len(next.a), len(next.b), next.pairs, next.triples}
					if !seen[key] {
						states = append(states, next)
						seen[key] = true
					}
				}
			}
		}
		for _, s := range states {
			n := len(s.a) + len(s.b)
			if n < minHumans || (strict && (s.pairs != 0 || s.triples != 0)) {
				continue
			}
			if n > len(best.a)+len(best.b) {
				best = s
			}
			if n == f.Size {
				break
			}
		}
		if len(best.a)+len(best.b) == f.Size {
			break
		}
	}
	if len(best.a)+len(best.b) < minHumans {
		return nil
	}
	seats := make([]int, f.Size)
	for i := range seats {
		seats[i] = -1
	}
	if !team {
		copy(seats, best.a)
		return seats
	}
	sides := [][]int{{0, 3}, {1, 2}}
	if f.Size == 6 {
		sides = [][]int{{0, 1, 2}, {3, 4, 5}}
	}
	for side, members := range [][]int{best.a, best.b} {
		for i, index := range members {
			seats[sides[side][i]] = index
		}
	}
	return seats
}
