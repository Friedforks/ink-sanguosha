package main

import (
	"crypto/hmac"
	"crypto/sha1"
	"crypto/subtle"
	"database/sql"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

func (p *platform) opsRoutes(mux *http.ServeMux) error {
	if _, err := p.db.Exec(reviewCreditSchema); err != nil {
		return err
	}
	_, err := p.db.Exec(`CREATE TABLE IF NOT EXISTS platform_reports(id INTEGER PRIMARY KEY,uid TEXT NOT NULL,target TEXT NOT NULL,room TEXT NOT NULL,match INTEGER NOT NULL,rev INTEGER NOT NULL,category TEXT NOT NULL,detail TEXT NOT NULL,created INTEGER NOT NULL,state TEXT NOT NULL DEFAULT 'open');
 CREATE TABLE IF NOT EXISTS platform_sanctions(id INTEGER PRIMARY KEY,uid TEXT NOT NULL,kind TEXT NOT NULL,reason TEXT NOT NULL,until INTEGER NOT NULL,report INTEGER NOT NULL UNIQUE REFERENCES platform_reports);
 CREATE INDEX IF NOT EXISTS platform_sanctions_uid ON platform_sanctions(uid,kind,until);
 CREATE TABLE IF NOT EXISTS platform_appeals(sanction INTEGER PRIMARY KEY REFERENCES platform_sanctions,detail TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'open');
 CREATE TABLE IF NOT EXISTS platform_report_evidence(report INTEGER PRIMARY KEY REFERENCES platform_reports,public_frame TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS platform_notices(id INTEGER PRIMARY KEY,body TEXT NOT NULL,at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS platform_audit(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,at INTEGER NOT NULL);
 CREATE TRIGGER IF NOT EXISTS platform_audit_fixed BEFORE UPDATE ON platform_audit BEGIN SELECT RAISE(ABORT,'immutable'); END;
 CREATE TRIGGER IF NOT EXISTS platform_audit_retain BEFORE DELETE ON platform_audit BEGIN SELECT RAISE(ABORT,'immutable'); END;`)
	if err != nil {
		return err
	}
	if _, err = p.db.Exec(controlSchema + ";" + noticeDeliverySchema); err != nil {
		return err
	}
	if p.auth != nil {
		p.reloadWords()
	}
	mux.HandleFunc("GET /api/admin/status", p.manage)
	mux.HandleFunc("POST /api/admin/status", p.manage)
	mux.HandleFunc("GET /api/inbox", p.mailInbox)
	mux.HandleFunc("POST /api/reports", p.report)
	mux.HandleFunc("GET /api/sanctions", p.mySanctions)
	mux.HandleFunc("POST /api/appeals", p.appeal)
	mux.HandleFunc("GET /api/notices", p.notices)
	mux.HandleFunc("GET /api/admin/review", p.review)
	mux.HandleFunc("GET /api/admin/reports/{id}/evidence", p.reportEvidence)
	mux.HandleFunc("POST /api/admin/review", p.review)
	return nil
}
func (p *platform) sanctioned(r *http.Request, uid, kind string) (bool, error) {
	var on bool
	err := p.db.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM platform_sanctions WHERE uid=? AND kind IN ('account',?) AND (until=0 OR until>?) )`, uid, kind, time.Now().UnixMilli()).Scan(&on)
	return on, err
}
func (p *platform) report(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	var in struct {
		Code, Category, Detail string
		Match, Rev, Seat       int
	}
	if !platformInput(w, r, &in) {
		return
	}
	categories := map[string]bool{"afk": true, "grief": true, "collusion": true, "abuse": true, "cheat": true, "name": true}
	if !categories[in.Category] || !roomCode.MatchString(in.Code) || in.Match < 1 || in.Seat < 0 || in.Seat > 7 || in.Rev < 0 || len([]rune(in.Detail)) > 1000 {
		problem(w, 400, "请检查举报类别、席位与回放位置。")
		return
	}
	tx, err := p.db.BeginTx(r.Context(), nil)
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	var target, frame string
	err = tx.QueryRowContext(r.Context(), `SELECT json_extract(seat.value,'$.owner'),f.public_frame FROM rooms r JOIN replay_frames f ON f.room=r.code AND f.match=?2 AND f.rev=?5,json_each(r.payload,'$.seats') seat WHERE r.code=?1 AND coalesce(json_extract(r.payload,'$.matchNumber'),1)=?2 AND seat.key=?3 AND json_extract(seat.value,'$.kind')='human' AND EXISTS(SELECT 1 FROM json_each(r.payload,'$.members') WHERE key=?4)`, in.Code, in.Match, in.Seat, uid, in.Rev).Scan(&target, &frame)
	if err == sql.ErrNoRows {
		problem(w, 404, "该对局、席位或回放位置不可用。")
		return
	}
	if err != nil {
		platformFailure(w)
		return
	}
	if target == uid {
		problem(w, 400, "请选择其他玩家。")
		return
	}
	res, err := tx.ExecContext(r.Context(), `INSERT INTO platform_reports(uid,target,room,match,rev,category,detail,created) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM platform_reports WHERE uid=? AND created>?)<10`, uid, target, in.Code, in.Match, in.Rev, in.Category, in.Detail, time.Now().UnixMilli(), uid, time.Now().Add(-time.Hour).UnixMilli())
	if err != nil {
		platformFailure(w)
		return
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		problem(w, 429, "本小时举报次数已达上限。")
		return
	}
	id, _ := res.LastInsertId()
	if _, err = tx.Exec("INSERT INTO platform_report_evidence VALUES(?,?)", id, frame); err != nil || tx.Commit() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]int64{"id": id})
}
func (p *platform) reportEvidence(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	if !p.moderator(r, uid) {
		problem(w, 403, "需要管理员授权。")
		return
	}
	var raw string
	err := p.db.QueryRowContext(r.Context(), "SELECT public_frame FROM platform_report_evidence WHERE report=?", r.PathValue("id")).Scan(&raw)
	if err == sql.ErrNoRows {
		problem(w, 404, "没有存档证据。")
		return
	}
	if err != nil {
		platformFailure(w)
		return
	}
	noCache(w)
	_, _ = w.Write([]byte(raw))
}

func (p *platform) mySanctions(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	rows, err := p.db.QueryContext(r.Context(), "SELECT s.id,s.kind,s.reason,s.until,coalesce(a.state,'') FROM platform_sanctions s LEFT JOIN platform_appeals a ON a.sanction=s.id WHERE s.uid=? ORDER BY s.id DESC LIMIT 100", uid)
	if err != nil {
		platformFailure(w)
		return
	}
	defer rows.Close()
	list := []map[string]any{}
	for rows.Next() {
		var id, until int64
		var kind, reason, state string
		if rows.Scan(&id, &kind, &reason, &until, &state) != nil {
			platformFailure(w)
			return
		}
		list = append(list, map[string]any{"id": id, "kind": kind, "reason": reason, "until": until, "appeal": state})
	}
	platformJSON(w, list)
}
func (p *platform) appeal(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	var in struct {
		ID     int
		Detail string
	}
	if !platformInput(w, r, &in) {
		return
	}
	if len([]rune(strings.TrimSpace(in.Detail))) < 1 || len([]rune(in.Detail)) > 1000 {
		problem(w, 400, "申诉理由需 1–1000 字。")
		return
	}
	res, err := p.db.ExecContext(r.Context(), `INSERT OR IGNORE INTO platform_appeals(sanction,detail) SELECT id,? FROM platform_sanctions WHERE id=? AND uid=?`, in.Detail, in.ID, uid)
	if err != nil {
		platformFailure(w)
		return
	}
	n, _ := res.RowsAffected()
	if n != 1 {
		problem(w, 409, "此处罚不可重复申诉。")
		return
	}
	platformJSON(w, map[string]bool{"ok": true})
}
func (p *platform) notices(w http.ResponseWriter, r *http.Request) {
	rows, err := p.db.QueryContext(r.Context(), "SELECT id,body,at FROM platform_notices ORDER BY id DESC LIMIT 20")
	if err != nil {
		platformFailure(w)
		return
	}
	defer rows.Close()
	type notice struct {
		ID   int    `json:"id"`
		Body string `json:"body"`
		At   int64  `json:"at"`
	}
	list := []notice{}
	for rows.Next() {
		var x notice
		if rows.Scan(&x.ID, &x.Body, &x.At) != nil {
			platformFailure(w)
			return
		}
		list = append(list, x)
	}
	platformJSON(w, list)
}
func timeCode(key []byte, tick int64) string {
	var input [8]byte
	binary.BigEndian.PutUint64(input[:], uint64(tick))
	m := hmac.New(sha1.New, key)
	m.Write(input[:])
	sum := m.Sum(nil)
	offset := sum[len(sum)-1] & 15
	return fmt.Sprintf("%06d", (binary.BigEndian.Uint32(sum[offset:])&0x7fffffff)%1000000)
}
func (p *platform) moderator(r *http.Request, uid string) bool {
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	ip := net.ParseIP(host)
	allowed := ip.IsLoopback()
	if list := os.Getenv("INK_ADMIN_NETWORKS"); list != "" {
		allowed = false
		for _, v := range strings.Split(list, ",") {
			_, block, err := net.ParseCIDR(strings.TrimSpace(v))
			if err == nil && block.Contains(ip) {
				allowed = true
			}
		}
	}
	if !allowed || !sameOrigin(r) || r.Host != os.Getenv("INK_ADMIN_HOST") || !strings.Contains(","+os.Getenv("INK_ADMIN_UIDS")+",", ","+uid+",") {
		return false
	}
	bucket := time.Now().Unix() / 60
	var failures int
	err := p.db.QueryRowContext(r.Context(), "SELECT coalesce((SELECT failures FROM platform_admin_limits WHERE uid=? AND window=?),0)", uid, bucket).Scan(&failures)
	if err != nil || failures >= 6 {
		return false
	}
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(strings.ToUpper(strings.TrimRight(os.Getenv("INK_ADMIN_TOTP"), "=")))
	if err != nil || len(key) < 16 {
		return false
	}
	tick := time.Now().Unix() / 30
	code := []byte(r.Header.Get("X-Ink-Admin-Code"))
	valid := 0
	for i := int64(-1); i <= 1; i++ {
		valid |= subtle.ConstantTimeCompare(code, []byte(timeCode(key, tick+i)))
	}
	if valid != 1 {
		_, _ = p.db.ExecContext(r.Context(), `INSERT INTO platform_admin_limits VALUES(?,?,1) ON CONFLICT(uid) DO UPDATE SET failures=CASE WHEN window=excluded.window THEN failures+1 ELSE 1 END,window=excluded.window`, uid, bucket)
	}
	return valid == 1
}
func (p *platform) review(w http.ResponseWriter, r *http.Request) {
	uid, ok := p.member(w, r)
	if !ok {
		return
	}
	if !p.moderator(r, uid) {
		problem(w, 403, "需要管理员授权。")
		return
	}
	if r.Method == "GET" {
		rows, err := p.db.QueryContext(r.Context(), `SELECT r.id,room,match,rev,category,r.detail,r.state,coalesce(s.id,0),coalesce(a.detail,''),coalesce(a.state,''),r.uid='system',r.target FROM platform_reports r LEFT JOIN platform_sanctions s ON s.report=r.id LEFT JOIN platform_appeals a ON a.sanction=s.id WHERE r.state='open' OR a.state='open' ORDER BY r.id LIMIT 200`)
		if err != nil {
			platformFailure(w)
			return
		}
		defer rows.Close()
		list := []map[string]any{}
		for rows.Next() {
			var id, match, rev, sanction int
			var code, category, detail, state, appeal, appealState string
			var automatic bool
			var target string
			if rows.Scan(&id, &code, &match, &rev, &category, &detail, &state, &sanction, &appeal, &appealState, &automatic, &target) != nil {
				platformFailure(w)
				return
			}
			list = append(list, map[string]any{"id": id, "code": code, "match": match, "rev": rev, "category": category, "detail": detail, "state": state, "sanction": sanction, "appeal": appeal, "appealState": appealState, "automatic": automatic, "target": target})
		}
		platformJSON(w, list)
		return
	}
	var in struct {
		Action, Reason, Kind string
		ID                   int
		Hours                int
		CreditLoss           int
	}
	if !platformInput(w, r, &in) {
		return
	}
	if strings.TrimSpace(in.Reason) == "" || len([]rune(in.Reason)) > 500 || in.Hours < 0 || in.Hours > 24*366 {
		problem(w, 400, "请检查理由与时长。")
		return
	}
	if in.CreditLoss != 0 && (in.Action != "sanction" || in.CreditLoss < 5 || in.CreditLoss > 30) {
		problem(w, 400, "信誉扣分须随人工处罚提交，范围为 5 至 30。")
		return
	}
	tx, err := p.db.BeginTx(r.Context(), nil)
	if err != nil {
		platformFailure(w)
		return
	}
	defer tx.Rollback()
	now := time.Now()
	var changed sql.Result
	switch in.Action {
	case "announce":
		changed, err = tx.Exec("INSERT INTO platform_notices(body,at) VALUES(?,?)", in.Reason, now.UnixMilli())
	case "dismiss", "sanction":
		if in.Action == "sanction" {
			switch in.Kind {
			case "mute", "ranked", "queue", "account":
			default:
				problem(w, 400, "未知处罚类型。")
				return
			}
			until := int64(0)
			if in.Hours > 0 {
				until = now.Add(time.Duration(in.Hours) * time.Hour).UnixMilli()
			}
			_, err = tx.Exec(`INSERT INTO platform_sanctions(uid,kind,reason,until,report) SELECT target,?,?,?,id FROM platform_reports WHERE id=? AND state='open'`, in.Kind, in.Reason, until, in.ID)
		}
		if err == nil {
			changed, err = tx.Exec("UPDATE platform_reports SET state=? WHERE id=? AND state='open'", in.Action, in.ID)
		}
	case "approveAppeal", "denyAppeal":
		changed, err = tx.Exec("UPDATE platform_appeals SET state=? WHERE sanction=? AND state='open'", in.Action, in.ID)
		if err == nil && in.Action == "approveAppeal" {
			_, err = tx.Exec("UPDATE platform_sanctions SET until=? WHERE id=?", now.UnixMilli(), in.ID)
		}
	default:
		problem(w, 400, "未知审核操作。")
		return
	}
	if err != nil {
		platformFailure(w)
		return
	}
	n, _ := changed.RowsAffected()
	if n != 1 {
		problem(w, 409, "记录已处理或不存在。")
		return
	}
	if in.Action == "sanction" && in.CreditLoss > 0 {
		err = reviewReputation(r.Context(), tx, in.ID, in.CreditLoss)
	}
	if in.Action == "approveAppeal" {
		err = restoreReviewCredit(r.Context(), tx, in.ID)
	}
	if err != nil {
		platformFailure(w)
		return
	}
	if in.Action == "approveAppeal" || in.Action == "denyAppeal" || in.Action == "sanction" {
		var target string
		if in.Action == "sanction" {
			err = tx.QueryRow("SELECT target FROM platform_reports WHERE id=?", in.ID).Scan(&target)
		} else {
			err = tx.QueryRow("SELECT uid FROM platform_sanctions WHERE id=?", in.ID).Scan(&target)
		}
		title := map[string]string{"approveAppeal": "申诉通过", "denyAppeal": "申诉未通过", "sanction": "处罚通知"}[in.Action]
		notice := title + " · " + in.Reason
		if err == nil {
			_, err = tx.Exec("INSERT INTO platform_mail(uid,body,at) VALUES(?,?,?)", target, notice, now.UnixMilli())
		}
		if err == nil && in.Action != "sanction" {
			_, err = tx.Exec("INSERT INTO platform_mail_delivery(uid,body,next) VALUES(?,?,?)", target, notice, now.UnixMilli())
		}
		if err != nil {
			platformFailure(w)
			return
		}
	}
	_, err = tx.Exec("INSERT INTO platform_audit(actor,action,target,at) VALUES(?,?,?,?)", uid, in.Action, strconv.Itoa(in.ID), now.UnixMilli())
	if err != nil || tx.Commit() != nil {
		platformFailure(w)
		return
	}
	platformJSON(w, map[string]bool{"ok": true})
}
