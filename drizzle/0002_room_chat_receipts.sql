CREATE TABLE IF NOT EXISTS `chat_requests` (
	`room` text NOT NULL,
	`member` text NOT NULL,
	`request` text NOT NULL,
	PRIMARY KEY(`room`, `member`, `request`),
	FOREIGN KEY (`room`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
