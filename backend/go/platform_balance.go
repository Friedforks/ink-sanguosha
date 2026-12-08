package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const balanceSchema = `CREATE TABLE IF NOT EXISTS platform_balance_games(id TEXT PRIMARY KEY,hour INTEGER NOT NULL,mode TEXT NOT NULL,size INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS balance_scope ON platform_balance_games(mode,size,hour);
CREATE TABLE IF NOT EXISTS platform_hero_hours(hour INTEGER NOT NULL,mode TEXT NOT NULL,size INTEGER NOT NULL,role TEXT NOT NULL,hero TEXT NOT NULL,plays INTEGER NOT NULL,wins INTEGER NOT NULL,PRIMARY KEY(hour,mode,size,role,hero));`

var modeIDs = map[string]string{"经典身份": "identity", "八人军争": "military8", "经典国战": "kingdoms", "纯标准身份": "standard", "单挑擂台": "duel1v1", "欢乐成双": "team2v2", "统率三军": "team3v3"}

func (p *platform) balanceRoutes(mux *http.ServeMux) error {
	if _, err := p.db.Exec(balanceSchema); err != nil {
		return err
	}
	mux.HandleFunc("GET /api/balance", p.heroStats)
	mux.HandleFunc("GET /api/balance/bans", p.balanceBans)
	mux.HandleFunc("PUT /api/admin/balance", p.balanceBans)
	return nil
}
func (p *platform) seasonBans(ctx context.Context, season int, mode string) ([]string, error) {
	var raw string
	err := p.db.QueryRowContext(ctx, "SELECT heroes FROM platform_season_bans WHERE season=? AND mode=?", season, mode).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return []string{}, nil
	}
	if err != nil {
		return nil, err
	}
	var heroes []string
	err = json.Unmarshal([]byte(raw), &heroes)
	return heroes, err
}
func (p *platform) balanceBans(w http.ResponseWriter, r *http.Request) {
	season := matchSeason(time.Now().UnixMilli())
	mode := r.URL.Query().Get("mode")
	if mode == "" {
		mode = "identity"
	}
	valid := false
	for _, format := range matchFormats {
		if format.Mode == mode {
			valid = true
		}
	}
	if !valid {
		problem(w, 400, "请选择排位玩法。")
		return
	}
	if r.Method == "GET" {
		bans, err := p.seasonBans(r.Context(), season, mode)
		if err != nil {
			platformFailure(w)
			return
		}
		platformJSON(w, map[string]any{"season": season, "mode": mode, "heroes": bans})
		return
	}
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	if !p.moderator(r, uid) {
		problem(w, 403, "需要管理员授权。")
		return
	}
	var in struct {
		Season int      `json:"season"`
		Heroes []string `json:"heroes"`
	}
	if !platformInput(w, r, &in) {
		return
	}
	if in.Season != season || in.Heroes == nil || len(in.Heroes) > 160 {
		problem(w, 400, "需要当前赛季与完整禁将表。")
		return
	}
	status, body, err := p.rules.call(r.Context(), "/validate-pool", map[string]any{"uid": uid, "mode": mode, "heroes": in.Heroes})
	if err != nil || status >= 500 {
		platformFailure(w)
		return
	}
	if status != 200 {
		problem(w, 400, "禁将名称无效或剩余将池无法完成选将。")
		return
	}
	var clean struct {
		Heroes []string `json:"heroes"`
	}
	if json.Unmarshal(body, &clean) != nil || clean.Heroes == nil {
		platformFailure(w)
		return
	}
	raw, _ := json.Marshal(clean.Heroes)
	tx, err := p.db.BeginTx(r.Context(), nil)
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	if _, err = tx.Exec("INSERT INTO platform_season_bans VALUES(?,?,?) ON CONFLICT(season,mode) DO UPDATE SET heroes=excluded.heroes", season, mode, string(raw)); err == nil {
		_, err = tx.Exec("INSERT INTO platform_audit(actor,action,target,at) VALUES(?,?,?,?)", uid, "season_bans", strconv.Itoa(season)+"/"+mode+"/"+string(raw), time.Now().UnixMilli())
	}
	if err != nil || tx.Commit() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"season": season, "mode": mode, "heroes": clean.Heroes})
}

type balancePlayer struct {
	Hero, Role string
	Deployed   []string
	Kingdom    *struct{ Head, Deputy string }
}
type balanceFrame struct {
	Winner  string
	Players []balancePlayer
}

func (p *platform) collectHeroStats(ctx context.Context, limit int) error {
	// Hot and compressed archives use the same terminal frame. The ledger and
	// hourly increments commit together to handle retries and concurrent reads.
	for i := 0; i < limit; i++ {
		tx, err := p.db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		var id, mode string
		var at int64
		err = tx.QueryRowContext(ctx, `SELECT a.id,json_extract(a.meta,'$.mode'),a.ended FROM platform_archive a LEFT JOIN platform_balance_games g USING(id) WHERE g.id IS NULL ORDER BY a.ended DESC LIMIT 1`).Scan(&id, &mode, &at)
		if errors.Is(err, sql.ErrNoRows) {
			tx.Rollback()
			return nil
		}
		if err != nil {
			tx.Rollback()
			return err
		}
		var raw []byte
		var f balanceFrame
		err = tx.QueryRowContext(ctx, "SELECT frame FROM platform_archive_frames WHERE id=? ORDER BY rev DESC LIMIT 1", id).Scan(&raw)
		if errors.Is(err, sql.ErrNoRows) {
			var doc []byte
			doc, err = replayDocument(tx, id)
			if err == nil {
				var file struct{ Frames []json.RawMessage }
				err = json.Unmarshal(doc, &file)
				if err == nil && len(file.Frames) > 0 {
					raw = file.Frames[len(file.Frames)-1]
				}
			}
		}
		if err == nil {
			err = json.Unmarshal(raw, &f)
		}
		if err == nil {
			err = recordHeroStats(tx, id, modeIDs[mode], at, f)
		}
		if err != nil {
			tx.Rollback()
			return err
		}
		if err = tx.Commit(); err != nil {
			return err
		}
	}
	return nil
}
func recordHeroStats(tx *sql.Tx, id, mode string, at int64, f balanceFrame) error {
	if len(f.Players) < 2 || f.Winner == "" || mode == "" {
		return errors.New("unrecognized terminal frame")
	}
	hour := at / 3600000
	res, err := tx.Exec("INSERT OR IGNORE INTO platform_balance_games VALUES(?,?,?,?)", id, hour, mode, len(f.Players))
	if err != nil {
		return err
	}
	inserted, err := res.RowsAffected()
	if err != nil || inserted == 0 {
		return err
	}
	for _, player := range f.Players {
		roster := []string{player.Hero}
		if len(player.Deployed) > 0 {
			roster = player.Deployed
		}
		if player.Kingdom != nil {
			roster = []string{player.Kingdom.Head, player.Kingdom.Deputy}
		}
		side := player.Role
		if side == "忠臣" || side == "主公" {
			side = "主公与忠臣"
		}
		win := side != "" && side == strings.TrimSuffix(f.Winner, "胜利")
		seen := map[string]bool{}
		for _, hero := range roster {
			if hero == "" || seen[hero] {
				continue
			}
			seen[hero] = true
			if _, err = tx.Exec(`INSERT INTO platform_hero_hours VALUES(?,?,?,?,?,1,?) ON CONFLICT(hour,mode,size,role,hero) DO UPDATE SET plays=plays+1,wins=wins+excluded.wins`, hour, mode, len(f.Players), player.Role, hero, win); err != nil {
				return err
			}
		}
	}
	return nil
}

type heroStat struct {
	Mode  string  `json:"mode"`
	Size  int     `json:"size"`
	Role  string  `json:"role"`
	Hero  string  `json:"hero"`
	Plays int     `json:"plays"`
	Wins  int     `json:"wins"`
	Games int     `json:"games"`
	Rate  float64 `json:"rate"`
	Pick  float64 `json:"pick"`
	Low   float64 `json:"low"`
	High  float64 `json:"high"`
}

func (p *platform) heroStats(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	hours := 168
	if q := query.Get("hours"); q != "" {
		v, err := strconv.Atoi(q)
		if err != nil || v < 1 || v > 2160 {
			problem(w, 400, "统计窗口应为 1 至 2160 小时。")
			return
		}
		hours = v
	}
	size := 0
	if q := query.Get("size"); q != "" {
		v, err := strconv.Atoi(q)
		if err != nil || v < 2 || v > 8 {
			problem(w, 400, "无效的人数。")
			return
		}
		size = v
	}
	if err := p.collectHeroStats(r.Context(), 16); err != nil {
		platformFailure(w)
		return
	}
	rows, err := p.db.QueryContext(r.Context(), `WITH modes AS (SELECT mode,size,count(*) games FROM platform_balance_games WHERE hour>=?1 GROUP BY mode,size)
 SELECT h.mode,h.size,h.role,h.hero,sum(h.plays) p,sum(h.wins),m.games FROM platform_hero_hours h JOIN modes m USING(mode,size)
 WHERE h.hour>=?1 AND (?2='' OR h.mode=?2) AND (?3='' OR h.role=?3) AND (?4='' OR h.hero=?4) AND (?5=0 OR h.size=?5)
 GROUP BY h.mode,h.size,h.role,h.hero ORDER BY p DESC,h.mode,h.role,h.hero LIMIT 500`, time.Now().UnixMilli()/3600000-int64(hours-1), query.Get("mode"), query.Get("role"), query.Get("hero"), size)
	if err != nil {
		platformFailure(w)
		return
	}
	defer rows.Close()
	list := []heroStat{}
	const z = 1.959963984540054
	for rows.Next() {
		var h heroStat
		if err = rows.Scan(&h.Mode, &h.Size, &h.Role, &h.Hero, &h.Plays, &h.Wins, &h.Games); err != nil {
			platformFailure(w)
			return
		}
		n := float64(h.Plays)
		h.Rate = float64(h.Wins) / n
		h.Pick = n / float64(h.Games)
		center := (h.Rate + z*z/(2*n)) / (1 + z*z/n)
		diff := z * math.Sqrt(h.Rate*(1-h.Rate)/n+z*z/(4*n*n)) / (1 + z*z/n)
		h.Low = math.Max(0, center-diff)
		h.High = math.Min(1, center+diff)
		list = append(list, h)
	}
	if rows.Err() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"rows": list, "hours": hours})
}
