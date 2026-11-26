CSU Volleyball - Super Admin Database
=====================================

Database Name: registration_db
Location: super_admin/database/

FILES:
------
1. super_admin_database.sql  - Full SQL file (import sa phpMyAdmin)
2. install.php               - Auto installer (open sa browser)

HOW TO INSTALL (Choose ONE method):

METHOD 1 - phpMyAdmin (Recommended):
1. Open http://localhost/phpmyadmin
2. Click "Import" tab
3. Choose file: super_admin_database.sql
4. Click "Go"

METHOD 2 - Browser Installer:
1. Open http://localhost/IT107%20semi_final_part1/super_admin/database/install.php
2. Wait for "Database installed successfully"

METHOD 3 - Existing setup script:
1. Open http://localhost/IT107%20semi_final_part1/php/setup_database.php

LOGIN AFTER INSTALL:
--------------------
Super Admin  : Superadmin1 / SuperAdmin1
Administrator: Adminuser1  / AdminPass1

TABLES CREATED:
---------------
- users (with role, employee_id, account_status, approval_status)
- security_questions
- teams
- players
- player_statistics
- games
- delete_requests
- roles
- privileges
- system_settings
- activity_logs
