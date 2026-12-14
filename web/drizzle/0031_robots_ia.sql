CREATE TABLE "robots_ia" (
	"day" text NOT NULL,
	"robot" text NOT NULL,
	"usage" text NOT NULL,
	"path" text NOT NULL,
	"n" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "robots_ia_day_robot_usage_path_pk" PRIMARY KEY("day","robot","usage","path")
);
