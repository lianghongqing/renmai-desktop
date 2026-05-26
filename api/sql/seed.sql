-- 种子数据：清空并重建分类、节点、关系
USE rm;

SET FOREIGN_KEY_CHECKS = 0;
DELETE FROM edges;
DELETE FROM nodes;
DELETE FROM categories;
SET FOREIGN_KEY_CHECKS = 1;

ALTER TABLE categories AUTO_INCREMENT = 1;
ALTER TABLE nodes AUTO_INCREMENT = 1;
ALTER TABLE edges AUTO_INCREMENT = 1;

-- ========== 分类（一级+二级） ==========
INSERT INTO categories (id, name, parent_id, color, icon, sort, status, created_at, updated_at) VALUES
(1,  '人物',   0, '#5a9fd4', '', 1, 1, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(2,  '公司',   0, '#f39c12', '', 2, 1, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(3,  '平台',   0, '#ff8c69', '', 3, 1, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(4,  '家人',   1, '#5a9fd4', '', 1, 1, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(5,  '朋友',   1, '#6fbf73', '', 2, 1, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(6,  '同事',   1, '#e67e22', '', 3, 1, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(7,  '同学',   1, '#9b59b6', '', 4, 1, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(8,  '科技公司',2, '#f39c12', '', 1, 1, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(9,  '投资机构',2, '#e84393', '', 2, 1, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(10, '社交媒体',3, '#ff8c69', '', 1, 1, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(11, '榜样偶像',1, '#1abc9c', '', 5, 1, UNIX_TIMESTAMP(), UNIX_TIMESTAMP());

-- ========== 节点 ==========
INSERT INTO nodes (id, name, category_id, title, company, phone, email, wechat, avatar, note, tags, importance, x_pos, y_pos, is_deleted, created_at, updated_at) VALUES
(1,  '我',              5, '', '', '', '', '', '', '核心自我',               '', 5, 0, 0, 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(2,  '小明',            5, '', '', '', '', '', '', '我的朋友',               '', 3, 0, 0, 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(3,  '小小明',          6, '', '', '', '', '', '', '小明的同事',             '', 3, 0, 0, 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(4,  '父母',            4, '', '', '', '', '', '', '',                       '', 4, 0, 0, 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(5,  '伴侣 · 林溪',     4, '', '', '', '', '', '', '',                       '', 5, 0, 0, 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(6,  '子女',            4, '', '', '', '', '', '', '',                       '', 4, 0, 0, 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(7,  '知己 · 王晴',     5, '', '', '', '', '', '', '',                       '', 3, 0, 0, 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(8,  '好友 · 陈铭',     5, '', '', '', '', '', '', '',                       '', 3, 0, 0, 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(9,  '同事 · 张振国',   6, '', '', '', '', '', '', '',                       '', 2, 0, 0, 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(10, '合伙人 · 赵岳',   6, '', '', '', '', '', '', '',                       '', 3, 0, 0, 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(11, '云创科技',        8, '', '主营企业SaaS', '', '', '', '', '',           '', 3, 0, 0, 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP());

-- ========== 关系 ==========
INSERT INTO edges (id, source_id, target_id, label, relation_type, strength, note, is_deleted, created_at, updated_at) VALUES
(1,  1,  2,  '朋友',      'friend',            3, '', 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(2,  2,  3,  '同事',      'colleague',         2, '', 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(3,  1,  4,  '子女',      'family',            5, '', 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(4,  1,  5,  '伴侣',      'family',            5, '', 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(5,  1,  6,  '父母',      'family',            4, '', 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(6,  1,  7,  '知己',      'friend',            4, '', 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(7,  1,  8,  '好友',      'friend',            3, '', 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(8,  1,  9,  '同事',      'colleague',         2, '', 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(9,  1,  10, '合伙人',    'colleague',         3, '', 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP()),
(10, 1,  11, '任职 CEO',  'company_relation',  3, '', 0, UNIX_TIMESTAMP(), UNIX_TIMESTAMP());
