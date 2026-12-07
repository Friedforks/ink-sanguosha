import { integer, sqliteTable, text, index, primaryKey } from "drizzle-orm/sqlite-core";

export const rooms = sqliteTable("rooms", {
  code: text("code").primaryKey(),
  rev: integer("rev").notNull(),
  payload: text("payload").notNull(),
  expires: integer("expires").notNull(),
}, table => [index("rooms_expiry").on(table.expires)]);

export const matchHistory = sqliteTable("match_history", {
  room: text("room").notNull().references(() => rooms.code, {onDelete: "cascade"}),
  start: integer("start").notNull(),
  payload: text("payload").notNull(),
}, table => [primaryKey({columns:[table.room, table.start]})]);

export const chatRequests = sqliteTable("chat_requests", {
  room: text("room").notNull().references(() => rooms.code, {onDelete: "cascade"}),
  member: text("member").notNull(),
  request: text("request").notNull(),
}, table => [primaryKey({columns:[table.room, table.member, table.request]})]);
