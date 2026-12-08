package main

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
)

type matchSignal struct{ uid, signal, category, detail string }

// Inputs come from the final room, its recorded seats and the previous match
// ledger. Signals are review evidence; no policy action is taken here.
func flagMatch(ctx context.Context, tx *sql.Tx, id, queue string, now int64) error {
	var room string
	var rev, match int
	if err := tx.QueryRowContext(ctx, `SELECT r.code,coalesce((SELECT max(rev) FROM replay_frames WHERE room=r.code AND match=coalesce(json_extract(r.payload,'$.matchNumber'),1)),r.rev),coalesce(json_extract(r.payload,'$.matchNumber'),1)
 FROM platform_matches m JOIN rooms r ON r.code=m.room AND json_extract(r.payload,'$.platformMatchId')=m.id WHERE m.id=?`, id).Scan(&room, &rev, &match); err != nil {
		return err
	}
	var signals []matchSignal
	rows, err := tx.QueryContext(ctx, `SELECT mp.uid,mp.left_early,coalesce(json_extract(r.payload,'$.seats['||mp.seat||'].timeoutCount'),0),
 coalesce((SELECT sum(CASE WHEN m.queue LIKE '%:kingdoms' THEN coalesce(json_extract(pair.value,'$.alliedDamage'),0) WHEN target.camp=mp.camp THEN coalesce(json_extract(pair.value,'$.damage'),0) ELSE 0 END)
 FROM json_each(r.payload,'$.game.stats.pairs') pair JOIN platform_match_players target ON target.match_id=m.id AND target.seat=json_extract(pair.value,'$.to')
 WHERE json_extract(pair.value,'$.from')=mp.seat AND target.seat<>mp.seat),0)
 FROM platform_match_players mp JOIN platform_matches m ON m.id=mp.match_id JOIN rooms r ON m.room=r.code
 LEFT JOIN platform_match_bots b ON b.match_id=mp.match_id AND b.uid=mp.uid WHERE mp.match_id=? AND b.uid IS NULL`, id)
	if err != nil {
		return err
	}
	for rows.Next() {
		var uid string
		var left bool
		var timeouts, damage int
		if err = rows.Scan(&uid, &left, &timeouts, &damage); err != nil {
			rows.Close()
			return err
		}
		if left {
			signals = append(signals, matchSignal{uid, "withdraw", "afk", "本场主动退出，席位由服务器接管。"})
		}
		if timeouts >= 2 {
			signals = append(signals, matchSignal{uid, "timeouts", "afk", fmt.Sprintf("本场共有 %d 次真人决策到期，请结合断线记录复核。", timeouts)})
		}
		if damage >= 4 {
			signals = append(signals, matchSignal{uid, "friendly", "grief", fmt.Sprintf("本场对同阵营其他角色造成 %d 点伤害，请结合技能、阵营可见性和传导判断。", damage)})
		}
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	if queue == "ranked:identity5" || queue == "ranked:identity8" || queue == "ranked:kingdoms" {
		pairs, err := tx.QueryContext(ctx, `SELECT a.uid,b.uid,b.handle,a.handle,count(DISTINCT old.id) FROM platform_match_players a JOIN platform_match_players b ON a.match_id=b.match_id AND a.uid<b.uid
 JOIN platform_match_players prevA ON prevA.uid=a.uid JOIN platform_match_players prevB ON prevB.uid=b.uid AND prevB.match_id=prevA.match_id
 JOIN platform_matches old ON old.id=prevA.match_id WHERE a.match_id=? AND old.id<>a.match_id AND old.state='ended'
 AND old.queue IN ('ranked:identity5','ranked:identity8','ranked:kingdoms') AND old.finished BETWEEN ? AND ?
 GROUP BY a.uid,b.uid HAVING count(DISTINCT old.id)>=3`, id, now-7*86400000, now)
		if err != nil {
			return err
		}
		for pairs.Next() {
			var a, b, aName, bName string
			var n int
			if err = pairs.Scan(&a, &b, &bName, &aName, &n); err != nil {
				pairs.Close()
				return err
			}
			for _, x := range [][3]string{{a, b, bName}, {b, a, aName}} {
				signals = append(signals, matchSignal{x[0], "repeat-" + x[1], "collusion", fmt.Sprintf("最近七天与 %s 同桌完成 %d 场暗身份排位（含本场）。", x[2], n+1)})
			}
		}
		err = pairs.Err()
		pairs.Close()
		if err != nil {
			return err
		}
	}
	for _, s := range signals {
		exists := false
		if err = tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM platform_match_flags WHERE match_id=? AND uid=? AND signal=?)", id, s.uid, s.signal).Scan(&exists); err != nil {
			return err
		}
		if exists {
			continue
		}
		result, err := tx.ExecContext(ctx, `INSERT INTO platform_reports(uid,target,room,match,rev,category,detail,created) VALUES('system',?,?,?,?,?,?,?)`, s.uid, room, match, rev, s.category, s.detail, now)
		if err != nil {
			return err
		}
		rid, err := result.LastInsertId()
		if err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO platform_match_flags(match_id,uid,signal,report) VALUES(?,?,?,?)", id, s.uid, s.signal, rid); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO platform_audit(actor,action,target,at) VALUES('system',?,?,?)", "review."+strings.Split(s.signal, "-")[0], fmt.Sprint(rid), now); err != nil {
			return err
		}
	}
	return nil
}

// Reputation adjustments require an explicit moderator decision. Keep the real
// debit after the zero floor so an approved appeal restores the proper amount.
func reviewReputation(ctx context.Context, tx *sql.Tx, report, loss int) error {
	if loss == 0 {
		return nil
	}
	if loss < 5 || loss > 30 {
		return matchProblem{400, "人工信誉扣分应为 5 至 30。"}
	}
	var uid string
	var before int
	if err := tx.QueryRowContext(ctx, `SELECT r.target,coalesce((SELECT score FROM platform_reputation WHERE uid=r.target),100) FROM platform_reports r WHERE r.id=?`, report).Scan(&uid, &before); err != nil {
		return err
	}
	actual := min(loss, before)
	if _, err := tx.ExecContext(ctx, "INSERT INTO platform_review_credit(report,uid,loss,balance_before) VALUES(?,?,?,?)", report, uid, actual, before); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, "INSERT INTO platform_reputation(uid,score) VALUES(?,?) ON CONFLICT(uid) DO UPDATE SET score=excluded.score", uid, before-actual)
	return err
}
func restoreReviewCredit(ctx context.Context, tx *sql.Tx, sanction int) error {
	var report, loss int
	var uid string
	err := tx.QueryRowContext(ctx, `SELECT c.report,c.uid,c.loss FROM platform_review_credit c JOIN platform_sanctions s ON s.report=c.report WHERE s.id=? AND restored=0`, sanction).Scan(&report, &uid, &loss)
	if err == sql.ErrNoRows {
		return nil
	}
	if err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "UPDATE platform_reputation SET score=min(100,score+?) WHERE uid=?", loss, uid); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "UPDATE platform_review_credit SET restored=1 WHERE report=?", report)
	return err
}
