// 执行 seed.sql 恢复原始数据
var mysql = require('mysql');
var fs = require('fs');
var conn = mysql.createConnection({
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: '5fbac11cf11b',
    database: 'rm',
    multipleStatements: true
});

var sql = fs.readFileSync('D:/wwwroot/default/api/sql/seed.sql', 'utf8');
// 去掉 USE rm; 行（已在连接时指定了数据库）
sql = sql.replace(/^\s*USE\s+\S+;\s*/m, '');

conn.query(sql, function(e, results) {
    if (e) {
        console.log('ERROR:', e.message);
        conn.end();
        process.exit(1);
    }
    console.log('seed.sql 执行成功');
    conn.query('SELECT COUNT(*) as c FROM nodes', function(e2, r) { if (!e2) console.log('节点数:', r[0].c); });
    conn.query('SELECT COUNT(*) as c FROM edges', function(e2, r) { if (!e2) console.log('关系数:', r[0].c); });
    conn.query('SELECT COUNT(*) as c FROM categories', function(e2, r) {
        if (!e2) console.log('分类数:', r[0].c);
        conn.end();
        process.exit(0);
    });
});
