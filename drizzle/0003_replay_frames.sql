CREATE TABLE `replay_frames` (
	`room` text NOT NULL,
	`match` integer NOT NULL,
	`rev` integer NOT NULL,
	`info` text NOT NULL,
	`public_frame` text NOT NULL,
	`full_frame` text NOT NULL,
	PRIMARY KEY(`room`, `match`, `rev`),
	FOREIGN KEY (`room`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
