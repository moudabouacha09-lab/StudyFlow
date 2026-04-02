CREATE TABLE `analytics` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`totalLessonsCompleted` int NOT NULL DEFAULT 0,
	`totalLessonsRemaining` int NOT NULL DEFAULT 0,
	`overallProgress` decimal(5,2) NOT NULL DEFAULT '0',
	`lessonsPerWeek` decimal(8,2) DEFAULT '0',
	`estimatedCompletionDate` timestamp,
	`currentStreak` int DEFAULT 0,
	`lastStudyDate` timestamp,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `analytics_id` PRIMARY KEY(`id`),
	CONSTRAINT `analytics_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `lessons` (
	`id` int AUTO_INCREMENT NOT NULL,
	`subjectId` int NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`complexity` varchar(50) DEFAULT 'medium',
	`isCompleted` boolean NOT NULL DEFAULT false,
	`completionPercentage` decimal(5,2) NOT NULL DEFAULT '0',
	`weight` decimal(5,2) DEFAULT '1',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `lessons_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `studyLogs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`lessonId` int,
	`subjectId` int NOT NULL,
	`entry` text NOT NULL,
	`detectedLesson` varchar(255),
	`progressUpdate` decimal(5,2) DEFAULT '0',
	`aiAnalysis` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `studyLogs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `subjects` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`name` varchar(255) NOT NULL,
	`curriculum` text NOT NULL,
	`completionPercentage` decimal(5,2) NOT NULL DEFAULT '0',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `subjects_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `weeklyReports` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`weekStartDate` timestamp NOT NULL,
	`weekEndDate` timestamp NOT NULL,
	`lessonsCompleted` int NOT NULL DEFAULT 0,
	`progressGained` decimal(5,2) NOT NULL DEFAULT '0',
	`consistencyScore` decimal(5,2) DEFAULT '0',
	`motivationalFeedback` text,
	`studyDays` int DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `weeklyReports_id` PRIMARY KEY(`id`)
);
