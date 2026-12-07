CREATE TABLE IF NOT EXISTS `match_history` (
	`room` text NOT NULL,
	`start` integer NOT NULL,
	`payload` text NOT NULL,
	PRIMARY KEY(`room`, `start`),
	FOREIGN KEY (`room`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
