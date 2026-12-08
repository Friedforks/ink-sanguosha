package main

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

const noticeDeliverySchema = `CREATE TABLE IF NOT EXISTS platform_mail_delivery(id INTEGER PRIMARY KEY,uid TEXT NOT NULL,body TEXT NOT NULL,attempt INTEGER NOT NULL DEFAULT 0,next INTEGER NOT NULL,delivered INTEGER)`

func (p *platform) deliverNotices(ctx context.Context, now time.Time) error {
	if p.auth == nil || p.auth.mail == nil {
		return nil
	}
	for i := 0; i < 16; i++ {
		var id int64
		var uid, body, to string
		var tries int
		err := p.db.QueryRowContext(ctx, `UPDATE platform_mail_delivery SET attempt=attempt+1,next=?1+60000 WHERE id=(SELECT id FROM platform_mail_delivery WHERE delivered IS NULL AND next<=?1 ORDER BY id LIMIT 1) RETURNING id,uid,body,attempt`, now.UnixMilli()).Scan(&id, &uid, &body, &tries)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		err = p.db.QueryRowContext(ctx, "SELECT email FROM platform_accounts WHERE uid=? AND deleted=0", uid).Scan(&to)
		if err == nil {
			err = p.auth.mail(ctx, to, "review", body)
		}
		if errors.Is(err, sql.ErrNoRows) || err == nil {
			_, err = p.db.ExecContext(ctx, "UPDATE platform_mail_delivery SET delivered=? WHERE id=?", now.UnixMilli(), id)
		} else {
			backoff := time.Duration(1<<min(tries, 10)) * time.Minute
			_, err = p.db.ExecContext(ctx, "UPDATE platform_mail_delivery SET next=? WHERE id=?", now.Add(backoff).UnixMilli(), id)
		}
		if err != nil {
			return err
		}
	}
	return nil
}
