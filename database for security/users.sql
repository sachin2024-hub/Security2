-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Database: `registration_db`
-- Table: `users`
--
-- NOTE: This file does NOT drop your existing users.
-- It only adds a `role` column so Super Admin / Admin / User can log in.

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";
SET NAMES utf8mb4;

USE `registration_db`;

-- --------------------------------------------------------
-- Table structure for table `users`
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
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `registration_status` varchar(20) DEFAULT 'pending',
  `role` enum('super_admin','admin','user') NOT NULL DEFAULT 'user',
  PRIMARY KEY (`id`),
  UNIQUE KEY `id_number` (`id_number`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- Add role column to EXISTING users table (safe if already added)
ALTER TABLE `users`
  ADD COLUMN IF NOT EXISTS `role` enum('super_admin','admin','user') NOT NULL DEFAULT 'user';

-- Existing registered accounts stay as normal users
UPDATE `users`
SET `role` = 'user'
WHERE `role` IS NULL OR `role` = '';

-- Super Admin account (login: Superadmin1 / SuperAdmin1)
INSERT INTO `users` (
  `first_name`, `middle_name`, `last_name`, `suffix`, `birthday`, `age`, `gender`,
  `id_number`, `email`, `username`, `password`,
  `street`, `barangay`, `city`, `province`, `country`, `zip_code`,
  `registration_status`, `role`
)
SELECT
  'Super', NULL, 'Admin', '', '2000-01-01', 26, 'Male',
  'SA-001', 'superadmin@csu.edu.ph', 'Superadmin1',
  '$2y$10$iQrNBc2Dv8K5sUWc2gaW7OnQjJ5dOPrIuFD67AqSlH1SM7j4BNHvC',
  'Campus', 'Poblacion', 'Butuan', 'Agusan del Norte', 'Philippines', '8600',
  'complete', 'super_admin'
WHERE NOT EXISTS (SELECT 1 FROM `users` WHERE `username` = 'Superadmin1');

-- Admin account (login: Adminuser1 / AdminPass1)
INSERT INTO `users` (
  `first_name`, `middle_name`, `last_name`, `suffix`, `birthday`, `age`, `gender`,
  `id_number`, `email`, `username`, `password`,
  `street`, `barangay`, `city`, `province`, `country`, `zip_code`,
  `registration_status`, `role`
)
SELECT
  'System', NULL, 'Administrator', '', '1995-05-15', 31, 'Male',
  'AD-001', 'admin@csu.edu.ph', 'Adminuser1',
  '$2y$10$WjJwLEVX7gdPyAYhA93d/OGkXPfnmt7p4dLuTNq7J0698.5HMoKAu',
  'Campus', 'Poblacion', 'Butuan', 'Agusan del Norte', 'Philippines', '8600',
  'complete', 'admin'
WHERE NOT EXISTS (SELECT 1 FROM `users` WHERE `username` = 'Adminuser1');

COMMIT;
