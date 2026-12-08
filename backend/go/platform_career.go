package main

import (
	"database/sql"
	"errors"
	"net/http"
)

func (p *platform) careerStats(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	owner := uid
	if handle := r.URL.Query().Get("handle"); handle != "" {
		err := p.db.QueryRowContext(r.Context(), `SELECT uid FROM platform_accounts WHERE handle=?1 AND deleted=0 AND (uid=?2 OR (json_extract(bio,'$.privacy.publicHistory')=1 AND NOT EXISTS(SELECT 1 FROM platform_blocks b WHERE (b.owner=?2 AND b.target=platform_accounts.uid) OR (b.target=?2 AND b.owner=platform_accounts.uid))))`, handle, uid).Scan(&owner)
		if errors.Is(err, sql.ErrNoRows) {
			problem(w, 404, "没有公开的生涯资料。")
			return
		}
		if err != nil {
			platformFailure(w)
			return
		}
	}
	group := map[string]string{"": "json_extract(a.meta,'$.mode')", "mode": "json_extract(a.meta,'$.mode')", "hero": "s.hero", "role": "s.role"}[r.URL.Query().Get("group")]
	if group == "" {
		problem(w, 400, "未知的统计分组。")
		return
	}
	rows, err := communityRows(r.Context(), p.db, `SELECT `+group+` label,count(*) games,COUNT(g.won) scored,coalesce(sum(g.won),0) wins,coalesce(sum(g.mvp),0) mvp,round(avg(coalesce(json_extract(s.stats,'$.dealt'),0)),2) damage,round(avg(coalesce(json_extract(s.stats,'$.kills'),0)),2) kills,round(avg(coalesce(json_extract(s.stats,'$.healed'),0)),2) healed FROM platform_results s JOIN platform_archive a ON a.id=s.id LEFT JOIN platform_growth g ON g.id=s.id AND g.uid=s.uid WHERE s.uid=? GROUP BY label ORDER BY games DESC,label`, owner)
	if err != nil {
		platformFailure(w)
		return
	}
	curve, err := communityRows(r.Context(), p.db, `SELECT queue,season,at,cast(max(0,round(100*(mu_after-3*sigma_after))) as integer) rp FROM platform_rating_history WHERE uid=? AND queue LIKE 'ranked:%' ORDER BY at DESC LIMIT 200`, owner)
	if err != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]any{"rows": rows, "curve": curve})
}
