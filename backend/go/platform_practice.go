package main

import (
	"encoding/json"
	"net/http"
	"time"
)

type weeklyScore struct {
	Turns   int `json:"turns"`
	HPLoss  int `json:"hpLoss"`
	Actions int `json:"actions"`
}
type weeklyEntry struct {
	Handle string `json:"handle"`
	weeklyScore
}

func weekMonday(at time.Time) string {
	now := at.UTC()
	return now.AddDate(0, 0, -(int(now.Weekday())+6)%7).Format("2006-01-02")
}

func (p *platform) practiceRoutes(mux *http.ServeMux) error {
	_, err := p.db.Exec(`CREATE TABLE IF NOT EXISTS weekly_challenges(
	week TEXT NOT NULL, uid TEXT NOT NULL REFERENCES platform_accounts(uid) ON DELETE CASCADE,
	turns INTEGER NOT NULL,hp_loss INTEGER NOT NULL,actions INTEGER NOT NULL,
	PRIMARY KEY(week,uid)); CREATE INDEX IF NOT EXISTS weekly_best ON weekly_challenges(week,turns,hp_loss,actions)`)
	if err != nil {
		return err
	}
	mux.HandleFunc("POST /api/practice/weekly", p.weeklyChallenge)
	mux.HandleFunc("GET /api/practice/weekly", p.weeklyChallenge)
	return nil
}

func (p *platform) weeklyChallenge(w http.ResponseWriter, r *http.Request) {
	week := weekMonday(time.Now())
	if r.Method == "POST" {
		uid, ok := p.member(w, r)
		if !ok {
			return
		}
		var in struct {
			Week    string   `json:"week"`
			Choices []string `json:"choices"`
		}
		if !platformInput(w, r, &in) {
			return
		}
		if in.Week != week || len(in.Choices) < 1 || len(in.Choices) > 64 {
			problem(w, 400, "请提交当周有效的残局操作记录。")
			return
		}
		for _, action := range in.Choices {
			if len(action) == 0 || len(action) > 96 {
				problem(w, 400, "操作记录无效。")
				return
			}
		}
		status, body, err := p.rules.call(r.Context(), "/validate-puzzle", map[string]any{"uid": uid, "week": week, "choices": in.Choices})
		if err != nil || status >= 500 {
			platformFailure(w)
			return
		}
		if status != 200 {
			problem(w, 422, "本周残局未通过规则校验。")
			return
		}
		var score weeklyScore
		if json.Unmarshal(body, &score) != nil || score.Turns < 1 || score.HPLoss < 0 || score.Actions != len(in.Choices) {
			platformFailure(w)
			return
		}
		_, err = p.db.ExecContext(r.Context(), `INSERT INTO weekly_challenges(week,uid,turns,hp_loss,actions) VALUES (?,?,?,?,?)
			ON CONFLICT(week,uid) DO UPDATE SET turns=excluded.turns,hp_loss=excluded.hp_loss,actions=excluded.actions
			WHERE (excluded.turns,excluded.hp_loss,excluded.actions)<(turns,hp_loss,actions)`, week, uid, score.Turns, score.HPLoss, score.Actions)
		if err != nil {
			platformFailure(w)
			return
		}
		platformJSON(w, score)
		return
	}
	rows, err := p.db.QueryContext(r.Context(), `SELECT a.handle,s.turns,s.hp_loss,s.actions FROM weekly_challenges s JOIN platform_accounts a ON a.uid=s.uid
		WHERE s.week=? AND a.deleted=0 ORDER BY s.turns,s.hp_loss,s.actions,a.handle LIMIT 30`, week)
	if err != nil {
		platformFailure(w)
		return
	}
	defer rows.Close()
	entries := []weeklyEntry{}
	for rows.Next() {
		var row weeklyEntry
		if rows.Scan(&row.Handle, &row.Turns, &row.HPLoss, &row.Actions) != nil {
			platformFailure(w)
			return
		}
		entries = append(entries, row)
	}
	if rows.Err() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"week": week, "entries": entries})
}
