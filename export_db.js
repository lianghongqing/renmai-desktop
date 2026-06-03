// 导出当前数据库为SQL备份
var mysql = require('mysql');
var fs = require('fs');
var conn = mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: '5fbac11cf11b',
    database: 'rm'
});

var lines = [];
lines.push('-- 三国数据备份 ' + new Date().toISOString());
lines.push('USE rm;');
lines.push('SET FOREIGN_KEY_CHECKS = 0;');
lines.push('DELETE FROM edges;');
lines.push('DELETE FROM nodes;');
lines.push('DELETE FROM categories;');
lines.push('SET FOREIGN_KEY_CHECKS = 1;');
lines.push('ALTER TABLE categories AUTO_INCREMENT = 1;');
lines.push('ALTER TABLE nodes AUTO_INCREMENT = 1;');
lines.push('ALTER TABLE edges AUTO_INCREMENT = 1;');
lines.push('');

var BACKUP_PATH = 'D:/zm/个人项目/人脉关系网项目/sanguo_backup.sql';

var done = 0;
function tryFinish() {
    if (++done === 3) {
        fs.writeFileSync(BACKUP_PATH, lines.join('\n'));
        console.log('备份完成 -> ' + BACKUP_PATH);
        conn.end();
        process.exit(0);
    }
}

conn.query('SELECT * FROM categories ORDER BY id', function(e, rows) {
    if (e) { console.log('categories err:', e.message); }
    if (rows && rows.length) {
        var cols = '(id, name, parent_id, color, icon, sort, status, created_at, updated_at)';
        var vals = rows.map(function(r) {
            return '(' + [r.id, q(r.name), r.parent_id, q(r.color), q(r.icon||''), r.sort, r.status, r.created_at, r.updated_at].join(', ') + ')';
        });
        lines.push('INSERT INTO categories ' + cols + ' VALUES');
        lines.push(vals.join(',\n') + ';');
        lines.push('');
    }
    tryFinish();
});

conn.query('SELECT * FROM nodes ORDER BY id', function(e, rows) {
    if (e) { console.log('nodes err:', e.message); }
    if (rows && rows.length) {
        var cols = '(id, name, category_id, sub_category, title, company, phone, email, wechat, avatar, note, tags, importance, x_pos, y_pos, is_deleted, created_at, updated_at)';
        var vals = rows.map(function(r) {
            return '(' + [r.id, q(r.name), r.category_id, q(r.sub_category||''), q(r.title||''), q(r.company||''), q(r.phone||''), q(r.email||''), q(r.wechat||''), q(r.avatar||''), q(r.note||''), q(r.tags||''), r.importance, r.x_pos||0, r.y_pos||0, r.is_deleted||0, r.created_at, r.updated_at].join(', ') + ')';
        });
        lines.push('INSERT INTO nodes ' + cols + ' VALUES');
        lines.push(vals.join(',\n') + ';');
        lines.push('');
    }
    tryFinish();
});

conn.query('SELECT * FROM edges ORDER BY id', function(e, rows) {
    if (e) { console.log('edges err:', e.message); }
    if (rows && rows.length) {
        var cols = '(id, source_id, target_id, label, relation_type, strength, note, is_deleted, created_at, updated_at)';
        var vals = rows.map(function(r) {
            return '(' + [r.id, r.source_id, r.target_id, q(r.label||''), q(r.relation_type||''), r.strength||1, q(r.note||''), r.is_deleted||0, r.created_at, r.updated_at].join(', ') + ')';
        });
        lines.push('INSERT INTO edges ' + cols + ' VALUES');
        lines.push(vals.join(',\n') + ';');
        lines.push('');
    }
    tryFinish();
});

function q(s) {
    if (s == null) return "''";
    return "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}
