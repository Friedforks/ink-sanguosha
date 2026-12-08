package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

const matchPresenceSQL = `INSERT INTO platform_match_presence(match_id,uid,seen) VALUES(?,?,?) ON CONFLICT(match_id,uid) DO UPDATE SET seen=max(seen,excluded.seen)`

func (p *platform) takeOfflineSeats(ctx context.Context, now int64) error {
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, `SELECT m.room,mp.seat FROM platform_matches m JOIN rooms r ON r.code=m.room AND json_extract(r.payload,'$.platformMatchId')=m.id
 JOIN platform_match_players mp ON mp.match_id=m.id
 LEFT JOIN platform_match_presence last ON last.match_id=m.id AND last.uid=mp.uid
 LEFT JOIN platform_match_bots bot ON bot.match_id=m.id AND bot.uid=mp.uid
 WHERE m.state='playing' AND bot.uid IS NULL AND json_extract(r.payload,'$.phase')='playing' AND
 coalesce(last.seen,max(m.created,m.deadline))<=? AND coalesce(json_extract(r.payload,'$.seats['||mp.seat||'].trustee'),0)=0`, now-30000)
	if err != nil {
		return err
	}
	type offline struct {
		room string
		seat int
	}
	var seats []offline
	for rows.Next() {
		var s offline
		if err = rows.Scan(&s.room, &s.seat); err != nil {
			rows.Close()
			return err
		}
		seats = append(seats, s)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	for _, s := range seats {
		if _, err = tx.ExecContext(ctx, `UPDATE rooms SET payload=json_set(payload,?,json('true')),rev=rev+1 WHERE code=?`, fmt.Sprintf("$.seats[%d].trustee", s.seat), s.room); err != nil {
			return err
		}
	}
	if err = tx.Commit(); err == nil && p.matchChanged != nil {
		for _, s := range seats {
			p.matchChanged(s.room)
		}
	}
	return err
}

// Updating the room revision makes an in-flight engine CAS retry with the new
// controller. No private cards are projected or copied outside the rules bridge.
func (p *platform) setMatchTrustee(ctx context.Context, id, uid string, withdraw bool, now int64) error {
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var seat int
	var room string
	var left bool
	err = tx.QueryRowContext(ctx, `SELECT m.room,mp.seat,mp.left_early FROM platform_matches m JOIN platform_match_players mp ON mp.match_id=m.id JOIN rooms r ON r.code=m.room AND json_extract(r.payload,'$.platformMatchId')=m.id
 WHERE m.id=? AND mp.uid=? AND m.state='playing' AND json_extract(r.payload,'$.phase')='playing'`, id, uid).Scan(&room, &seat, &left)
	if errors.Is(err, sql.ErrNoRows) {
		return matchProblem{409, "没有可操作的匹配席位。"}
	}
	if err != nil {
		return err
	}
	if left {
		if withdraw {
			return nil
		}
		return matchProblem{403, "已退出的席位由系统接管。"}
	}
	if withdraw {
		if _, err = tx.ExecContext(ctx, "INSERT INTO platform_reputation(uid,score) VALUES(?,90) ON CONFLICT(uid) DO UPDATE SET score=max(0,score-10)", uid); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "UPDATE platform_match_players SET left_early=1 WHERE match_id=? AND uid=?", id, uid); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO platform_queue_declines(uid,at,until) VALUES(?,?,?)", uid, now, now+300000); err != nil {
			return err
		}
	}
	if _, err = tx.ExecContext(ctx, matchPresenceSQL, id, uid, now); err != nil {
		return err
	}
	path := fmt.Sprintf("$.seats[%d]", seat)
	flag := "false"
	if withdraw {
		flag = "true"
	}
	if _, err = tx.ExecContext(ctx, `UPDATE rooms SET payload=json_set(payload,?,json(?),?,0),rev=rev+1 WHERE code=?`, path+".trustee", flag, path+".missedDecisions", room); err != nil {
		return err
	}
	if err = tx.Commit(); err == nil && p.matchChanged != nil {
		p.matchChanged(room)
	}
	return err
}
