package main

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"strings"
	"time"
)

type growthTask struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Period   int64  `json:"period"`
	Progress int    `json:"progress"`
	Goal     int    `json:"goal"`
	Reward   int    `json:"reward"`
	Claimed  bool   `json:"claimed"`
}
type heroMastery struct {
	Hero  string `json:"hero"`
	Games int    `json:"games"`
	Wins  int    `json:"wins"`
	Score int    `json:"score"`
	Tier  string `json:"tier"`
}
type cosmetic struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}
type growthOverview struct {
	DailyHero    string        `json:"dailyHero"`
	XP           int           `json:"xp"`
	Level        int           `json:"level"`
	Games        int           `json:"games"`
	Wins         int           `json:"wins"`
	MVP          int           `json:"mvp"`
	Mastery      []heroMastery `json:"mastery"`
	Tasks        []growthTask  `json:"tasks"`
	Achievements []cosmetic    `json:"achievements"`
	Styles       []cosmetic    `json:"styles"`
	Title        string        `json:"title"`
	Frame        string        `json:"frame"`
}

// The fixed UTC rotation also reconstructs historical daily bonuses deterministically.
const dailyHeroSQL = "json_extract(json_array('曹操','刘备','孙权','张辽','关羽','周瑜','甄姬','张飞','黄盖','司马懿','赵云','陆逊'),'$['||((ended/86400000)%12)||']')"
const masterySQL = "count(*)+2*sum(won)+sum(won*(hero=" + dailyHeroSQL + "))"

func masteryTier(score int) string {
	switch {
	case score >= 100:
		return "宗师"
	case score >= 40:
		return "精通"
	case score >= 12:
		return "熟练"
	default:
		return "初识"
	}
}
func (p *platform) growthData(ctx context.Context, tx *sql.Tx, uid string, now time.Time) (growthOverview, error) {
	g := growthOverview{Mastery: []heroMastery{}, Tasks: []growthTask{}, Achievements: []cosmetic{}, Styles: []cosmetic{}}
	var triple, duelist, sweep, vanguard bool
	err := tx.QueryRowContext(ctx, `SELECT coalesce(sum(xp),0)+(SELECT coalesce(sum(xp),0) FROM platform_task_rewards WHERE uid=?),count(*),coalesce(sum(won),0),coalesce(sum(mvp),0),coalesce(max(triple),0),coalesce(max(duelist),0),coalesce(max(sweep),0),coalesce(max(vanguard),0) FROM platform_growth WHERE uid=? AND xp>0`, uid, uid).Scan(&g.XP, &g.Games, &g.Wins, &g.MVP, &triple, &duelist, &sweep, &vanguard)
	if err != nil {
		return g, err
	}
	g.Level = 1 + g.XP/100
	if err = tx.QueryRowContext(ctx, "SELECT "+dailyHeroSQL+" FROM (SELECT ? ended)", now.UnixMilli()).Scan(&g.DailyHero); err != nil {
		return g, err
	}
	for _, a := range []struct {
		id, name string
		ok       bool
	}{{"triple", "一回合三杀", triple}, {"duelist", "独对主公", duelist}, {"sweep", "一将带三", sweep}, {"vanguard", "双锋俱全", vanguard}} {
		if a.ok {
			c := cosmetic{"achievement:" + a.id, a.name}
			g.Achievements = append(g.Achievements, c)
			g.Styles = append(g.Styles, c)
		}
	}
	rows, err := tx.QueryContext(ctx, "SELECT hero,count(*),sum(won),"+masterySQL+" score FROM platform_growth WHERE uid=? AND xp>0 GROUP BY hero ORDER BY score DESC,hero", uid)
	if err != nil {
		return g, err
	}
	for rows.Next() {
		var h heroMastery
		if err = rows.Scan(&h.Hero, &h.Games, &h.Wins, &h.Score); err != nil {
			rows.Close()
			return g, err
		}
		h.Tier = masteryTier(h.Score)
		g.Mastery = append(g.Mastery, h)
		g.Styles = append(g.Styles, cosmetic{"mastery:" + h.Hero, h.Hero + " · " + h.Tier})
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return g, err
	}
	rows, err = tx.QueryContext(ctx, `SELECT season,max(peak) FROM platform_ratings WHERE uid=? AND queue LIKE 'ranked:%' AND season<? AND games>=5 GROUP BY season ORDER BY season DESC`, uid, matchSeason(now.UnixMilli()))
	if err != nil {
		return g, err
	}
	for rows.Next() {
		var season, rp int
		if err = rows.Scan(&season, &rp); err != nil {
			rows.Close()
			return g, err
		}
		r := skillRating{Queue: "ranked:", Games: 5, Mu: float64(rp) / 100}
		visibleRating(&r)
		g.Styles = append(g.Styles, cosmetic{fmt.Sprintf("season:%d", season), fmt.Sprintf("S%d · %s", season, r.Rank)})
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return g, err
	}
	err = tx.QueryRowContext(ctx, "SELECT title,frame FROM platform_cosmetics WHERE uid=?", uid).Scan(&g.Title, &g.Frame)
	if err != nil && err != sql.ErrNoRows {
		return g, err
	}
	day := now.UTC().Truncate(24 * time.Hour)
	week := communityWeek(now)
	for _, period := range []struct {
		prefix  string
		start   time.Time
		goals   [3]int
		rewards [3]int
	}{{"day", day, [3]int{1, 1, 3}, [3]int{5, 10, 10}}, {"week", week, [3]int{5, 3, 20}, [3]int{20, 30, 30}}} {
		var games, wins, damage int
		err = tx.QueryRowContext(ctx, "SELECT count(*),coalesce(sum(won),0),coalesce(sum(damage),0) FROM platform_growth WHERE uid=? AND xp>0 AND ended BETWEEN ? AND ?", uid, period.start.UnixMilli(), now.UnixMilli()).Scan(&games, &wins, &damage)
		if err != nil {
			return g, err
		}
		for i, s := range []struct {
			key, name string
			value     int
		}{{"games", "完成对局", games}, {"wins", "赢得对局", wins}, {"damage", "造成伤害", damage}} {
			t := growthTask{ID: period.prefix + "." + s.key, Name: s.name, Period: period.start.UnixMilli(), Progress: min(s.value, period.goals[i]), Goal: period.goals[i], Reward: period.rewards[i]}
			t.Claimed, err = queryFlag(tx, "SELECT EXISTS(SELECT 1 FROM platform_task_rewards WHERE uid=? AND period=? AND task=?)", uid, t.Period, t.ID)
			if err != nil {
				return g, err
			}
			g.Tasks = append(g.Tasks, t)
		}
	}
	return g, nil
}
func (p *platform) growthRead(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	tx, err := p.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	data, err := p.growthData(ctx, tx, uid, time.Now())
	if err != nil {
		platformFailure(w)
		return
	}
	hero := strings.TrimSpace(r.URL.Query().Get("hero"))
	weekly, err := communityRows(ctx, tx, `SELECT a.handle,sum(x.won) wins FROM platform_growth x JOIN platform_accounts a ON a.uid=x.uid WHERE a.deleted=0 AND x.ended>=? AND x.queue LIKE 'ranked:%' GROUP BY a.uid HAVING sum(x.won)>0 ORDER BY wins DESC,a.handle LIMIT 30`, communityWeek(time.Now()).UnixMilli())
	if err != nil {
		platformFailure(w)
		return
	}
	leaders := []map[string]any{}
	if hero != "" {
		leaders, err = communityRows(ctx, tx, "SELECT a.handle,"+masterySQL+" score FROM platform_growth x JOIN platform_accounts a ON a.uid=x.uid WHERE a.deleted=0 AND x.xp>0 AND x.hero=? GROUP BY a.uid ORDER BY score DESC,a.handle LIMIT 30", hero)
	}
	if err != nil || tx.Commit() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"progress": data, "weekly": weekly, "leaders": leaders})
}
func (p *platform) growthWrite(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	var in struct {
		Action, ID, Slot string
		Period           int64
	}
	if !platformInput(w, r, &in) {
		return
	}
	ctx := r.Context()
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	g, err := p.growthData(ctx, tx, uid, time.Now())
	if err != nil {
		platformFailure(w)
		return
	}
	switch in.Action {
	case "claim":
		var task *growthTask
		for i := range g.Tasks {
			if g.Tasks[i].ID == in.ID && g.Tasks[i].Period == in.Period {
				task = &g.Tasks[i]
				break
			}
		}
		if task == nil || task.Progress < task.Goal {
			problem(w, 409, "任务尚未完成或周期已结束。")
			return
		}
		_, err = tx.ExecContext(ctx, "INSERT OR IGNORE INTO platform_task_rewards VALUES(?,?,?,?)", uid, task.Period, task.ID, task.Reward)
	case "equip":
		allowed := in.ID == ""
		var name string
		for _, c := range g.Styles {
			if c.ID == in.ID {
				allowed = true
				name = c.Name
				break
			}
		}
		if !allowed {
			problem(w, 403, "此外观尚未解锁。")
			return
		}
		switch in.Slot {
		case "title":
			g.Title = in.ID
		case "frame":
			g.Frame = in.ID
		default:
			problem(w, 400, "未知装饰位置。")
			return
		}
		_, err = tx.ExecContext(ctx, "INSERT INTO platform_cosmetics VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET title=excluded.title,frame=excluded.frame", uid, g.Title, g.Frame)
		if err == nil {
			_, err = tx.ExecContext(ctx, "INSERT INTO platform_worn VALUES(?,?,?,?) ON CONFLICT(uid,slot) DO UPDATE SET id=excluded.id,name=excluded.name", uid, in.Slot, in.ID, name)
		}
	default:
		problem(w, 400, "未知成长操作。")
		return
	}
	if err != nil || tx.Commit() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]bool{"ok": true})
}
