/*M!999999\- enable the sandbox mode */ /*!40101 SET @saved_cs_client     = @@character_set_client */; DROP TABLE IF EXISTS `authors`;
CREATE TABLE `authors` (
  `id` bigint NOT NULL AUTO_INCREMENT, `name` varchar(255) NOT NULL, `slug` varchar(80) DEFAULT 'it''s; \'ok\'', `bio` mediumtext, `active` tinyint(1) DEFAULT '1', `views` bigint unsigned DEFAULT NULL, `tiny` tinyint DEFAULT '-1', `rating` decimal(5,2) DEFAULT '1.50', `total` decimal(10,0) DEFAULT '0', `opens` time DEFAULT '10:00:00', `lines` varchar(9) DEFAULT 'x\ny',
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, `stamp` timestamp(6) NULL DEFAULT NULL, `uid` varchar(36) DEFAULT (uuid()), `kind` enum('a','b') DEFAULT 'a', `code` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT 'a, b', `lower_name` varchar(255) GENERATED ALWAYS AS (lower(`name`)) STORED,
  PRIMARY KEY (`id`), UNIQUE KEY `i1` (`name`(10)), KEY `i2` (`views` DESC,`name`), KEY `i4` ((lower(`slug`))), FULLTEXT KEY `i3` (`bio`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE `books` (
  `id` int unsigned NOT NULL AUTO_INCREMENT, `author_id` bigint NOT NULL, PRIMARY KEY (`id`), KEY `fk1` (`author_id`), CONSTRAINT `fk1` FOREIGN KEY (`author_id`) REFERENCES `authors` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT, CONSTRAINT `c` CHECK ((`author_id` > 0)) /*!80016 NOT ENFORCED */
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COMMENT='it''s' /*!50100 PARTITION BY RANGE (`id`) (PARTITION p0 VALUES LESS THAN (10) ENGINE = MyISAM) */;
/*!50001 CREATE VIEW `v` AS SELECT 
 1 AS `id`*/; /*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50001 VIEW `v` AS select `authors`.`id` AS `id` from `authors` */; INSERT INTO `schema_migrations` (version) VALUES ('20260203040506');
DELIMITER ;;
/*!50003 CREATE*/ /*!50003 TRIGGER `trg` BEFORE INSERT ON `authors` FOR EACH ROW BEGIN SET NEW.tiny = 1; SET NEW.views = 2; END */;;
DELIMITER ;
