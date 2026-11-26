-- ============================================================
-- CSU Volleyball Management System
-- Super Administrator Database
-- Database Name: registration_db
--
-- HOW TO IMPORT (phpMyAdmin):
-- 1. Open http://localhost/phpmyadmin
-- 2. Click "Import" tab
-- 3. Choose this file: super_admin_database.sql
-- 4. Click "Go"
--
-- OR run in browser:
-- http://localhost/IT107%20semi_final_part1/super_admin/database/install.php
-- ============================================================

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";
SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS `registration_db`
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_general_ci;

USE `registration_db`;

-- --------------------------------------------------------
-- EXISTING USERS TABLE (keep if already exists)
-- Adds Super Admin columns for volleyball system
-- --------------------------------------------------------

CREATE TABLE IF NOT EXISTS `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `first_name` varchar(50) NOT NULL,
  `middle_name` varchar(50) DEFAULT NULL,
  `last_name` varchar(50) NOT NULL,
  `suffix` varchar(10) DEFAULT NULL,
  `birthday` date NOT NULL,
  `age` int(11) NOT NULL,
  `gender` enum('Male','Female') NOT NULL,
  `id_number` varchar(20) NOT NULL,
  `email` varchar(100) NOT NULL,
  `username` varchar(50) NOT NULL,
  `password` varchar(255) NOT NULL,
  `street` varchar(100) NOT NULL,
  `barangay` varchar(100) NOT NULL,
  `city` varchar(100) NOT NULL,
  `province` varchar(100) NOT NULL,
  `country` varchar(100) NOT NULL,
  `zip_code` varchar(10) NOT NULL,
  `registration_status` varchar(20) DEFAULT 'pending',
  `employee_id` varchar(20) DEFAULT NULL,
  `role` enum('super_admin','admin','user') NOT NULL DEFAULT 'user',
  `account_status` enum('active','blocked') NOT NULL DEFAULT 'active',
  `approval_status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `phone` varchar(20) DEFAULT NULL,
  `privileges` text DEFAULT NULL,
  `created_by` int(11) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `id_number` (`id_number`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Security questions table (existing registration system)
CREATE TABLE IF NOT EXISTS `security_questions` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `authQuestion1` varchar(255) DEFAULT NULL,
  `authAnswer1` varchar(255) DEFAULT NULL,
  `authQuestion2` varchar(255) DEFAULT NULL,
  `authAnswer2` varchar(255) DEFAULT NULL,
  `authQuestion3` varchar(255) DEFAULT NULL,
  `authAnswer3` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------
-- VOLLEYBALL SYSTEM TABLES
-- --------------------------------------------------------

CREATE TABLE IF NOT EXISTS `teams` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `coach` varchar(100) DEFAULT NULL,
  `ranking` int(11) DEFAULT 0,
  `wins` int(11) DEFAULT 0,
  `losses` int(11) DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `players` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) DEFAULT NULL,
  `employee_id` varchar(20) NOT NULL,
  `first_name` varchar(50) NOT NULL,
  `last_name` varchar(50) NOT NULL,
  `email` varchar(100) DEFAULT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `position` varchar(50) DEFAULT NULL,
  `jersey_number` int(11) DEFAULT NULL,
  `status` enum('active','injured','inactive') DEFAULT 'active',
  `team_id` int(11) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `team_id` (`team_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `player_statistics` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `player_id` int(11) NOT NULL,
  `games_played` int(11) DEFAULT 0,
  `points` int(11) DEFAULT 0,
  `kills` int(11) DEFAULT 0,
  `aces` int(11) DEFAULT 0,
  `blocks` int(11) DEFAULT 0,
  `digs` int(11) DEFAULT 0,
  `assists` int(11) DEFAULT 0,
  `errors` int(11) DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `player_id` (`player_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `games` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `team1_id` int(11) NOT NULL,
  `team2_id` int(11) NOT NULL,
  `schedule_date` datetime NOT NULL,
  `venue` varchar(150) DEFAULT NULL,
  `status` enum('scheduled','completed','cancelled') DEFAULT 'scheduled',
  `team1_score` int(11) DEFAULT 0,
  `team2_score` int(11) DEFAULT 0,
  `winner_team_id` int(11) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `delete_requests` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `target_type` enum('account','player') NOT NULL,
  `target_id` int(11) NOT NULL,
  `reason` text NOT NULL,
  `requested_by` int(11) NOT NULL,
  `status` enum('pending','approved','rejected') DEFAULT 'pending',
  `reviewed_by` int(11) DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `roles` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(50) NOT NULL,
  `description` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `privileges` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `role_id` int(11) NOT NULL,
  `privilege_key` varchar(80) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `role_id` (`role_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `system_settings` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `setting_key` varchar(80) NOT NULL,
  `setting_value` text NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `setting_key` (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `activity_logs` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) DEFAULT NULL,
  `action` varchar(100) NOT NULL,
  `details` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------
-- DEFAULT ROLES
-- --------------------------------------------------------

INSERT IGNORE INTO `roles` (`id`, `name`, `description`) VALUES
(1, 'super_admin', 'Highest-level account with full system control'),
(2, 'admin', 'Second-level account for user and volleyball operations'),
(3, 'user', 'Normal player account');

-- --------------------------------------------------------
-- DEFAULT SYSTEM SETTINGS
-- --------------------------------------------------------

INSERT IGNORE INTO `system_settings` (`setting_key`, `setting_value`) VALUES
('site_name', 'CSU Volleyball Management System'),
('registration_auto_approve', '0'),
('max_teams', '20');

-- --------------------------------------------------------
-- DEFAULT PRIVILEGES
-- --------------------------------------------------------

INSERT IGNORE INTO `privileges` (`id`, `role_id`, `privilege_key`) VALUES
(1, 1, 'manage_accounts'),
(2, 1, 'manage_players'),
(3, 1, 'manage_teams'),
(4, 1, 'manage_settings'),
(5, 1, 'approve_deletions'),
(6, 1, 'approve_registrations'),
(7, 2, 'manage_players'),
(8, 2, 'manage_teams'),
(9, 2, 'approve_registrations'),
(10, 2, 'request_deletions');

-- --------------------------------------------------------
-- DEFAULT SUPER ADMIN & ADMIN ACCOUNTS
-- Password: SuperAdmin1 / AdminPass1
-- --------------------------------------------------------

INSERT IGNORE INTO `users` (
  `id`, `first_name`, `last_name`, `birthday`, `age`, `gender`,
  `id_number`, `email`, `username`, `password`,
  `street`, `barangay`, `city`, `province`, `country`, `zip_code`,
  `registration_status`, `employee_id`, `role`, `account_status`, `approval_status`
) VALUES
(1, 'Super', 'Admin', '2000-01-01', 26, 'Male',
 'SA-001', 'superadmin@csu.edu.ph', 'Superadmin1',
 '$2y$10$ryqN/yZ2mfDWlI4AD3ihmuIU.V17hhZ6PdtKkM2RgkRI.HsCJfTVS',
 'Campus', 'Poblacion', 'Butuan', 'Agusan del Norte', 'Philippines', '8600',
 'complete', 'EMP-SA001', 'super_admin', 'active', 'approved'),
(2, 'System', 'Administrator', '1995-05-15', 31, 'Male',
 'AD-001', 'admin@csu.edu.ph', 'Adminuser1',
 '$2y$10$31vUD8UDyxpzGZeZSw6F6.SGvTXa3c3NXV8AjtZGOy5aQcdTTd3VS',
 'Campus', 'Poblacion', 'Butuan', 'Agusan del Norte', 'Philippines', '8600',
 'complete', 'EMP-AD001', 'admin', 'active', 'approved');

-- --------------------------------------------------------
-- SAMPLE TEAMS
-- --------------------------------------------------------

INSERT IGNORE INTO `teams` (`id`, `name`, `coach`, `ranking`, `wins`, `losses`) VALUES
(1, 'CSU Volleyball Team', 'Coach Maria Santos', 1, 8, 2),
(2, 'CSU Spikers', 'Coach Juan Dela Cruz', 2, 6, 4);

-- --------------------------------------------------------
-- SAMPLE PLAYERS
-- --------------------------------------------------------

INSERT IGNORE INTO `players` (`id`, `employee_id`, `first_name`, `last_name`, `email`, `position`, `jersey_number`, `status`, `team_id`) VALUES
(1, 'PLR-001', 'Juan', 'Reyes', 'juan@csu.edu.ph', 'Setter', 7, 'active', 1),
(2, 'PLR-002', 'Maria', 'Garcia', 'maria@csu.edu.ph', 'Outside Hitter', 10, 'active', 1),
(3, 'PLR-003', 'Pedro', 'Lopez', 'pedro@csu.edu.ph', 'Middle Blocker', 5, 'injured', 1),
(4, 'PLR-004', 'Ana', 'Cruz', 'ana@csu.edu.ph', 'Libero', 3, 'active', 2);

INSERT IGNORE INTO `player_statistics` (`id`, `player_id`, `games_played`, `points`, `kills`, `aces`, `blocks`, `digs`, `assists`, `errors`) VALUES
(1, 1, 12, 45, 18, 3, 5, 22, 85, 8),
(2, 2, 12, 62, 28, 2, 8, 15, 5, 12),
(3, 3, 8, 30, 12, 1, 10, 8, 2, 6),
(4, 4, 10, 20, 5, 4, 2, 48, 3, 4);

-- --------------------------------------------------------
-- SAMPLE GAMES
-- --------------------------------------------------------

INSERT IGNORE INTO `games` (`id`, `team1_id`, `team2_id`, `schedule_date`, `venue`, `status`, `team1_score`, `team2_score`, `winner_team_id`) VALUES
(1, 1, 2, '2025-08-01 14:00:00', 'CSU Gymnasium', 'completed', 3, 1, 1),
(2, 1, 2, '2025-08-20 14:00:00', 'CSU Gymnasium', 'scheduled', 0, 0, NULL);

-- --------------------------------------------------------
-- SAMPLE DELETE REQUEST (for Delete Management demo)
-- --------------------------------------------------------

INSERT IGNORE INTO `delete_requests` (`id`, `target_type`, `target_id`, `reason`, `requested_by`, `status`) VALUES
(1, 'player', 3, 'Player transferred to another school.', 2, 'pending');

COMMIT;

-- ============================================================
-- DONE! Login credentials:
-- Super Admin : Superadmin1 / SuperAdmin1
-- Admin       : Adminuser1  / AdminPass1
-- ============================================================
